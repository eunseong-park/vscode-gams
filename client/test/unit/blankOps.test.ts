// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import { applyEdits, BlankSel, eolToSpaceEdits, isBlank, mergeEdits, selectedLines, tabToSpaceEdits, trimEdits } from '../../src/edit/blankOpsCore';

const cur = (l: number, c = 0): BlankSel => ({ startLine: l, startCol: c, endLine: l, endCol: c });
const sel = (l: number, c: number, l2: number, c2: number): BlankSel => ({ startLine: l, startCol: c, endLine: l2, endCol: c2 });

describe('blank operations core', () => {
  it('blank excludes the line separator', () => {
    assert.ok(isBlank(' ') && isBlank('\t') && isBlank(' ') && isBlank('　'));
    assert.ok(!isBlank(' ') && !isBlank('a') && !isBlank('$'));
  });

  it('selected lines: cursor line, and a selection ending in column 0 leaves out its last line', () => {
    assert.deepStrictEqual(selectedLines(cur(3, 2)), [3, 3]);
    assert.deepStrictEqual(selectedLines(sel(1, 2, 3, 4)), [1, 3]);
    assert.deepStrictEqual(selectedLines(sel(1, 2, 3, 0)), [1, 2]);
    assert.deepStrictEqual(selectedLines(sel(1, 2, 3, 0), true), [1, 3]);
    assert.deepStrictEqual(selectedLines(sel(1, 0, 1, 0)), [1, 1]);
  });

  describe('trim', () => {
    const doc = ['  a b  ', '\tc\t', '   ', 'd', ''];
    it('works on the cursor line only without a selection', () => {
      assert.deepStrictEqual(applyEdits(doc, trimEdits(doc, cur(0, 3), true, true)), ['a b', '\tc\t', '   ', 'd', '']);
      assert.deepStrictEqual(applyEdits(doc, trimEdits(doc, cur(0, 3), true, false)), ['a b  ', '\tc\t', '   ', 'd', '']);
      assert.deepStrictEqual(applyEdits(doc, trimEdits(doc, cur(0, 3), false, true)), ['  a b', '\tc\t', '   ', 'd', '']);
    });
    it('covers whole selected lines, leading tabs included', () => {
      assert.deepStrictEqual(applyEdits(doc, trimEdits(doc, sel(0, 4, 2, 1), true, true)), ['a b', 'c', '', 'd', '']);
    });
    it('a blank-only line is cleared by either side alone', () => {
      assert.deepStrictEqual(applyEdits(doc, trimEdits(doc, cur(2), true, false))[2], '');
      assert.deepStrictEqual(applyEdits(doc, trimEdits(doc, cur(2), false, true))[2], '');
    });
    it('selection ending in column 0 excludes that line', () => {
      assert.deepStrictEqual(applyEdits(doc, trimEdits(doc, sel(0, 0, 1, 0), true, true)), ['a b', '\tc\t', '   ', 'd', '']);
    });
    it('no edit for clean lines', () => {
      assert.deepStrictEqual(trimEdits(doc, cur(3), true, true), []);
      assert.deepStrictEqual(trimEdits(doc, cur(4), true, true), []);
    });
  });

  describe('EOL to space', () => {
    it('joins the cursor line with the next one, dropping the blanks around the break', () => {
      const doc = ['a  ', '   b', 'c'];
      assert.deepStrictEqual(applyEdits(doc, eolToSpaceEdits(doc, cur(0, 1))), ['a b', 'c']);
      assert.deepStrictEqual(applyEdits(doc, eolToSpaceEdits(doc, cur(1))), ['a  ', '   b c']);
    });
    it('does nothing in the last line', () => {
      assert.deepStrictEqual(eolToSpaceEdits(['a', 'b'], cur(1)), []);
    });
    it('joins all selected lines; a selection ending in column 0 includes that line', () => {
      const doc = ['a', ' b ', '  c', 'd'];
      assert.deepStrictEqual(applyEdits(doc, eolToSpaceEdits(doc, sel(0, 0, 2, 1))), ['a b c', 'd']);
      assert.deepStrictEqual(applyEdits(doc, eolToSpaceEdits(doc, sel(0, 0, 3, 0))), ['a b c d']);
    });
    it('a selection inside one line joins it with the next', () => {
      const doc = ['a', 'b', 'c'];
      assert.deepStrictEqual(applyEdits(doc, eolToSpaceEdits(doc, sel(0, 0, 0, 1))), ['a b', 'c']);
    });
    it('empty and blank lines in between collapse into one space', () => {
      const doc = ['a', '', '   ', 'c'];
      assert.deepStrictEqual(applyEdits(doc, eolToSpaceEdits(doc, sel(0, 0, 3, 1))), ['a c']);
    });
    it('joining with an empty line leaves a trailing space', () => {
      assert.deepStrictEqual(applyEdits(['a', ''], eolToSpaceEdits(['a', ''], cur(0))), ['a ']);
    });
    it('keeps the leading blanks of the first line', () => {
      const doc = ['  x', ' y'];
      assert.deepStrictEqual(applyEdits(doc, eolToSpaceEdits(doc, cur(0))), ['  x y']);
    });
  });

  describe('TAB to space', () => {
    it('replaces every TAB up to the next tab stop, not only the indentation', () => {
      const doc = ['\ta\tb', 'ab\tc'];
      assert.deepStrictEqual(applyEdits(doc, tabToSpaceEdits(doc, sel(0, 0, 1, 4), 4)), ['    a   b', 'ab  c']);
      assert.deepStrictEqual(applyEdits(doc, tabToSpaceEdits(doc, sel(0, 0, 1, 4), 8)), ['        a       b', 'ab      c']);
    });
    it('without a selection works on the cursor line', () => {
      const doc = ['\ta', '\tb'];
      assert.deepStrictEqual(applyEdits(doc, tabToSpaceEdits(doc, cur(1), 2)), ['\ta', '  b']);
    });
    it('only touches the TABs inside a selection, counting columns from the line start', () => {
      const doc = ['a\tb\tc'];
      // select the second TAB only: it sits at column 5 (after the first TAB) -> 3 spaces to the stop at 8
      assert.deepStrictEqual(applyEdits(doc, tabToSpaceEdits(doc, sel(0, 3, 0, 4), 4)), ['a\tb   c']);
      // selection from the first TAB to before the second one
      assert.deepStrictEqual(applyEdits(doc, tabToSpaceEdits(doc, sel(0, 1, 0, 3), 4)), ['a   b\tc']);
    });
    it('selection ending in column 0 excludes that line', () => {
      const doc = ['\ta', '\tb'];
      assert.deepStrictEqual(applyEdits(doc, tabToSpaceEdits(doc, sel(0, 0, 1, 0), 4)), ['    a', '\tb']);
    });
    it('an invalid tab size counts as 1', () => {
      assert.deepStrictEqual(applyEdits(['\ta'], tabToSpaceEdits(['\ta'], cur(0), 0)), [' a']);
    });
  });

  it('merges overlapping edits of several selections', () => {
    const doc = ['a ', 'b ', 'c '];
    const edits = [sel(0, 0, 1, 1), sel(1, 0, 2, 1)].flatMap((s) => eolToSpaceEdits(doc, s));
    assert.strictEqual(mergeEdits(edits).length, 1);
    const trim = [cur(0), cur(0, 1), cur(2)].flatMap((s) => trimEdits(doc, s, false, true));
    assert.deepStrictEqual(applyEdits(doc, trim), ['a', 'b ', 'c']);
  });
});
