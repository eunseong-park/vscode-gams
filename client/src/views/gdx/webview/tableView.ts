// SPDX-License-Identifier: GPL-3.0-or-later
// Table (pivot) view: dimensions arranged in row / column areas (Studio TableViewModel /
// TableViewDomainModel), windows of the pivot fetched from the server in blocks.
import { cellCount, CellRange, MAX_COPY_CELLS, tableCopyRows } from '../copy';
import { autoFitDecision, FitGate, widthsFor } from '../columns';
import { formatValue } from '../format';
import { GdxSymbolInfo, keyHeader, normalizeValue } from '../model';
import { effectiveHeated, isHeated, toggleHeated } from '../heatmap';
import { attrPosition, blocksFor, hasAttrDim, LruMap, moveDim, PivotState, transpose, VALUE_FIELD_NAMES } from '../pivot';
import type { TableResult } from '../protocol';
import { isDefaultValueFilter } from '../query';
import { hasAttributes, isSetLike } from '../symview';
import { el } from './dom';
import { createPivotGrid, PivotCell, PivotGrid } from './pivotGrid';
import { errText, isLimitError, rpc } from './rpc';
import { autoFit, copyValueText, displayFormat, heatmapActive, heatOf, hooks, manualResize, queryParams, S, valueCols } from './state';
import { filterButton, isSpecial } from './listView';
import { activeMatch, isMatchText } from './searchState';

const TBL_ROWS = 100;
const TBL_COLS = 30;
export const COL_W = 110;
export const RHDR_W = 120;

export const table = {
  rowCount: 0,
  colCount: 0,
  blocks: new LruMap<TableResult>(120),
  blockReq: new Map<string, Promise<void>>(),
  rowHdr: new Map<number, string[]>(),
  colHdr: new Map<number, string[]>(),
  /** attribute slot of a row / column when the attribute pseudo-dimension is on that axis */
  rowSlot: new Map<number, number>(),
  colSlot: new Map<number, number>(),
  /** records in the pivot (after the filters); undefined until the first block arrived */
  records: undefined as number | undefined,
  grid: undefined as PivotGrid | undefined,
  /** fit the columns once the first blocks after a reset arrived (view shown, pivot / attributes / filters changed) */
  fit: new FitGate(),
};

/** Header text of a pivot dimension: the domain with its index, or "Attribute" for the attribute pseudo-dimension. */
export function dimTitle(s: Pick<GdxSymbolInfo, 'dim' | 'domain' | 'kind'>, d: number): string {
  return d === s.dim && hasAttributes(s) ? 'Attribute' : keyHeader(s.domain, d);
}

/**
 * Members of `gams/gdxTable` for the current view: the dimensions and, for variables / equations, the shown
 * attributes (the Attributes menu; with "Squeeze Defaults" those holding only defaults are left out).
 */
export function tableParams(): { symbolIndex: number; rowDims: number[]; colDims: number[]; valueField: number; attrs?: number[] } {
  const s = S.selected!;
  const p = S.view.pivot;
  const out = { symbolIndex: s.index, rowDims: p.rowDims, colDims: p.colDims, valueField: p.valueField };
  return hasAttributes(s) && hasAttrDim(p, s.dim) ? { ...out, attrs: valueCols() } : out;
}

/** Attribute slot of a table cell (variables / equations), 0 for parameters. */
function slotOf(r: number, c: number): number {
  return table.rowSlot.get(r) ?? table.colSlot.get(c) ?? (hasAttributes(S.selected!) ? S.view.pivot.valueField : 0);
}

const bkey = (br: number, bc: number): string => `${br},${bc}`;

function cellOf(r: number, c: number): number | string | null | undefined {
  const blk = table.blocks.get(bkey(Math.floor(r / TBL_ROWS), Math.floor(c / TBL_COLS)));
  return blk?.cells[r - blk.rowOffset]?.[c - blk.colOffset];
}

export function blockLoaded(r: number, c: number): boolean {
  return table.blocks.has(bkey(Math.floor(r / TBL_ROWS), Math.floor(c / TBL_COLS)));
}

