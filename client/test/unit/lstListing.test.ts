// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import { buildTree, entryForLine, needsCentering, SymbolLike, targetLine } from '../../src/views/lst/model';

// SYNTHETIC symbols shaped like the server's `lst::document_symbols` for a .lxi with the layout of
// server/tests/fixtures/mini.lxi (B entries top level; D/E/I runs as groups; 0-based lines = lxi lineNr - 1)
const leaf = (name: string, line: number): SymbolLike => ({ name, selectionRange: { start: { line } } });
const group = (name: string, kids: SymbolLike[]): SymbolLike => ({ name, selectionRange: kids[0].selectionRange, children: kids });
const symbols: SymbolLike[] = [
  leaf('C o m p i l a t i o n', 7),
  leaf('Equation Listing    SOLVE ship', 46),
  group('Equation', [leaf('obj', 49), leaf('cap', 54), leaf('dem', 61)]),
  leaf('Solution Report     SOLVE ship', 126),
  leaf('E x e c u t i o n', 183),
  group('Display', [leaf('flow', 183), leaf('total', 193)]),
];

describe('listing view model (Studio LxiViewer)', () => {
  const tree = buildTree(symbols);

  it('keeps the server grouping and captions; groups are virtual nodes (line -1)', () => {
    assert.deepStrictEqual(tree.roots.map((r) => r.label), ['C o m p i l a t i o n', 'Equation Listing    SOLVE ship', 'Equation', 'Solution Report     SOLVE ship', 'E x e c u t i o n', 'Display']);
    const eq = tree.roots[2];
    assert.strictEqual(eq.line, -1);
    assert.deepStrictEqual(eq.children.map((c) => [c.label, c.line]), [['obj', 49], ['cap', 54], ['dem', 61]]);
    assert.strictEqual(eq.children[0].parent, eq);
    assert.strictEqual(tree.roots[0].parent, undefined);
  });

  it('lists the real entries in file order without the groups', () => {
    assert.deepStrictEqual(tree.entries.map((e) => e.line), [7, 46, 49, 54, 61, 126, 183, 183, 193]);
  });

  it('gives stable ids', () => {
    assert.deepStrictEqual(buildTree(symbols).entries.map((e) => e.id), tree.entries.map((e) => e.id));
    assert.strictEqual(new Set(tree.entries.map((e) => e.id)).size, tree.entries.length);
  });

  it('a group jumps to its first child', () => {
    assert.strictEqual(targetLine(tree.roots[2]), 49);
    assert.strictEqual(targetLine(tree.roots[0]), 7);
    assert.strictEqual(targetLine({ id: 'x', label: 'x', line: -1, children: [] }), undefined);
  });

  it('cursor line -> last entry at or above it (jumpToTreeItem)', () => {
    const at = (l: number): string | undefined => entryForLine(tree.entries, l)?.label;
    assert.strictEqual(at(0), 'C o m p i l a t i o n'); // before the second entry: the first one
    assert.strictEqual(at(45), 'C o m p i l a t i o n');
    assert.strictEqual(at(46), 'Equation Listing    SOLVE ship');
    assert.strictEqual(at(53), 'obj');
    assert.strictEqual(at(54), 'cap');
    assert.strictEqual(at(150), 'Solution Report     SOLVE ship');
    // two entries on one line: the scan stops after the last of them
    assert.strictEqual(at(183), 'flow');
    assert.strictEqual(at(10000), 'total');
    assert.strictEqual(entryForLine(tree.entries, 5)?.parent, undefined);
    assert.strictEqual(entryForLine(tree.entries, 60)?.parent, tree.roots[2]);
  });

  it('handles empty and single-entry trees', () => {
    assert.deepStrictEqual(buildTree(undefined), { roots: [], entries: [] });
    assert.strictEqual(entryForLine([], 3), undefined);
    const one = buildTree([leaf('only', 10)]);
    assert.strictEqual(entryForLine(one.entries, 0)?.label, 'only');
    assert.strictEqual(entryForLine(one.entries, 50)?.label, 'only');
  });

  it('reads SymbolInformation-style locations too', () => {
    const t = buildTree([{ name: 'a', location: { range: { start: { line: 4 } } } }]);
    assert.strictEqual(t.entries[0].line, 4);
  });

  it('scrolls only outside the middle band (TextView::jumpTo)', () => {
    // 60 visible lines from 100: band 110..150
    assert.strictEqual(needsCentering(120, 100, 60), false);
    assert.strictEqual(needsCentering(110, 100, 60), false);
    assert.strictEqual(needsCentering(109, 100, 60), true);
    assert.strictEqual(needsCentering(150, 100, 60), false);
    assert.strictEqual(needsCentering(151, 100, 60), true);
    assert.strictEqual(needsCentering(10, 100, 60), true);
  });
});
