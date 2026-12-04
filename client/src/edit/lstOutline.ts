// SPDX-License-Identifier: GPL-3.0-or-later
import * as path from 'path';
import * as vscode from 'vscode';

/** `<stem>.lxi` next to a listing (the server's `lxi_path_for_lst`). */
export function lxiPathForLst(lst: string): string {
  return path.join(path.dirname(lst), path.parse(lst).name + '.lxi');
}

const lxiChanged = new vscode.EventEmitter<void>();
/** Fires after a watched `.lxi` changed and the outline was told to re-query (the "GAMS Listing" view follows). */
export const onDidChangeLxi = lxiChanged.event;

/**
 * The outline of a listing comes from its `.lxi` (read by the language server per request). GAMS writes the `.lxi` at
 * the end of a run, after the `.lst` (which VS Code reloads on its own), so VS Code would keep an outline built from
 * the old `.lxi`. Studio reloads the `.lxi` with the listing (`LxiViewer`). VS Code re-queries outlines and breadcrumbs
 * when the set of document symbol providers changes: on a change of a watched `.lxi`, an empty provider for listings
 * is registered anew.
 */
export function registerLstOutlineRefresh(): vscode.Disposable {
  const selector: vscode.DocumentSelector = { scheme: 'file', language: 'gams-lst' };
  const empty: vscode.DocumentSymbolProvider = { provideDocumentSymbols: () => undefined };
  let nudge = vscode.languages.registerDocumentSymbolProvider(selector, empty);
  let timer: NodeJS.Timeout | undefined;
  const refresh = (): void => {
    // GAMS may write the file in several steps: refresh once it is quiet
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      nudge.dispose();
      nudge = vscode.languages.registerDocumentSymbolProvider(selector, empty);
      lxiChanged.fire();
    }, 200);
  };

  // one watcher per open listing (also outside the workspace folders)
  const watchers = new Map<string, vscode.FileSystemWatcher>();
  const watch = (doc: vscode.TextDocument): void => {
    if (doc.languageId !== 'gams-lst' || doc.uri.scheme !== 'file' || watchers.has(doc.uri.fsPath)) return;
    const lxi = lxiPathForLst(doc.uri.fsPath);
    const w = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(path.dirname(lxi)), path.basename(lxi)));
    w.onDidCreate(refresh);
    w.onDidChange(refresh);
    w.onDidDelete(refresh);
    watchers.set(doc.uri.fsPath, w);
  };
  const unwatch = (doc: vscode.TextDocument): void => {
    watchers.get(doc.uri.fsPath)?.dispose();
    watchers.delete(doc.uri.fsPath);
  };
  vscode.workspace.textDocuments.forEach(watch);

  return vscode.Disposable.from(
    vscode.workspace.onDidOpenTextDocument(watch),
    vscode.workspace.onDidCloseTextDocument(unwatch),
    { dispose: () => { if (timer) clearTimeout(timer); nudge.dispose(); watchers.forEach((w) => w.dispose()); watchers.clear(); } },
  );
}
