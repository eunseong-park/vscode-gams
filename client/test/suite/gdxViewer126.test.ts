// SPDX-License-Identifier: GPL-3.0-or-later
// Language server side of the GDX viewer features ported from GAMS Studio 1.26 (no GAMS run needed):
// heatmap bounds (`gams/gdxDefaults` stats) and the attribute pseudo-dimension of the table view.
import * as assert from 'assert';
import * as vscode from 'vscode';
import { activate, file, startRawClient } from './helpers';

interface Stats { min: number | null; max: number | null; allEqual: boolean }
interface Table {
  rowCount: number; colCount: number; rowHeaders: string[][]; colHeaders: string[][]; cells: unknown[][];
  rowSlots?: number[]; colSlots?: number[]; records?: number;
}

suite('GDX viewer Studio 1.26 protocol', () => {
  suiteSetup(activate);

  test('heatmap settings are contributed', () => {
    const c = vscode.workspace.getConfiguration('gams.gdxViewer');
    assert.strictEqual(c.get('heatmapLowColor'), '');
    assert.strictEqual(c.get('heatmapHighColor'), '');
  });

  test('gams/gdxDefaults reports heatmap bounds; gams/gdxTable moves the attribute like a dimension', async () => {
    const c = await startRawClient();
    try {
      const p = file('mini.gdx').fsPath;
      const syms = (await c.sendRequest<{ symbols: Array<{ index: number; name: string; kind: string; dim: number }> }>('gams/gdxSymbols', { path: p })).symbols;
      const v = syms.find((s) => s.kind === 'Variable' && s.dim === 2);
      const par = syms.find((s) => s.kind === 'Parameter' && s.dim >= 1);
      assert.ok(v && par, 'mini.gdx has a 2-dim variable and a parameter');
      const d = await c.sendRequest<{ allDefault: boolean[]; stats: Stats[] }>('gams/gdxDefaults', { path: p, symbolIndex: v.index });
      assert.strictEqual(d.stats.length, 5);
      for (const s of d.stats) if (s.min !== null && s.max !== null) assert.ok(s.min <= s.max);
      const dp = await c.sendRequest<{ stats: Stats[] }>('gams/gdxDefaults', { path: p, symbolIndex: par.index });
      assert.strictEqual(dp.stats.length, 1);

      // attribute innermost in the columns (Studio 1.26 default), two attributes shown
      const t = await c.sendRequest<Table>('gams/gdxTable', { path: p, symbolIndex: v.index, rowDims: [0], colDims: [1, 2], attrs: [0, 1] });
      const base = await c.sendRequest<Table>('gams/gdxTable', { path: p, symbolIndex: v.index, rowDims: [0], colDims: [1] });
      assert.strictEqual(t.colCount, base.colCount * 2);
      assert.deepStrictEqual(t.colHeaders.slice(0, 2).map((h) => h[1]), ['Level', 'Marginal']);
      assert.deepStrictEqual(t.colSlots?.slice(0, 2), [0, 1]);
      assert.strictEqual(typeof t.records, 'number');
      // attribute in the rows
      const r = await c.sendRequest<Table>('gams/gdxTable', { path: p, symbolIndex: v.index, rowDims: [2, 0], colDims: [1], attrs: [0, 1] });
      assert.strictEqual(r.rowCount, base.rowCount * 2);
      assert.strictEqual(r.rowHeaders[0][0], 'Level');
      assert.strictEqual(r.rowSlots?.[r.rowSlots.length - 1], 1);
    } finally {
      await c.stop();
    }
  });
});