export function ensureBlock(br: number, bc: number): Promise<void> {
  const key = bkey(br, bc);
  if (table.blocks.has(key) || !S.selected || S.loadError) return Promise.resolve();
  const inflight = table.blockReq.get(key);
  if (inflight) return inflight;
  const g = S.gen;
  const prom = rpc<TableResult>('table', {
    ...tableParams(),
    rowOffset: br * TBL_ROWS, rowLimit: TBL_ROWS, colOffset: bc * TBL_COLS, colLimit: TBL_COLS, ...queryParams(false),
  }).then((m) => {
    if (g !== S.gen) return;
    const kind = S.selected!.kind;
    m.cells = m.cells.map((r) => r.map((v) => (v === null ? null : normalizeValue(v, kind))));
    table.blocks.set(key, m);
    table.rowCount = m.rowCount;
    table.colCount = m.colCount;
    if (m.records !== undefined) table.records = m.records;
    m.rowHeaders.forEach((h, i) => table.rowHdr.set(m.rowOffset + i, h));
    m.colHeaders.forEach((h, i) => table.colHdr.set(m.colOffset + i, h));
    m.rowSlots?.forEach((v, i) => table.rowSlot.set(m.rowOffset + i, v));
    m.colSlots?.forEach((v, i) => table.colSlot.set(m.colOffset + i, v));
  }).catch((e: unknown) => {
    if (g !== S.gen) return;
    const msg = errText(e);
    if (isLimitError(msg)) hooks.limitHit(msg); else S.loadError = msg;
  }).finally(() => {
    if (g !== S.gen) return;
    table.blockReq.delete(key);
    hooks.chrome();
    if (S.loadError) { hooks.rebuild(); return; }
    table.grid?.refresh();
    if (table.fit.settle(table.blockReq.size)) autoFit('table', 'shown', () => table.grid?.autoFit());
  });
  table.blockReq.set(key, prom);
  return prom;
}

const fmtCell = (v: number | string | null | undefined): string => (v === null || v === undefined ? '' : formatValue(v, displayFormat()));

function source() {
  const s = S.selected!;
  const p = S.view.pivot;
  return {
    get rowCount() { return table.rowCount; },
    get colCount() { return table.colCount; },
    rowDimCount: Math.max(1, p.rowDims.length),
    colDimCount: p.colDims.length,
    rowTitles: p.rowDims.length ? p.rowDims.map((d) => dimTitle(s, d)) : [''],
    colFallback: 'Value',
    numeric: !isSetLike(s),
    cell(r: number, c: number): PivotCell | undefined {
      const v = cellOf(r, c);
      if (v === undefined) return undefined;
      const cell: PivotCell = { text: fmtCell(v), special: isSpecial(v) };
      if (v !== null && heatmapActive()) {
        // variables / equations: only the heated attributes (Studio TableViewModel::data, UserRole)
        const slot = slotOf(r, c);
        if (!hasAttributes(s) || isHeated(effectiveHeated(S.view.heated, S.view.attrs), slot)) cell.heat = heatOf(slot, v);
      }
      return cell;
    },
    rowHeader: (r: number) => table.rowHdr.get(r),
    colHeader: (c: number) => table.colHdr.get(c),
    prefetch(r0: number, r1: number, c0: number, c1: number): void {
      // before the first block arrives the counts are unknown: ask for block (0,0)
      const nr = table.rowCount || TBL_ROWS;
      const nc = table.colCount || TBL_COLS;
      for (const br of blocksFor(r0, r1, TBL_ROWS, nr)) for (const bc of blocksFor(c0, c1, TBL_COLS, nc)) void ensureBlock(br, bc);
    },
  };
}

function widths() {
  const p = S.view.pivot;
  const ids = p.rowDims.length ? p.rowDims.map((_, i) => `tr${i}`) : ['tr0'];
  return { colW: widthsFor(['tc'], S.view.widths, () => COL_W)[0], rowW: widthsFor(ids, S.view.widths, () => RHDR_W) };
}

