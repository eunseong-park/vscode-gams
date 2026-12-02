// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import { applyNewLine, indentWidth, LineSource, newLineEdit, NewLineOptions } from '../../src/edit/indentCore';
import { dcoSelectionStart } from '../../src/edit/dcoSelectCore';

const opts: NewLineOptions = { autoIndent: true, tabSize: 4, insertSpaces: true, eol: '\n' };
const src = (lines: string[]): LineSource => ({ count: lines.length, at: (i) => lines[i] });

/** Enter at `l:c` (or the selection l:c-l2:c2); returns the lines with a '|' marking the cursor. */
function enter(lines: string[], l: number, c: number, o: Partial<NewLineOptions> = {}, end?: [number, number]): string[] {
  const e = newLineEdit(src(lines), { startLine: l, startCol: c, endLine: end?.[0] ?? l, endCol: end?.[1] ?? c }, { ...opts, ...o });
  const r = applyNewLine(lines, e);
  r.lines[r.line] = r.lines[r.line].slice(0, r.col) + '|' + r.lines[r.line].slice(r.col);
  return r.lines;
}

describe('indent after Enter', () => {
  it('measures the indentation: blanks and slashes, tabs to the tab stop', () => {
    assert.strictEqual(indentWidth('    x', 4), 4);
    assert.strictEqual(indentWidth('  / a, b', 4), 4);
    assert.strictEqual(indentWidth('\t x', 4), 5);
    assert.strictEqual(indentWidth('  \tx', 4), 4);
    assert.strictEqual(indentWidth('x', 4), 0);
  });

  it('indents to the previous line', () => {
    assert.deepStrictEqual(enter(['  abc'], 0, 5), ['  abc', '  |']);
  });

  it('uses the bigger indentation of the previous and the next non-empty line', () => {
    assert.deepStrictEqual(enter(['a', '   b'], 0, 1), ['a', '   |', '   b']);
    assert.deepStrictEqual(enter(['      a', '', '', '  b'], 0, 7), ['      a', '      |', '', '', '  b']);
    assert.deepStrictEqual(enter(['  a', '', '     b'], 0, 3), ['  a', '     |', '', '     b']);
  });

  it('counts a leading slash into the indentation', () => {
    assert.deepStrictEqual(enter(['  / a 1', '  b 2'], 0, 7), ['  / a 1', '    |', '  b 2']);
  });

  it('splits the line at the cursor, trimming the head and replacing the leading blanks of the tail', () => {
    assert.deepStrictEqual(enter(['  foo   bar'], 0, 7), ['  foo', '  |bar']);
    assert.deepStrictEqual(enter(['x = 1;   '], 0, 6), ['x = 1;', '|']);
    assert.deepStrictEqual(enter(['  ab   cd'], 0, 4, { autoIndent: false }), ['  ab', '|   cd']);
  });

  it('keeps the cursor behind the indentation when it already matches', () => {
    assert.deepStrictEqual(enter(['  foo  bar'], 0, 5), ['  foo', '  |bar']);
  });

  it('Enter in the leading blanks pushes the line down unchanged', () => {
    assert.deepStrictEqual(enter(['    abc'], 0, 2), ['', '    |abc']);
    assert.deepStrictEqual(enter(['a', '    abc'], 1, 0), ['a', '', '    |abc']);
    assert.deepStrictEqual(enter(['    abc'], 0, 4), ['', '    |abc']);
  });

  it('an empty line gets the indentation of its neighbors', () => {
    assert.deepStrictEqual(enter(['  a', ''], 1, 0), ['  a', '', '|']);
  });

  it('removes the selection first', () => {
    assert.deepStrictEqual(enter(['  abcdef'], 0, 4, {}, [0, 6]), ['  ab', '  |ef']);
    assert.deepStrictEqual(enter(['  ab', 'x', '  cd'], 0, 4, {}, [2, 3]), ['  ab', '  |d']);
  });

  it('indents with tabs when not inserting spaces', () => {
    assert.deepStrictEqual(enter(['\t  a'], 0, 4, { insertSpaces: false }), ['\t  a', '\t  |']);
    assert.deepStrictEqual(enter(['\t  a'], 0, 4), ['\t  a', '      |']);
  });

  it('honours the line break of the document', () => {
    const e = newLineEdit(src(['a']), { startLine: 0, startCol: 1, endLine: 0, endCol: 1 }, { ...opts, eol: '\r\n' });
    assert.strictEqual(e.text, '\r\n');
  });

  it('first line of an empty document', () => {
    assert.deepStrictEqual(enter([''], 0, 0), ['', '|']);
  });
});

describe('double-click on a dollar control option', () => {
  it('includes the $ for a word behind a line-leading $', () => {
    assert.strictEqual(dcoSelectionStart('$onText', 1, 7), 0);
    assert.strictEqual(dcoSelectionStart('  $include a.inc', 3, 10), 2);
  });
  it('leaves other selections alone', () => {
    assert.strictEqual(dcoSelectionStart('$onText', 0, 7), undefined); // already includes $
    assert.strictEqual(dcoSelectionStart('$onText', 1, 4), undefined); // part of the word
    assert.strictEqual(dcoSelectionStart('x(i)$y(i)', 5, 6), undefined); // a condition, not a DCO
    assert.strictEqual(dcoSelectionStart('abc', 0, 3), undefined);
    assert.strictEqual(dcoSelectionStart('$a b', 1, 4), undefined);
    assert.strictEqual(dcoSelectionStart('$', 1, 1), undefined);
  });
});
