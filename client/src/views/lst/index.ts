// SPDX-License-Identifier: GPL-3.0-or-later
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { lxiPathForLst, onDidChangeLxi } from '../../edit/lstOutline';
import { onClientStarted } from '../../lsp';
import { buildTree, entryForLine, LxiItem, LxiTree, needsCentering, targetLine } from './model';

const VIEW_ID = 'gams.listing';
const GOTO = 'gams.listing.goto';
type State = 'loading' | 'noLxi' | 'noSections' | 'ok';

function isListing(doc: vscode.TextDocument): boolean {
  return doc.languageId === 'gams-lst' && doc.uri.scheme === 'file';
}

/** Studio's LxiViewer section tree; the data are the language server's document symbols of the listing. */
class ListingProvider implements vscode.TreeDataProvider<LxiItem> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  tree: LxiTree = { roots: [], entries: [] };
  private key = '';

  set(uri: vscode.Uri | undefined, tree: LxiTree): void {
    this.key = uri?.toString() ?? '';
    this.tree = tree;
    this.changed.fire();
  }

  getChildren(el?: LxiItem): LxiItem[] {
    return el ? el.children : this.tree.roots;
  }

  getParent(el: LxiItem): LxiItem | undefined {
    return el.parent;
  }

  getTreeItem(el: LxiItem): vscode.TreeItem {
    // Studio's QTreeView starts collapsed; following the cursor expands the parent of the selected entry
    const item = new vscode.TreeItem(el.label, el.children.length > 0 ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
    item.id = `${this.key}#${el.id}#${el.label}`;
    const line = targetLine(el);
    if (el.line >= 0) item.tooltip = `${el.label} (line ${el.line + 1})`;
    if (line !== undefined) item.command = { command: GOTO, title: 'Go to Line', arguments: [el] };
    return item;
  }

  dispose(): void {
    this.changed.dispose();
  }
}

/**
 * Register the "GAMS Listing" view (Explorer): the `.lxi` sections of the active listing, like the left pane of Studio's
 * listing tab. A click jumps to the line; moving the cursor in the listing selects the section (Studio `LxiViewer`).
 */
