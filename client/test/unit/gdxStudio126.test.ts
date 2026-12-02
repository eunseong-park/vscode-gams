// SPDX-License-Identifier: GPL-3.0-or-later
// GDX viewer features ported from GAMS Studio 1.26: heatmap, attribute pseudo-dimension of the table view,
// label filter "Selected items first" / quick select, attribute quick select, record count, block selection,
// search column skipping, Connect export of reordered table layouts.
import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import {
  canShowHeatmap, defaultHeated, effectiveHeated, equalDouble, heatAlpha, heatBounds, heatCss, heatmapDisabledReason, heatShade, isHeated, sanitizeHexColor,
  toggleHeated, ValueStats,
} from '../../src/views/gdx/heatmap';
import { SV_EPS, SV_MINF, SV_NA, SV_PINF, SV_UNDEF } from '../../src/views/gdx/format';
import { attrPosition, defaultPivot, hasAttrDim, isValidPivot, moveDim, withAttrDim } from '../../src/views/gdx/pivot';
import { DEFAULT_VALUE_FILTER, selectedFirst, toggleLabelRange } from '../../src/views/gdx/query';
import { GridSelection } from '../../src/views/gdx/selection';
import { searchStep, startSearch, SearchSpace } from '../../src/views/gdx/search';
import { canTable, defaultSymView, isDefaultView, quickSelectAttr, recordCountText, sanitizeSymView } from '../../src/views/gdx/symview';
import { ConnectSymbol, domainsNew, generateConnectYaml, DEFAULT_SUBSTITUTIONS } from '../../src/views/gdx/connect';
import { connectSymbols, exportPivot } from '../../src/views/gdx/exportExcel';
import type { ExcelExportRequest, ExcelExportSymbol } from '../../src/views/gdx/protocol';
import type { GdxSymbolInfo } from '../../src/views/gdx/model';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
const yaml = require('js-yaml');
const Ajv = require('ajv');
const root = path.resolve(__dirname, '../../..');
const validate = new Ajv({ strict: false }).compile(JSON.parse(fs.readFileSync(path.join(root, 'schemas', 'connect', 'connect.schema.json'), 'utf8')));

const st = (min: number | null, max: number | null, allEqual = false): ValueStats => ({ min, max, allEqual });
const sym = (o: Partial<GdxSymbolInfo>): GdxSymbolInfo => ({ index: 1, name: 'x', dim: 2, kind: 'Variable', records: 6, text: '', domain: ['i', 'j'], ...o });

