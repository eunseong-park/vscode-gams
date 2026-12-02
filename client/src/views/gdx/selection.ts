// SPDX-License-Identifier: GPL-3.0-or-later
// Cell selection model shared by the list grid and the pivot grid (pure).
// Studio uses QTableView with ContiguousSelection (gdxsymbolview.ui): one rectangular range,
// extended with Shift+click / Shift+arrows / drag.
import { CellRange, normalizeRange } from './copy';

export interface Cell {
  r: number;
  c: number;
}

export class GridSelection {
  anchor?: Cell;
  active?: Cell;

  constructor(public rows = 0, public cols = 0) {}

  resize(rows: number, cols: number): void {
    this.rows = rows;
    this.cols = cols;
    if (this.active && (this.active.r >= rows || this.active.c >= cols)) this.clear();
  }

  clear(): void {
    this.anchor = undefined;
    this.active = undefined;
  }

  private clampCell(r: number, c: number): Cell {
    return { r: Math.min(Math.max(0, r), Math.max(0, this.rows - 1)), c: Math.min(Math.max(0, c), Math.max(0, this.cols - 1)) };
  }

  /** Make (r, c) active; with `extend` the anchor stays so the range grows. */
  set(r: number, c: number, extend = false): void {
    if (this.rows <= 0 || this.cols <= 0) return;
    const cell = this.clampCell(r, c);
    if (!extend || !this.anchor) this.anchor = cell;
    this.active = cell;
  }

  /** Move the active cell by (dr, dc); without an active cell the first move lands on the origin. */
  move(dr: number, dc: number, extend = false): void {
    if (!this.active) { this.set(0, 0); return; }
    this.set(this.active.r + dr, this.active.c + dc, extend);
  }

  /**
   * Spreadsheet-style block selection (Studio 1.26, Ctrl+Shift+Home / End): the block from the active cell
   * (it becomes the anchor) to (r, c), which becomes the active cell.
   */
  extendFromActive(r: number, c: number): void {
    if (this.rows <= 0 || this.cols <= 0) return;
    this.anchor = this.active ? { ...this.active } : { r: 0, c: 0 };
    this.active = this.clampCell(r, c);
  }

  /** Ctrl+Home / Ctrl+End with an optional Shift: go to (or, with `extend`, select up to) a corner of the data. */
  corner(end: boolean, extend: boolean): void {
    const r = end ? this.rows - 1 : 0;
    const c = end ? this.cols - 1 : 0;
    if (extend) this.extendFromActive(r, c); else this.set(r, c);
  }

  selectAll(): void {
    if (this.rows <= 0 || this.cols <= 0) return;
    this.anchor = { r: 0, c: 0 };
    this.active = { r: this.rows - 1, c: this.cols - 1 };
  }

  range(): CellRange | undefined {
    return this.anchor && this.active ? normalizeRange(this.anchor, this.active) : undefined;
  }

  contains(r: number, c: number): boolean {
    const g = this.range();
    return !!g && r >= g.r0 && r <= g.r1 && c >= g.c0 && c <= g.c1;
  }
}
