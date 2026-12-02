// SPDX-License-Identifier: GPL-3.0-or-later
// Studio selects the "$" together with the option name when a dollar control option is double-clicked
// (CodeEdit::mouseDoubleClickEvent). Provenance: docs/dev/sources.md.

/**
 * If the selection (single line, columns [start, end)) is exactly the name of a dollar control option, i.e. a
 * word directly behind a "$" that starts the line (leading blanks allowed), returns the start column that
 * includes the "$". Otherwise undefined. Studio extends after any "$"; here conditions like `x$y` are left alone,
 * because VS Code's double-click would otherwise grab the middle of an expression there as well.
 */
export function dcoSelectionStart(line: string, start: number, end: number): number | undefined {
  if (start < 1 || end <= start || end > line.length) return undefined;
  if (!/^\w+$/.test(line.slice(start, end)) || line[start - 1] !== '$') return undefined;
  if (/\w/.test(line[end] ?? '')) return undefined; // not the whole word
  if (line.slice(0, start - 1).trim() !== '') return undefined;
  return start - 1;
}