describe('GDX heatmap (Studio 1.26 HeatmapDelegate)', () => {
  it('maps values to [0, 1] between min and max; specials and equal columns', () => {
    const s = st(-2, 8);
    const b = heatBounds(s, undefined, false);
    assert.strictEqual(heatAlpha(-2, s, b), 0);
    assert.strictEqual(heatAlpha(8, s, b), 1);
    assert.strictEqual(heatAlpha(3, s, b), 0.5);
    assert.strictEqual(heatAlpha(SV_EPS, s, b), 0.2); // EPS counts as 0
    assert.strictEqual(heatAlpha(SV_PINF, s, b), 1);
    assert.strictEqual(heatAlpha(SV_MINF, s, b), 0);
    assert.strictEqual(heatAlpha(SV_UNDEF, s, b), undefined);
    assert.strictEqual(heatAlpha(SV_NA, s, b), undefined);
    assert.strictEqual(heatAlpha('acronym', s, b), undefined);
    assert.strictEqual(heatAlpha(null, s, b), undefined);
    // all values equal: the column is not colored; equal bounds give the middle
    assert.strictEqual(heatAlpha(1, st(1, 1, true), { min: 1, max: 1 }), undefined);
    assert.strictEqual(heatAlpha(1, st(0, 4), { min: 3, max: 3 }), 0.5);
    // outside the (filter) bounds: clamped
    assert.strictEqual(heatAlpha(20, s, { min: 0, max: 10 }), 1);
  });

  it('scales to the value filter bounds with "Use Filter" (unset bounds fall back to the data)', () => {
    const s = st(0, 100);
    const f = { ...DEFAULT_VALUE_FILTER, min: 10 };
    assert.deepStrictEqual(heatBounds(s, f, true), { min: 10, max: 100 });
    assert.deepStrictEqual(heatBounds(s, f, false), { min: 0, max: 100 });
    assert.deepStrictEqual(heatBounds(s, undefined, true), { min: 0, max: 100 });
  });

  it('is disabled when it makes no sense, with the reason', () => {
    assert.ok(!canShowHeatmap([st(1, 1, true), st(null, null, true)], false));
    assert.ok(canShowHeatmap([st(1, 1, true), st(0, 2)], false));
    // with "Use Filter" only min != max counts (an UNDF next to a number is not all-equal, but min == max)
    assert.ok(!canShowHeatmap([st(3, 3, false)], true));
    assert.ok(canShowHeatmap([st(3, 3, false)], false));
    assert.ok(!canShowHeatmap(undefined, false));
    assert.strictEqual(heatmapDisabledReason({ symbol: false, numeric: false, useFilter: false }), 'no symbol');
    assert.strictEqual(heatmapDisabledReason({ symbol: true, numeric: false, useFilter: false }), 'no numerical values');
    assert.strictEqual(heatmapDisabledReason({ symbol: true, numeric: true, useFilter: false }), ''); // bounds not fetched yet
    assert.strictEqual(heatmapDisabledReason({ symbol: true, numeric: true, stats: [st(1, 1, true)], useFilter: false }), 'equal values per attribute');
    assert.strictEqual(heatmapDisabledReason({ symbol: true, numeric: true, error: 'too many records', useFilter: false }), 'too many records');
    assert.ok(equalDouble(0.1 + 0.2, 0.3));
    assert.ok(!equalDouble(1, 1.0001));
  });

  it('tones like Theme::heatmapColor: low tone below the middle, stronger towards the ends', () => {
    assert.deepStrictEqual(heatShade(0), { tone: 'low', pct: 75 });
    assert.deepStrictEqual(heatShade(0.5), { tone: 'low', pct: 15 });
    assert.deepStrictEqual(heatShade(0.75), { tone: 'high', pct: 45 });
    assert.deepStrictEqual(heatShade(1), { tone: 'high', pct: 75 });
    assert.strictEqual(heatCss(1), 'color-mix(in srgb, var(--heat-high) 75%, var(--vscode-editor-background))');
  });

  it('heated attributes: default Level (else the first shown), click selects, Ctrl+click adds / removes, never empty', () => {
    assert.strictEqual(defaultHeated([true, true, true, true, true]), 1);
    assert.strictEqual(defaultHeated([false, false, true, true, false]), 4);
    assert.strictEqual(toggleHeated(1, 2, false), 4);
    assert.strictEqual(toggleHeated(1, 2, true), 5);
    assert.strictEqual(toggleHeated(5, 0, true), 4);
    assert.strictEqual(toggleHeated(4, 2, true), 4); // the last one stays
    assert.ok(isHeated(5, 2) && !isHeated(5, 1));
    // heated but hidden attributes fall back to the default
    assert.strictEqual(effectiveHeated(1, [false, true, true, true, true]), 2);
    assert.strictEqual(effectiveHeated(5, [false, true, true, true, true]), 4);
  });

  it('accepts only hex colors from the settings', () => {
    assert.strictEqual(sanitizeHexColor(' #12ab9f '), '#12ab9f');
    assert.strictEqual(sanitizeHexColor('#abc'), '#abc');
    assert.strictEqual(sanitizeHexColor('red'), undefined);
    assert.strictEqual(sanitizeHexColor('#12ab9f;background:url(x)'), undefined);
    assert.strictEqual(sanitizeHexColor(''), undefined);
    assert.strictEqual(sanitizeHexColor(3), undefined);
  });
});

describe('GDX table view (Studio 1.26 TableViewModel)', () => {
  it('default pivot: last dimension in the columns, attribute last; dim 1 has no column dimension', () => {
    assert.deepStrictEqual(defaultPivot(2), { rowDims: [0], colDims: [1], valueField: 0 });
    assert.deepStrictEqual(defaultPivot(2, true), { rowDims: [0], colDims: [1, 2], valueField: 0 });
    assert.deepStrictEqual(defaultPivot(1), { rowDims: [0], colDims: [], valueField: 0 });
    assert.deepStrictEqual(defaultPivot(1, true), { rowDims: [0], colDims: [1], valueField: 0 });
    assert.deepStrictEqual(defaultPivot(3, true), { rowDims: [0, 1], colDims: [2, 3], valueField: 0 });
    assert.ok(canTable({ dim: 1 }) && !canTable({ dim: 0 }));
  });

  it('the attribute pseudo-dimension moves like a domain and old pivots get it appended', () => {
    const p = defaultPivot(2, true);
    assert.ok(isValidPivot(p, 2, true) && !isValidPivot(p, 2));
    assert.ok(hasAttrDim(p, 2));
    const moved = moveDim(p, 2, 'row', 0);
    assert.deepStrictEqual(moved, { rowDims: [2, 0], colDims: [1], valueField: 0 });
    assert.deepStrictEqual(attrPosition(moved, 2), { axis: 'row', pos: 0 });
    assert.deepStrictEqual(withAttrDim({ rowDims: [1], colDims: [0], valueField: 3 }, 2), { rowDims: [1], colDims: [0, 2], valueField: 3 });
    assert.strictEqual(withAttrDim(moved, 2), moved);
    // persisted state: an old (pre-1.26) variable pivot keeps its layout, the attribute becomes the last column dimension
    const v = sanitizeSymView({ mode: 'table', pivot: { rowDims: [1], colDims: [0], valueField: 1 } }, sym({}));
    assert.deepStrictEqual(v.pivot, { rowDims: [1], colDims: [0, 2], valueField: 1 });
    const w = sanitizeSymView({ mode: 'table', pivot: { rowDims: [2, 1], colDims: [0], valueField: 0 } }, sym({}));
    assert.deepStrictEqual(w.pivot.rowDims, [2, 1]);
    // parameters never take the pseudo-dimension
    assert.deepStrictEqual(sanitizeSymView({ pivot: { rowDims: [2, 1], colDims: [0] } }, sym({ kind: 'Parameter' })).pivot, defaultPivot(2));
  });
});

