// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate } from './helpers';

suite('Code snippets', () => {
  suiteSetup(async () => {
    await activate();
  });

  async function items(text: string, line: number, col: number, lang = 'gams', trigger?: string): Promise<vscode.CompletionItem[]> {
    const doc = await vscode.workspace.openTextDocument({ language: lang, content: text });
    await vscode.window.showTextDocument(doc);
    const list = await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider', doc.uri, new vscode.Position(line, col), trigger);
    return list.items;
  }
  const labelOf = (i: vscode.CompletionItem): string => (typeof i.label === 'string' ? i.label : i.label.label);

  test('native snippets are offered for gams and gams-inc', async () => {
    for (const lang of ['gams', 'gams-inc']) {
      const list = await items('whi', 0, 3, lang);
      const hit = list.find((i) => labelOf(i) === 'while' && i.kind === vscode.CompletionItemKind.Snippet);
      assert.ok(hit, `while snippet in ${lang}`);
    }
  });

  test('case-insensitive trigger and dollar-command trigger', async () => {
    const list = await items('SOLV', 0, 4);
    assert.ok(list.some((i) => labelOf(i) === 'solve' && i.kind === vscode.CompletionItemKind.Snippet));
    const d = await items('$onEc', 0, 5);
    assert.ok(d.some((i) => labelOf(i) === '$onEcho'), 'labels: ' + d.map(labelOf).slice(0, 10).join(','));
  });

  test('multi-word trigger', async () => {
    const list = await items('Singleton Se', 0, 12);
    assert.ok(list.some((i) => labelOf(i) === 'Singleton Set1' && i.kind === vscode.CompletionItemKind.Snippet));
  });

  test('"eq.." offers the equation snippet with the typed name kept', async () => {
    const list = await items('balance..', 0, 9, 'gams', '.');
    const hit = list.find((i) => labelOf(i) === 'balance..');
    assert.ok(hit, 'balance.. item');
    assert.ok(hit.insertText instanceof vscode.SnippetString);
    assert.strictEqual(hit.insertText.value, 'balance.. ${1:stm1} =${2:e}= ${3:stm2};$0');
    assert.ok(hit.range instanceof vscode.Range && hit.range.start.character === 0 && hit.range.end.character === 9);
    assert.strictEqual(hit.preselect, true);
  });

  test('a bare ".." offers the whole equation snippet; "name.." no native ".." snippet', async () => {
    const list = await items('..', 0, 2, 'gams', '.');
    const bare = list.find((i) => labelOf(i) === '..' && i.kind === vscode.CompletionItemKind.Snippet);
    assert.ok(bare && bare.insertText instanceof vscode.SnippetString);
    assert.strictEqual(bare.insertText.value, '${1:eq}.. ${2:stm1} =${3:e}= ${4:stm2};$0');
    const named = await items('balance..', 0, 9, 'gams', '.');
    assert.strictEqual(named.filter((i) => labelOf(i) === '..').length, 0);
    assert.ok(!list.some((i) => i.insertText instanceof vscode.SnippetString && i.insertText.value.startsWith('...')));
  });
});