export function registerListingView(): vscode.Disposable {
  const provider = new ListingProvider();
  const view = vscode.window.createTreeView(VIEW_ID, { treeDataProvider: provider, showCollapseAll: true });
  // Studio `TextView::setLineMarker`: the line of the current section is marked
  const marker = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: new vscode.ThemeColor('editor.rangeHighlightBackground'),
  });

  let current: vscode.Uri | undefined;
  let state: State | undefined;
  let active: boolean | undefined;
  let seq = 0;
  let selected: LxiItem | undefined; // tree selection, to skip redundant reveals
  let suppressLine: number | undefined; // the selection change caused by a jump (Studio disconnects jumpToTreeItem)
  let suppressTimer: NodeJS.Timeout | undefined;
  let syncTimer: NodeJS.Timeout | undefined;
  let reloadTimer: NodeJS.Timeout | undefined;
  const shown = new Set<string>(); // listings the view was revealed for once

  const setActive = (on: boolean): void => {
    if (on === active) return;
    active = on;
    void vscode.commands.executeCommand('setContext', 'gams.listing.active', on);
  };
  const setState = (s: State): void => {
    if (s === state) return;
    state = s;
    void vscode.commands.executeCommand('setContext', 'gams.listing.state', s);
  };
  const editorOf = (uri: vscode.Uri): vscode.TextEditor | undefined => {
    const a = vscode.window.activeTextEditor;
    if (a && a.document.uri.toString() === uri.toString()) return a;
    return vscode.window.visibleTextEditors.find((e) => e.document.uri.toString() === uri.toString());
  };

  const mark = (editor: vscode.TextEditor, line: number | undefined): void => {
    editor.setDecorations(marker, line === undefined ? [] : [new vscode.Range(line, 0, line, 0)]);
  };

  /** Select the section of the cursor line (Studio `LxiViewer::jumpToTreeItem`); `reveal` may open the view. */
  const sync = async (editor: vscode.TextEditor, opts: { force?: boolean; open?: boolean } = {}): Promise<void> => {
    const item = entryForLine(provider.tree.entries, editor.selection.active.line);
    mark(editor, item?.line);
    if (!item || (!view.visible && !opts.open) || (item === selected && !opts.force)) return;
    selected = item;
    // reveal() opens the view; only done while it is visible, or once when a listing opens
    try {
      await view.reveal(item, { select: true, focus: false, expand: false });
    } catch {
      // the item went away in a refresh
    }
  };

  const load = async (): Promise<void> => {
    const uri = current;
    const my = ++seq;
    if (!uri) {
      provider.set(undefined, { roots: [], entries: [] });
      return;
    }
    let size = 0;
    try {
      size = (await fs.promises.stat(lxiPathForLst(uri.fsPath))).size;
    } catch {
      size = 0;
    }
    let tree: LxiTree = { roots: [], entries: [] };
    if (size > 0) {
      try {
        tree = buildTree(await vscode.commands.executeCommand<vscode.DocumentSymbol[]>('vscode.executeDocumentSymbolProvider', uri));
      } catch {
        // no symbol provider yet
      }
    }
    if (my !== seq) return;
    selected = undefined;
    provider.set(uri, tree);
    view.description = path.basename(uri.fsPath);
    setState(size === 0 ? 'noLxi' : tree.entries.length > 0 ? 'ok' : 'noSections');
    const editor = editorOf(uri);
    if (!editor) return;
    if (tree.entries.length === 0) {
      mark(editor, undefined);
      return;
    }
    // Studio shows the tree with the listing: reveal the view once per opened listing (without taking the focus)
    const first = !shown.has(uri.toString()) && vscode.workspace.getConfiguration('gams').get<boolean>('listing.showSectionsOnOpen', true);
    if (first) shown.add(uri.toString());
    await sync(editor, { force: true, open: first });
  };

  const scheduleLoad = (ms: number): void => {
    if (reloadTimer) clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      reloadTimer = undefined;
      void load();
    }, ms);
  };

  const follow = (editor: vscode.TextEditor | undefined): void => {
    if (editor && isListing(editor.document)) {
      setActive(true);
      if (current?.toString() !== editor.document.uri.toString()) {
        current = editor.document.uri;
        setState('loading');
        void load();
      }
      return;
    }
    if (!editor && current) {
      // focus went to a non-text editor (or none): keep the view while the listing is still the active tab
      const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
      if (input instanceof vscode.TabInputText && input.uri.toString() === current.toString()) return;
    }
    setActive(false);
  };

  const goto = (item: LxiItem): void => {
    const line = targetLine(item);
    if (!current || line === undefined) return;
    const editor = editorOf(current);
    if (!editor) return;
    selected = item;
    const sel = editor.selection;
    if (!(sel.isEmpty && sel.active.line === line && sel.active.character === 0)) {
      suppressLine = line;
      if (suppressTimer) clearTimeout(suppressTimer);
      suppressTimer = setTimeout(() => { suppressLine = undefined; }, 500);
      editor.selection = new vscode.Selection(line, 0, line, 0);
    }
    const vis = editor.visibleRanges[0];
    const top = vis?.start.line ?? 0;
    const count = vis ? vis.end.line - vis.start.line + 1 : 0;
    if (!vis || needsCentering(line, top, count)) {
      editor.revealRange(new vscode.Range(line, 0, line, 0), vscode.TextEditorRevealType.InCenter);
    }
    mark(editor, line);
  };

  follow(vscode.window.activeTextEditor);

  return vscode.Disposable.from(
    view,
    provider,
    marker,
    vscode.commands.registerCommand(GOTO, (item: LxiItem) => goto(item)),
    view.onDidChangeSelection((e) => { selected = e.selection[0]; }),
    view.onDidChangeVisibility((e) => {
      const editor = current && editorOf(current);
      if (e.visible && editor) void sync(editor, { force: true });
    }),
    vscode.window.onDidChangeActiveTextEditor(follow),
    vscode.window.onDidChangeTextEditorSelection((e) => {
      if (!current || e.textEditor.document.uri.toString() !== current.toString()) return;
      const line = e.selections[0]?.active.line;
      if (suppressLine !== undefined && line === suppressLine) {
        suppressLine = undefined;
        return;
      }
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        syncTimer = undefined;
        void sync(e.textEditor);
      }, 50);
    }),
    vscode.workspace.onDidChangeTextDocument((e) => {
      // the listing was reloaded from disk (a new run)
      if (current && e.contentChanges.length > 0 && e.document.uri.toString() === current.toString()) scheduleLoad(300);
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      shown.delete(doc.uri.toString());
      if (current && doc.uri.toString() === current.toString()) {
        current = undefined;
        setActive(false);
        void load();
      }
    }),
    onDidChangeLxi(() => { if (current) scheduleLoad(0); }),
    onClientStarted(() => { if (current) scheduleLoad(0); }),
    // integration tests only (GAMS_EXT_TEST): what the view shows
    ...(process.env.GAMS_EXT_TEST === '1'
      ? [vscode.commands.registerCommand('gams._test.listingState', () => ({
        active: active === true,
        state,
        listing: current?.fsPath,
        sections: provider.tree.roots.map(function label(i: LxiItem): unknown { return i.children.length ? { label: i.label, children: i.children.map(label) } : i.label; }),
      }))]
      : []),
    {
      dispose: () => {
        for (const t of [suppressTimer, syncTimer, reloadTimer]) if (t) clearTimeout(t);
      },
    },
  );
}
