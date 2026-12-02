// SPDX-License-Identifier: GPL-3.0-or-later
import * as vscode from 'vscode';
import { gamsSelector } from '../languages';
import { detectEquationPattern, EQUATION_SNIPPET, equationSnippetText } from './snippetCore';

/**
 * Studio's `..` pattern: after typing `eq..` (or `eq(i)..`) the completion list offers the equation snippet with the
 * typed name kept in front of it and the cursor on the first statement placeholder. The snippets themselves
 * (snippets/gams.json) are contributed in package.json and work like any VS Code snippet; the `..` equation snippet
 * is offered only here (bare `..` inserts the whole snippet).
 */
export function registerSnippets(): vscode.Disposable {
  return vscode.languages.registerCompletionItemProvider(
    gamsSelector(),
    {
      provideCompletionItems(doc, pos) {
        const hit = detectEquationPattern(doc.lineAt(pos.line).text.slice(0, pos.character));
        if (!hit) return undefined;
        const item = new vscode.CompletionItem(`${hit.name}..`, vscode.CompletionItemKind.Snippet);
        item.detail = 'equation definition';
        item.insertText = new vscode.SnippetString(equationSnippetText(EQUATION_SNIPPET, hit.name));
        item.range = new vscode.Range(pos.line, hit.start, pos.line, pos.character);
        item.filterText = `${hit.name}..`;
        item.sortText = '!';
        item.preselect = true;
        return [item];
      },
    },
    '.'
  );
}
