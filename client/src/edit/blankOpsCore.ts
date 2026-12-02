// SPDX-License-Identifier: GPL-3.0-or-later
// Blank operations (trim spaces, EOL to space, TAB to space) as pure functions over the document lines.
// Semantics follow GAMS Studio's TextBlankOps (provenance: docs/dev/sources.md).

/** A selection in document coordinates (UTF-16 columns). */
export interface BlankSel {
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
}

/** A text replacement; an empty `text` deletes the range. */
export interface BlankEdit {
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
  text: string;
}

/** Blank = Unicode white space except the line separator U+2028 (same as Studio). */
export function isBlank(c: string): boolean {
  return /^\s$/.test(c) && c !== ' ';
}

function leadingBlanks(s: string): number {
  let n = 0;
  while (n < s.length && isBlank(s[n])) n++;
  return n;
}

function trailingBlanks(s: string): number {
  let n = 0;
  while (n < s.length && isBlank(s[s.length - 1 - n])) n++;
  return n;
}

const hasSelection = (s: BlankSel): boolean => s.startLine !== s.endLine || s.startCol !== s.endCol;

/**
 * First and last line a blank operation works on. A multi-line selection that ends in column 0 does not
 * include its last line, unless `includeEndLine` is set. Without a selection it is the cursor line.
 */
export function selectedLines(s: BlankSel, includeEndLine = false): [number, number] {
  const last = !includeEndLine && hasSelection(s) && s.endLine !== s.startLine && s.endCol === 0 ? s.endLine - 1 : s.endLine;
  return [s.startLine, last];
}

/** Removes leading and/or trailing blanks of the selected lines (the cursor line without a selection). */
export function trimEdits(lines: readonly string[], sel: BlankSel, leading: boolean, trailing: boolean): BlankEdit[] {
  const [first, last] = selectedLines(sel);
  const edits: BlankEdit[] = [];
  for (let i = first; i <= last && i < lines.length; i++) {
    const t = lines[i];
    const n = t.length;
    const lead = leading ? leadingBlanks(t) : 0;
    const trail = trailing ? Math.min(trailingBlanks(t), n - lead) : 0;
    if (lead > 0) edits.push({ startLine: i, startCol: 0, endLine: i, endCol: lead, text: '' });
    if (trail > 0) edits.push({ startLine: i, startCol: n - trail, endLine: i, endCol: n, text: '' });
  }
  return edits;
}

/**
 * Joins the selected lines into one, replacing each line break with one space; the trailing blanks of a line
 * and the leading blanks of the following line are dropped. Without a selection (or with a selection in a
 * single line) the cursor line is joined with the next one. A selection ending in column 0 includes its last
 * line (it is joined to the previous one). Lines that are empty or blank in between collapse into the single space.
 */
export function eolToSpaceEdits(lines: readonly string[], sel: BlankSel): BlankEdit[] {
  const [first, lastSel] = selectedLines(sel, true);
  const last = first === lastSel ? first + 1 : lastSel;
  if (last >= lines.length) return [];
  // fold from the bottom, like the sequential per-line replacement does
  let acc = lines[last];
  for (let b = last - 1; b > first; b--) {
    const t = lines[b];
    acc = t.slice(0, t.length - trailingBlanks(t)) + ' ' + acc.slice(leadingBlanks(acc));
  }
  const head = lines[first];
  return [{
    startLine: first,
    startCol: head.length - trailingBlanks(head),
    endLine: last,
    endCol: lines[last].length,
    text: ' ' + acc.slice(leadingBlanks(acc)),
  }];
}

/**
 * Replaces TABs by the spaces up to the next tab stop (all TABs of a line, not only the indentation). With a
 * selection only the TABs inside the selection are replaced; the tab stops always count from the line start.
 */
export function tabToSpaceEdits(lines: readonly string[], sel: BlankSel, tabWidth: number): BlankEdit[] {
  const width = Math.max(1, Math.floor(tabWidth) || 1);
  const selected = hasSelection(sel);
  const [first, last] = selectedLines(sel);
  const before = (l: number, c: number, l2: number, c2: number): boolean => l < l2 || (l === l2 && c < c2);
  const edits: BlankEdit[] = [];
  for (let i = first; i <= last && i < lines.length; i++) {
    const t = lines[i];
    for (let c = 0, col = 0; c < t.length; c++) {
      const tab = t[c] === '\t';
      const w = tab ? width - (col % width) : 1;
      const inside = !selected || (!before(i, c, sel.startLine, sel.startCol) && before(i, c, sel.endLine, sel.endCol));
      if (tab && inside) edits.push({ startLine: i, startCol: c, endLine: i, endCol: c + 1, text: ' '.repeat(w) });
      col += w;
    }
  }
  return edits;
}

/** Sorts edits and drops those overlapping an earlier one (several selections may cover the same lines). */
export function mergeEdits(edits: readonly BlankEdit[]): BlankEdit[] {
  const sorted = [...edits].sort((a, b) => a.startLine - b.startLine || a.startCol - b.startCol || a.endLine - b.endLine || a.endCol - b.endCol);
  const out: BlankEdit[] = [];
  for (const e of sorted) {
    const p = out[out.length - 1];
    if (p && (e.startLine < p.endLine || (e.startLine === p.endLine && e.startCol < p.endCol))) continue;
    out.push(e);
  }
  return out;
}

/** Applies edits to the lines (test helper and reference for the editor integration). */
export function applyEdits(lines: readonly string[], edits: readonly BlankEdit[]): string[] {
  let text = lines.join('\n');
  const offsets: number[] = [];
  let o = 0;
  for (const l of lines) { offsets.push(o); o += l.length + 1; }
  for (const e of [...mergeEdits(edits)].reverse()) {
    text = text.slice(0, offsets[e.startLine] + e.startCol) + e.text + text.slice(offsets[e.endLine] + e.endCol);
  }
  return text.split('\n');
}