export function mountTable(container: HTMLElement): void {
  const w = widths();
  table.grid = createPivotGrid(container, source(), {
    colWidth: w.colW,
    rowHdrWidths: w.rowW,
    onResize: (id, width, final) => { S.view.widths[id] = width; if (final) hooks.persist(); },
    onManualResize: () => manualResize('table'),
    onSelectionChange: () => hooks.chrome(),
    onContextMenu: (e, cell) => hooks.cellMenu(e, cell),
    isMatch: (r, c) => {
      const v = cellOf(r, c);
      return v !== undefined && isMatchText(fmtCell(v));
    },
    activeMatch,
    emptyText: () => 'No Data',
  });
}

export function resetTable(): void {
  S.gen++;
  table.blocks.clear();
  table.blockReq.clear();
  table.rowHdr.clear();
  table.colHdr.clear();
  table.rowSlot.clear();
  table.colSlot.clear();
  table.records = undefined;
  table.rowCount = 0;
  table.colCount = 0;
  table.fit.arm();
  S.loadError = '';
  hooks.chrome();
  if (table.grid) {
    const w = widths();
    table.grid.setSource(source());
    table.grid.setWidths(w.colW, w.rowW);
  }
}

/** Header labels of a row / column without the attribute name (attributes are not searched, Studio NestedHeaderView). */
function labelsOf(h: readonly string[] | undefined, p: PivotState, axis: 'row' | 'col'): string[] {
  const s = S.selected!;
  const ap = hasAttributes(s) ? attrPosition(p, s.dim) : undefined;
  return (h ?? []).filter((_, k) => !(ap && ap.axis === axis && ap.pos === k));
}

export function tableTexts(r: number, c: number): readonly string[] | undefined {
  const v = cellOf(r, c);
  if (v === undefined) return undefined;
  const p = S.view.pivot;
  const out = [fmtCell(v)];
  // row labels match only in the first column (Studio 1.26 matchAndSelect); column labels only in the first row
  if (c === 0) out.push(...labelsOf(table.rowHdr.get(r), p, 'row'));
  if (r === 0) out.push(...labelsOf(table.colHdr.get(c), p, 'col'));
  return out;
}

export function tableCopy(range: CellRange, withLabels: boolean): Promise<string[][] | undefined> {
  const s = S.selected!;
  const p = S.view.pivot;
  if (cellCount(range) > MAX_COPY_CELLS) { hooks.status('Selection too large to copy.'); return Promise.resolve(undefined); }
  return rpc<TableResult>('table', {
    ...tableParams(),
    rowOffset: range.r0, rowLimit: range.r1 - range.r0 + 1, colOffset: range.c0, colLimit: range.c1 - range.c0 + 1, ...queryParams(false),
  }).then((m) => tableCopyRows(
    { r0: 0, r1: m.cells.length - 1, c0: 0, c1: (m.cells[0]?.length ?? 1) - 1 },
    {
      rowDimCount: p.rowDims.length,
      colDimCount: p.colDims.length,
      rowHeader: (r) => m.rowHeaders[r] ?? [],
      colHeader: (c) => m.colHeaders[c] ?? [],
      cell: (r, c) => { const v = m.cells[r]?.[c]; return copyValueText(v === null || v === undefined ? null : normalizeValue(v, s.kind)); },
    },
    withLabels,
  ));
}

