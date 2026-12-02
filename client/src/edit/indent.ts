// SPDX-License-Identifier: GPL-3.0-or-later
import * as vscode from 'vscode';
import { isGamsSource } from '../languages';
import { newLineEdit } from './indentCore';

/**
 * `gams.newLine`: Enter in GAMS editors with Studio's indentation (indentCore.ts). It is bound to Enter only when
 * `gams.editor.studioAutoIndent` is on and nothing else needs Enter (suggestions, snippets, several cursors);
 * in every other case it types a plain new line. The edit and the cursor move are one undo step with the typing.
 */
export function registerNewLine(): vscode.Disposable {
  return vscode.commands.registerCommand('gams.newLine', async (): Promise<void> => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    const plain = (): Thenable<unknown> => vscode.commands.executeCommand('default:type', { text: '\n' });
    if (editor.selections.length !== 1 || !isGamsSource(editor.document) || editor.document.isClosed) { await plain(); return; }
    const doc = editor.document;
    const s = editor.selection;
    const tabSize = typeof editor.options.tabSize === 'number' ? editor.options.tabSize : 4;
    const insertSpaces = editor.options.insertSpaces !== false;
    const autoIndent = vscode.workspace.getConfiguration('editor', doc).get<string>('autoIndent', 'full') !== 'none';
    const e = newLineEdit(
      { count: doc.lineCount, at: (i) => doc.lineAt(i).text },
      { startLine: s.start.line, startCol: s.start.character, endLine: s.end.line, endCol: s.end.character },
      { autoIndent, tabSize, insertSpaces, eol: doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n' },
    );
    const ok = await editor.edit(
      (b) => b.replace(new vscode.Range(e.startLine, e.startCol, e.endLine, e.endCol), e.text),
      { undoStopBefore: false, undoStopAfter: false },
    );
    if (!ok) return;
    const p = new vscode.Position(e.caretLine, e.caretCol);
    editor.selection = new vscode.Selection(p, p);
    editor.revealRange(new vscode.Range(p, p));
  });
}
