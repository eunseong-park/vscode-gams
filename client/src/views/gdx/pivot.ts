// SPDX-License-Identifier: GPL-3.0-or-later
// Pure logic of the table (pivot) view: dimension assignment and block caching.
// Mirrors Studio TableViewModel::initTableView / TableViewDomainModel (src/gdxviewer/tableviewmodel.cpp,
// tableviewdomainmodel.cpp): the default has one column dimension (the last), the rest are rows;
// the user moves dimensions between the row and column area.

export interface PivotState {
  /**
   * Dimensions in the row / column area. For variables / equations the number `dim` stands for the
   * attribute pseudo-dimension (Level, Marginal, ...), which moves like any other dimension (Studio 1.26).
   */
  rowDims: number[];
  colDims: number[];
  /** value slot (0..4) of a pivot without the attribute pseudo-dimension (the chart); 0 otherwise */
  valueField: number;
}

/**
 * Studio 1.26 TableViewModel: dimensions in order, the attribute pseudo-dimension (`withAttr`) last; the
 * columns hold the last real dimension (for dim > 1) plus the attribute.
 */
export function defaultPivot(dim: number, withAttr = false): PivotState {
  const ext = dim + (withAttr ? 1 : 0);
  const all = Array.from({ length: ext }, (_, i) => i);
  const nCol = (dim > 1 ? 1 : 0) + (withAttr ? 1 : 0);
  return { rowDims: all.slice(0, ext - nCol), colDims: all.slice(ext - nCol), valueField: 0 };
}

/** Rows and columns partition the dimensions (plus the attribute pseudo-dimension `dim` with `withAttr`). */
export function isValidPivot(p: PivotState, dim: number, withAttr = false): boolean {
  const ext = dim + (withAttr ? 1 : 0);
  const all = [...p.rowDims, ...p.colDims].sort((a, b) => a - b);
  return all.length === ext && all.every((d, i) => d === i);
}

/** Whether the pivot holds the attribute pseudo-dimension of a `dim`-dimensional variable / equation. */
export const hasAttrDim = (p: PivotState, dim: number): boolean => p.rowDims.includes(dim) || p.colDims.includes(dim);

/**
 * A pivot of a variable / equation saved before the attribute became a dimension: the attribute was the last
 * column dimension then, so it is appended there (the dimension layout is kept).
 */
export function withAttrDim(p: PivotState, dim: number): PivotState {
  return hasAttrDim(p, dim) ? p : { ...p, colDims: [...p.colDims, dim] };
}

/** Position of the attribute pseudo-dimension: its axis and the index among that axis' dimensions. */
export function attrPosition(p: PivotState, dim: number): { axis: 'row' | 'col'; pos: number } | undefined {
  const r = p.rowDims.indexOf(dim);
  if (r >= 0) return { axis: 'row', pos: r };
  const c = p.colDims.indexOf(dim);
  return c >= 0 ? { axis: 'col', pos: c } : undefined;
}

/** Move `dim` into the `target` area at position `pos` (end if omitted). Returns a new state. */
export function moveDim(p: PivotState, dim: number, target: 'row' | 'col', pos?: number): PivotState {
  const rowDims = p.rowDims.filter((d) => d !== dim);
  const colDims = p.colDims.filter((d) => d !== dim);
  const list = target === 'row' ? rowDims : colDims;
  list.splice(pos === undefined ? list.length : Math.max(0, Math.min(pos, list.length)), 0, dim);
  return { ...p, rowDims, colDims };
}

/** Swap rows and columns (transpose). */
export function transpose(p: PivotState): PivotState {
  return { ...p, rowDims: p.colDims, colDims: p.rowDims };
}

export const VALUE_FIELD_NAMES = ['Level', 'Marginal', 'Lower', 'Upper', 'Scale'] as const;

/** Index of the block containing item `i` for a block size. */
export function blockIndex(i: number, size: number): number {
  return Math.floor(i / size);
}

/** Block indices needed to show items [first, last) (clamped to count). */
export function blocksFor(first: number, last: number, size: number, count: number): number[] {
  const out: number[] = [];
  const lo = Math.max(0, first);
  const hi = Math.min(count, last);
  for (let b = blockIndex(lo, size); lo < hi && b * size < hi; b++) out.push(b);
  return out;
}

/** Tiny LRU map used for record pages / table blocks. */
export class LruMap<V> {
  private readonly m = new Map<string | number, V>();
  constructor(private readonly cap: number) {}
  get(k: string | number): V | undefined {
    const v = this.m.get(k);
    if (v !== undefined) {
      this.m.delete(k);
      this.m.set(k, v);
    }
    return v;
  }
  has(k: string | number): boolean {
    return this.m.has(k);
  }
  set(k: string | number, v: V): void {
    this.m.delete(k);
    this.m.set(k, v);
    while (this.m.size > this.cap) this.m.delete(this.m.keys().next().value as string | number);
  }
  clear(): void {
    this.m.clear();
  }
  get size(): number {
    return this.m.size;
  }
}