describe('GDX symbol view state (Studio 1.26)', () => {
  it('persists the heatmap state and heated attributes; reset turns the heatmap off', () => {
    const s = sym({});
    const d = defaultSymView(s);
    assert.deepStrictEqual([d.heatmap, d.heatmapUseFilter, d.heated], [false, false, 1]);
    assert.ok(isDefaultView(d, s));
    const v = sanitizeSymView({ heatmap: true, heatmapUseFilter: true, heated: 6 }, s);
    assert.deepStrictEqual([v.heatmap, v.heatmapUseFilter, v.heated], [true, true, 6]);
    assert.ok(!isDefaultView(v, s));
    assert.strictEqual(sanitizeSymView({ heated: 0 }, s).heated, 1);
    assert.strictEqual(sanitizeSymView({ heated: 'x' }, s).heated, 1);
  });

  it('quick select of attributes keeps only the clicked one', () => {
    assert.deepStrictEqual(quickSelectAttr([true, true, false, true, true], 2), [false, false, true, false, false]);
    assert.deepStrictEqual(quickSelectAttr([true, false, false, false, false], 9), [true, false, false, false, false]);
  });

  it('record count: visible / total with a tooltip', () => {
    assert.deepStrictEqual(recordCountText(3, 10, false), { text: '3/10 records', tooltip: 'Showing 3 of 10 records.' });
    assert.deepStrictEqual(recordCountText(1, 1, true), { text: '1/1 record', tooltip: 'Showing 1 of 1 record (default values squeezed).' });
    assert.strictEqual(recordCountText(undefined, 5, false).text, '5 records');
  });
});

describe('GDX label filter (Studio 1.26 LabelFilterDialog / QuickSelectListView)', () => {
  it('"Selected items first" keeps the original order within checked and unchecked labels', () => {
    assert.deepStrictEqual(selectedFirst(['a', 'b', 'c', 'd'], new Set(['d', 'b'])), ['b', 'd', 'a', 'c']);
  });
  it('Shift+click toggles the range to the inverse of the clicked label', () => {
    const shown = ['a', 'b', 'c', 'd', 'e'];
    const checked = new Set(['a', 'b', 'c', 'd', 'e']);
    toggleLabelRange(shown, checked, 1, 3);
    assert.deepStrictEqual([...checked].sort(), ['a', 'e']);
    toggleLabelRange(shown, checked, undefined, 1); // no previous click: from the first label
    assert.deepStrictEqual([...checked].sort(), ['a', 'b', 'e']);
    toggleLabelRange(shown, checked, 4, 9); // out of range: nothing
    assert.deepStrictEqual([...checked].sort(), ['a', 'b', 'e']);
  });
});

describe('GDX grid block selection (Studio 1.26 Ctrl+Shift+Home / End)', () => {
  it('extends from the active cell, which becomes the anchor', () => {
    const g = new GridSelection(10, 4);
    g.set(2, 1);
    g.set(5, 3, true); // anchor (2,1), active (5,3)
    g.corner(false, true);
    assert.deepStrictEqual(g.range(), { r0: 0, r1: 5, c0: 0, c1: 3 });
    assert.deepStrictEqual(g.active, { r: 0, c: 0 });
    g.set(4, 2);
    g.corner(true, true);
    assert.deepStrictEqual(g.range(), { r0: 4, r1: 9, c0: 2, c1: 3 });
    g.corner(false, false);
    assert.deepStrictEqual(g.range(), { r0: 0, r1: 0, c0: 0, c1: 0 });
    const e = new GridSelection(0, 0);
    e.corner(true, true);
    assert.strictEqual(e.range(), undefined);
  });
});

