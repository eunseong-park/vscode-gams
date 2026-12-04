// SPDX-License-Identifier: GPL-3.0-or-later
// Model of the "GAMS Listing" view: the .lxi section tree of GAMS Studio's LxiViewer (src/lxiviewer/lxiviewer.cpp,
// lxitreemodel.cpp), built from the language server's document symbols of the listing. No vscode import (unit tests).

/** The part of a `vscode.DocumentSymbol` (or `SymbolInformation`) that is used. */
export interface SymbolLike {
  name: string;
  selectionRange?: { start: { line: number } };
  location?: { range: { start: { line: number } } };
  children?: SymbolLike[];
}

/** A tree item. `line` is the 0-based listing line; a group (Studio's virtual node, lineNr -1) has line -1. */
export interface LxiItem {
  id: string;
  label: string;
  line: number;
  parent?: LxiItem;
  children: LxiItem[];
}

export interface LxiTree {
  roots: LxiItem[];
  /** Real entries (groups excluded) in file order: Studio's `LxiTreeModel::treeItems` / `lineNrs`. */
  entries: LxiItem[];
}

function startLine(s: SymbolLike): number {
  return s.selectionRange?.start.line ?? s.location?.range.start.line ?? 0;
}

/**
 * Rebuild the tree from the server's symbols (`gams-lsp` `lst::document_symbols`): a top-level symbol with children is a
 * group (Equation, Column, SolEQU, SolVAR, Display, ...); one without is a `B` entry (SubTitle). Ids are stable over
 * refreshes of an unchanged .lxi so that VS Code keeps the expansion state.
 */
export function buildTree(symbols: readonly SymbolLike[] | undefined): LxiTree {
  const roots: LxiItem[] = [];
  const entries: LxiItem[] = [];
  (symbols ?? []).forEach((s, i) => {
    const kids = s.children ?? [];
    if (kids.length > 0) {
      const group: LxiItem = { id: `${i}`, label: s.name, line: -1, children: [] };
      kids.forEach((c, j) => {
        const item: LxiItem = { id: `${i}/${j}`, label: c.name, line: startLine(c), parent: group, children: [] };
        group.children.push(item);
        entries.push(item);
      });
      roots.push(group);
    } else {
      const item: LxiItem = { id: `${i}`, label: s.name, line: startLine(s), children: [] };
      roots.push(item);
      entries.push(item);
    }
  });
  return { roots, entries };
}

/** Line an item jumps to (Studio `LxiViewer::jumpToLine`: a virtual node jumps to its first child). */
export function targetLine(item: LxiItem): number | undefined {
  if (item.line >= 0) return item.line;
  return item.children[0]?.line;
}

/**
 * The entry that holds the 0-based cursor line, Studio's `LxiViewer::jumpToTreeItem`: the first entry while the cursor
 * is before the second one, else a scan over the file-order list that stops at the first entry below the cursor.
 */
export function entryForLine(entries: readonly LxiItem[], line: number): LxiItem | undefined {
  if (entries.length === 0 || line < 0) return undefined;
  let idx = 0;
  if (entries.length > 1 && line >= entries[1].line) {
    idx = 1;
    while (idx < entries.length && line >= entries[idx].line) idx++;
    idx--;
  }
  return entries[idx];
}

/**
 * Should a jump scroll? Studio `TextView::jumpTo` keeps the view when the line is inside the middle band
 * (from 1/6 to 5/6 of the visible lines) and otherwise puts the line in the middle.
 */
export function needsCentering(line: number, visibleTop: number, visibleCount: number): boolean {
  const band = Math.trunc(visibleCount / 6);
  const bandEnd = Math.trunc((visibleCount * 5) / 6);
  return line < visibleTop + band || line > visibleTop + bandEnd;
}