/** Row / column dimension chips (drag to move between the areas, Studio TableViewDomainModel). */
export function renderPivotBar(bar: HTMLElement): void {
  bar.textContent = '';
  const s = S.selected;
  if (!s) return;
  const view = S.view;
  const p = view.pivot;
  const ve = hasAttributes(s);
  // Studio NestedHeaderView::dropEvent: rearranging the dimensions refits the table and turns auto resize on
  const change = (): void => { view.autoTV = autoFitDecision(view.autoTV, 'pivot').auto; hooks.persist(); hooks.rebuild(); };
  // the attribute pseudo-dimension (number s.dim) of variables / equations moves like a domain (Studio 1.26)
  const validDim = (d: number): boolean => Number.isInteger(d) && d >= 0 && (d < s.dim || (ve && d === s.dim));
  const zone = (title: string, dims: number[], target: 'row' | 'col'): HTMLElement => {
    const z = el('div', 'zone');
    z.append(el('span', 'zonelbl', title));
    const holder = el('span', 'chips');
    dims.forEach((d) => {
      const isAttr = ve && d === s.dim;
      const chip = el('span', isAttr ? 'chip attr' : 'chip');
      chip.draggable = true;
      chip.title = `Drag to reorder or move to ${target === 'row' ? 'columns' : 'rows'}`;
      chip.append(el('span', undefined, dimTitle(s, d)));
      if (!isAttr) chip.append(filterButton(!!view.filters.labels[d], (b) => hooks.openLabelFilter(d, b)));
      const mv = el('span', 'fbtn', '⇄');
      mv.title = target === 'row' ? 'Move to columns' : 'Move to rows';
      mv.onclick = () => { view.pivot = moveDim(view.pivot, d, target === 'row' ? 'col' : 'row'); change(); };
      chip.append(mv);
      chip.ondragstart = (e) => { e.dataTransfer?.setData('text/plain', String(d)); e.dataTransfer!.effectAllowed = 'move'; };
      holder.append(chip);
    });
    z.append(holder);
    z.ondragover = (e) => { e.preventDefault(); z.classList.add('over'); };
    z.ondragleave = () => z.classList.remove('over');
    z.ondrop = (e) => {
      e.preventDefault();
      z.classList.remove('over');
      const d = Number(e.dataTransfer?.getData('text/plain'));
      if (!validDim(d)) return;
      const chips = Array.from(holder.children) as HTMLElement[];
      let pos = chips.findIndex((c) => e.clientX < c.getBoundingClientRect().left + c.offsetWidth / 2);
      if (pos < 0) pos = chips.length;
      const cur = (target === 'row' ? view.pivot.rowDims : view.pivot.colDims).indexOf(d);
      if (cur >= 0 && cur < pos) pos--;
      view.pivot = moveDim(view.pivot, d, target, pos);
      change();
    };
    return z;
  };
  bar.append(zone('Rows', p.rowDims, 'row'), zone('Columns', p.colDims, 'col'));
  const tr = el('button', undefined, 'Transpose');
  tr.title = 'Swap rows and columns';
  tr.onclick = () => { view.pivot = transpose(view.pivot); change(); };
  bar.append(tr);
  if (ve) {
    // one tag per shown attribute: its value filter and, with the heatmap on, the heated attribute selection
    // (Studio 1.26: click an attribute in the filter header, Ctrl+click to heat several)
    const heat = heatmapActive();
    const tags = el('span', 'chips');
    for (const slot of valueCols()) {
      const t = el('span', 'atag' + (heat ? ' heatable' : '') + (heat && isHeated(effectiveHeated(view.heated, view.attrs), slot) ? ' heated' : ''));
      t.append(el('span', undefined, VALUE_FIELD_NAMES[slot]));
      const f = view.filters.values[slot];
      t.append(filterButton(!!f && !isDefaultValueFilter(f), (b) => hooks.openValueFilter(slot, b)));
      t.title = heat ? 'Click to color this attribute in the heatmap, Ctrl+click to add or remove it' : `Value filter of ${VALUE_FIELD_NAMES[slot]}`;
      if (heat) {
        t.onclick = (e) => {
          view.heated = toggleHeated(effectiveHeated(view.heated, view.attrs), slot, e.ctrlKey || e.metaKey);
          hooks.persist();
          renderPivotBar(bar);
          table.grid?.refresh();
        };
      }
      tags.append(t);
    }
    bar.append(el('span', 'zonelbl', 'Attributes'), tags);
  } else if (s.kind === 'Parameter') {
    const f = view.filters.values[0];
    bar.append(filterButton(!!f && !isDefaultValueFilter(f), (b) => hooks.openValueFilter(0, b)));
  }
}
