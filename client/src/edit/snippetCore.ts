// SPDX-License-Identifier: GPL-3.0-or-later
// Pure (vscode-free) helpers for the built-in code snippets (snippets/gams.json) and Studio's `..` pattern.

/** An entry of a VS Code snippet file. */
export interface SnippetDef { prefix: string | string[]; body: string | string[]; description?: string }

/**
 * Studio's equation snippet (trigger `..`, `defaultsnippets.h`). It is not in snippets/gams.json: a native snippet
 * with prefix `..` would only replace the dots (`balance..` -> `balanceeq.. ...`), so the completion provider in
 * snippets.ts offers it, with the typed name kept.
 */
export const EQUATION_SNIPPET = '${1:eq}.. ${2:stm1} =${3:e}= ${4:stm2};$0';

/** The snippet body (lines joined) of the entry whose prefix is `trigger`, compared case-insensitively. */
export function findSnippetBody(defs: Record<string, SnippetDef>, trigger: string): string | undefined {
  const want = trigger.toLowerCase();
  for (const def of Object.values(defs)) {
    const prefixes = Array.isArray(def.prefix) ? def.prefix : [def.prefix];
    if (prefixes.some((p) => p.toLowerCase() === want)) return Array.isArray(def.body) ? def.body.join('\n') : def.body;
  }
  return undefined;
}

/** Escape text so that it is inserted literally by a VS Code snippet (`\`, `$` and `}` are special). */
export function escapeSnippetText(text: string): string {
  return text.replace(/[\\$}]/g, '\\$&');
}

/**
 * Studio's `firstValue`: replace placeholder 1 of a snippet body by literal `value` (what the user already typed) and
 * shift the numbering of the other placeholders down, so that the first Tab stop is the former placeholder 2.
 * `$0` stays the final position. Escaped characters (`\$`) are left alone.
 */
export function prefillFirstPlaceholder(body: string, value: string): string {
  return body.replace(/\\[\s\S]|\$\{(\d+)(?::((?:\\[\s\S]|[^}\\])*))?\}|\$(\d+)/g, (m, braced?: string, text?: string, bare?: string) => {
    const n = braced ?? bare;
    if (n === undefined || n === '0') return m;
    if (n === '1') return escapeSnippetText(value);
    const next = Number(n) - 1;
    return braced !== undefined ? '${' + next + (text !== undefined ? ':' + text : '') + '}' : '$' + next;
  });
}

/** A `name..` or `name(args)..` the cursor stands right behind, at the start of a statement. */
export interface EquationPattern { start: number; name: string }

/**
 * Detect Studio's `..` pattern in the text of a line up to the cursor: an equation name (optionally with a simple
 * index list) followed by exactly two dots, where a statement can start (line start or after `;`). Not in a comment line.
 * `...` and `a.b..` (qualified names) are not matched. Bare `..` gives an empty name (the whole snippet is inserted).
 */
export function detectEquationPattern(linePrefix: string): EquationPattern | undefined {
  if (linePrefix.startsWith('*')) return undefined;
  const m = /(^|;)(\s*)((?:[A-Za-z_][\w]*(?:\([^()]*\))?)?)\.\.$/.exec(linePrefix);
  if (!m) return undefined;
  const name = m[3];
  return { start: linePrefix.length - name.length - 2, name };
}

/**
 * Snippet text for the equation pattern: the typed name stays, the cursor starts at the next placeholder; without a
 * name the whole snippet.
 */
export function equationSnippetText(template: string, name: string): string {
  return name ? prefillFirstPlaceholder(template, name) : template;
}