describe('GDX search column skipping (Studio 1.26)', () => {
  it('never examines (or loads) skipped columns', () => {
    const asked: number[] = [];
    const space: SearchSpace = {
      rows: 3, cols: 3,
      texts: (r, c) => { asked.push(c); return [c === 2 && r === 1 ? 'hit' : 'x']; },
      skipCol: (c) => c === 0,
    };
    const step = searchStep(space, startSearch(space, undefined, 1)!, 1, (t) => t === 'hit');
    assert.deepStrictEqual(step, { kind: 'found', r: 1, c: 2 });
    assert.ok(!asked.includes(0));
    const none = searchStep({ ...space, skipCol: () => true }, startSearch(space, undefined, 1)!, 1, () => true);
    assert.deepStrictEqual(none, { kind: 'none' });
  });
});

describe('Connect file of reordered table layouts (Studio 1.26 ExportDriver)', () => {
  const base = { gdxFile: 'm.gdx', excelFile: 'm.xlsx', applyFilters: false, hiddenAttributes: false, substitutions: DEFAULT_SUBSTITUTIONS };
  const cs = (o: Partial<ConnectSymbol> & { name: string }): ConnectSymbol => ({ dim: 2, kind: 'Parameter', attrs: [true, true, true, true, true], ...o });
  const check = (text: string): any[] => {
    const doc = yaml.load(text);
    assert.ok(validate(doc), `${JSON.stringify(validate.errors)}\n${text}`);
    return doc;
  };

  it('domainsNew: table order, attribute appended to an order of the real dimensions, else natural', () => {
    assert.strictEqual(domainsNew(2, [1, 0], false), '(1,0)');
    assert.strictEqual(domainsNew(2, [1, 0], true), '(1,0,2)');
    assert.strictEqual(domainsNew(2, [2, 0, 1], true), '(2,0,1)');
    assert.strictEqual(domainsNew(2, undefined, true), '(0,1,2)');
    assert.strictEqual(domainsNew(2, [2, 0, 1], false), '(0,1)');
  });

  it('variable with the attribute in the rows: second projection reorders and sorts; column dimension from the view', () => {
    const doc = check(generateConnectYaml({ ...base, symbols: [cs({ name: 'x', kind: 'Variable', attrs: [true, true, false, false, false], tableOrder: [2, 0, 1], tableColDims: 1 })] }));
    assert.deepStrictEqual(doc[1], { Projection: { name: 'x.[l, m](0,1)', newName: 'x_proj_(0,1)' } });
    assert.deepStrictEqual(doc[2], { Projection: { name: 'x_proj_(0,1,2)', newName: 'x_proj2_(2,0,1)' } });
    assert.match(doc[3].PythonCode.code, /data\['x_proj2_'\]\.records=r\.sort_values/);
    assert.deepStrictEqual(doc.at(-1).ExcelWriter.symbols, [{ name: 'x_proj2_', range: 'x!A1', columnDimension: 1 }]);
  });

  it('natural order needs no reordering; a parameter with swapped dimensions is reordered once', () => {
    const doc = check(generateConnectYaml({
      ...base, symbols: [cs({ name: 'x', kind: 'Variable', tableOrder: [0, 1, 2], tableColDims: 2 }), cs({ name: 'p', tableOrder: [1, 0], tableColDims: 1 })],
    }));
    assert.strictEqual(doc.filter((d: any) => d.Projection).length, 2);
    assert.deepStrictEqual(doc[2], { Projection: { name: 'p(0,1)', newName: 'p_proj_(1,0)' } });
    assert.deepStrictEqual(doc.at(-1).ExcelWriter.symbols, [
      { name: 'x_proj_', range: 'x!A1', columnDimension: 2 }, { name: 'p_proj_', range: 'p!A1', columnDimension: 1 },
    ]);
  });

  it('export request: variables in the table view always carry the attribute dimension; dim 1 has a table layout', () => {
    const ex = (o: Partial<ExcelExportSymbol>): ExcelExportSymbol => ({
      index: 1, name: 'x', dim: 2, kind: 'Variable', domain: ['i', 'j'], view: 'table', attrs: [true, true, true, true, true], labelFilters: {}, valueFilters: {},
      pivot: { rowDims: [1], colDims: [0], valueField: 0 }, ...o,
    });
    assert.deepStrictEqual(exportPivot(ex({})), { rowDims: [1], colDims: [0, 2], valueField: 0 });
    assert.deepStrictEqual(exportPivot(ex({ kind: 'Parameter' })), { rowDims: [1], colDims: [0], valueField: 0 });
    assert.strictEqual(exportPivot(ex({ view: 'list' })), undefined);
    const req = { symbols: [ex({}), ex({ name: 'p', kind: 'Parameter', dim: 1, pivot: { rowDims: [0], colDims: [], valueField: 0 } })] } as unknown as ExcelExportRequest;
    const c = connectSymbols(req);
    assert.deepStrictEqual([c[0].tableOrder, c[0].tableColDims], [[1, 0, 2], 2]);
    assert.deepStrictEqual([c[1].tableOrder, c[1].tableColDims], [[0], 0]);
  });
});
