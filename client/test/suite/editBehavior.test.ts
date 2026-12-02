// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate, EXT_ID } from './helpers';

suite('Studio edit behavior', () => {
  suiteSetup(activate);

  async function openText(text: string, tabSize = 4): Promise<vscode.TextEditor> {
    const doc = await vscode.workspace.openTextDocument({ language: 'gams', content: text });
    const ed = await vscode.window.showTextDocument(doc);
    ed.options = { tabSize, insertSpaces: true };
    return ed;
  }

  test('trim, EOL to space, TAB to space', async () => {
    const ed = await openText('  a b  \n\tc\t\n  d\n');
    ed.selection = new vscode.Selection(0, 3, 1, 1);
    await vscode.commands.executeCommand('gams.blankOps.trim');
    assert.strictEqual(ed.document.getText(), 'a b\nc\n  d\n');

    ed.selection = new vscode.Selection(0, 0, 0, 0);
    await vscode.commands.executeCommand('gams.blankOps.eolToSpace');
    assert.strictEqual(ed.document.getText(), 'a b c\n  d\n');

    await ed.edit((b) => b.insert(new vscode.Position(0, 0), '\t'));
    ed.selection = new vscode.Selection(0, 0, 0, 0);
    await vscode.commands.executeCommand('gams.blankOps.tabToSpace');
    assert.strictEqual(ed.document.getText(), '    a b c\n  d\n');

    await vscode.commands.executeCommand('undo');
    assert.strictEqual(ed.document.getText(), '\ta b c\n  d\n');
  });

  test('Enter command indents like Studio', async () => {
    const ed = await openText('  abc   def\n     x\n');
    ed.selection = new vscode.Selection(0, 7, 0, 7);
    await vscode.commands.executeCommand('gams.newLine');
    assert.strictEqual(ed.document.getText(), '  abc\n     def\n     x\n');
    assert.deepStrictEqual([ed.selection.active.line, ed.selection.active.character], [1, 5]);
    await vscode.commands.executeCommand('undo');
    assert.strictEqual(ed.document.getText(), '  abc   def\n     x\n');

    ed.selection = new vscode.Selection(1, 2, 1, 2); // inside the leading blanks
    await vscode.commands.executeCommand('gams.newLine');
    assert.strictEqual(ed.document.getText(), '  abc   def\n\n     x\n');
    assert.deepStrictEqual([ed.selection.active.line, ed.selection.active.character], [2, 5]);
  });

  test('Enter falls back to a plain line break with several cursors', async () => {
    const ed = await openText('  a\n  b');
    ed.selections = [new vscode.Selection(0, 3, 0, 3), new vscode.Selection(1, 3, 1, 3)];
    await vscode.commands.executeCommand('gams.newLine');
    assert.ok(ed.document.getText().split('\n').length >= 4);
  });

  test('keybindings apply to GAMS editors only', () => {
    const kb = (vscode.extensions.getExtension(EXT_ID)!.packageJSON.contributes.keybindings as { command: string; key: string; when: string }[]);
    const k = kb.find((x) => x.command === 'gams.newLine' && x.key === 'enter');
    assert.ok(k);
    assert.ok(k.when.includes('editorLangId =~ /^gams(-inc)?$/'));
    // VS Code's Ctrl+J (toggle panel) stays: EOL to Space has no default shortcut
    assert.ok(!kb.some((x) => x.command.startsWith('gams.blankOps.')));
  });
});
