// SPDX-License-Identifier: GPL-3.0-or-later
import * as vscode from 'vscode';
import { isGamsSource } from '../languages';
import { dcoSelectionStart } from './dcoSelectCore';

/**
 * A double-click on a dollar control option selects the "$" too (as in GAMS Studio). VS Code's word selection
 * follows `editor.wordSeparators`, which contains "$"; changing that would break `sum(i$cond, ...)`, so the
 * mouse selection is extended afterwards instead.
 */
export function registerDcoDoubleClick(): vscode.Disposable {
  return vscode.window.onDidChangeTextEditorSelection((e) => {
    if (e.kind !== vscode.TextEditorSelectionChangeKind.Mouse || e.selections.length !== 1) return;
    const doc = e.textEditor.document;
    const s = e.selections[0];
    if (!isGamsSource(doc) || s.isEmpty || !s.isSingleLine) return;
    if (!vscode.workspace.getConfiguration('gams').get<boolean>('editor.studioDoubleClickDollar', true)) return;
    const start = dcoSelectionStart(doc.lineAt(s.start.line).text, s.start.character, s.end.character);
    if (start !== undefined) e.textEditor.selection = new vscode.Selection(s.start.line, start, s.end.line, s.end.character);
  });
}
