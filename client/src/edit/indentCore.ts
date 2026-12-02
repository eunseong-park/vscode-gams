// SPDX-License-Identifier: GPL-3.0-or-later
// Auto-indentation after Enter as a pure function, following GAMS Studio's CodeEdit (new-line handling and
// adjustIndent/truncate). Provenance: docs/dev/sources.md.

export interface NewLineOptions {
  /** Studio's "auto indent"; when off only trailing blanks are trimmed and the leading blanks stay with the text. */
  autoIndent: boolean;
  tabSize: number;
  insertSpaces: boolean;
  eol: string;
}

/** Read access to the document lines (the editor integration must not copy a whole large document per Enter). */
export interface LineSource {
  count: number;
  at(i: number): string;
}

export interface NewLineSel {
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
}

/** Replace the range by `text`, then put the cursor at (caretLine, caretCol) of the edited document. */
export interface NewLineEdit {
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
  text: string;
  caretLine: number;
  caretCol: number;
}

const isSpace = (c: string): boolean => /^\s$/.test(c);

function leadingSpaces(s: string): number {
  let n = 0;
  while (n < s.length && isSpace(s[n])) n++;
  return n;
}

function trailingSpaces(s: string): number {
  let n = 0;
  while (n < s.length && isSpace(s[s.length - 1 - n])) n++;
  return n;
}

const isEmptyLine = (s: string): boolean => leadingSpaces(s) === s.length;

/**
 * Width in columns of a line's indentation as Studio measures it: the leading run of blanks and '/' (the
 * slash lets a data block's content line up behind its opening "/"). TABs count up to the next tab stop.
 */
export function indentWidth(line: string, tabSize: number): number {
  const ts = Math.max(1, Math.floor(tabSize) || 1);
  let col = 0;
  for (const c of line) {
    if (c === '\t') col += ts - (col % ts);
    else if (isSpace(c) || c === '/') col += 1;
    else break;
  }
  return col;
}

function indentText(width: number, tabSize: number, insertSpaces: boolean): string {
  if (insertSpaces) return ' '.repeat(width);
  const ts = Math.max(1, Math.floor(tabSize) || 1);
  return '\t'.repeat(Math.floor(width / ts)) + ' '.repeat(width % ts);
}

/**
 * The edit for Enter at a selection (the selected text is removed):
 * - Enter inside the leading blanks pushes the line down unchanged; the cursor stays in front of its text.
 * - Otherwise the line breaks at the cursor, the head loses its trailing blanks and the new line is indented
 *   to the bigger indentation of the previous and the next non-empty line (as spaces, or tabs when not
 *   inserting spaces), replacing the blanks it started with.
 */
export function newLineEdit(lines: LineSource, sel: NewLineSel, o: NewLineOptions): NewLineEdit {
  const { startLine: l, startCol: c0, endLine: l2, endCol: c1 } = sel;
  const head = lines.at(l).slice(0, c0);
  const tail = lines.at(l2).slice(c1);
  const n = leadingSpaces(head + tail);

  if (c0 <= n) {
    return { startLine: l, startCol: 0, endLine: l2, endCol: c1, text: o.eol + head, caretLine: l + 1, caretCol: n };
  }

  const headEnd = head.length - trailingSpaces(head);
  if (!o.autoIndent) {
    return { startLine: l, startCol: headEnd, endLine: l2, endCol: c1, text: o.eol, caretLine: l + 1, caretCol: 0 };
  }

  let nextWidth = 0;
  for (let k = l2 + 1; k < lines.count; k++) {
    const t = lines.at(k);
    if (!isEmptyLine(t)) { nextWidth = indentWidth(t, o.tabSize); break; }
  }
  const width = Math.max(indentWidth(head, o.tabSize), nextWidth);
  const indent = indentText(width, o.tabSize, o.insertSpaces);
  const oldLen = leadingSpaces(tail);
  return {
    startLine: l, startCol: headEnd, endLine: l2, endCol: c1 + oldLen,
    text: o.eol + indent, caretLine: l + 1, caretCol: indent.length,
  };
}

/** Applies the edit to the lines; returns the new lines and the cursor (test helper). */
export function applyNewLine(lines: readonly string[], e: NewLineEdit): { lines: string[]; line: number; col: number } {
  const before = lines[e.startLine].slice(0, e.startCol);
  const after = lines[e.endLine].slice(e.endCol);
  const mid = (before + e.text + after).split(/\r?\n/);
  return { lines: [...lines.slice(0, e.startLine), ...mid, ...lines.slice(e.endLine + 1)], line: e.caretLine, col: e.caretCol };
}
