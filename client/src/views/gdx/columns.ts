// SPDX-License-Identifier: GPL-3.0-or-later
// Column width helpers shared by the symbol table, list view and table view (pure).
// Studio resizes with QHeaderView (drag, double-click = resizeColumnToContents, "Auto Resize
// Columns" = resizeColumnsToContents; gdxsymbolview.cpp autoResize*Columns).

export const MIN_COL_W = 40;
export const MAX_COL_W = 1200;

export function clampWidth(w: number, min = MIN_COL_W, max = MAX_COL_W): number {
  if (!Number.isFinite(w)) return min;
  return Math.round(Math.min(max, Math.max(min, w)));
}

/** New width while dragging a header edge: start width + pointer movement. */
export function resizedWidth(startWidth: number, dx: number, min = MIN_COL_W, max = MAX_COL_W): number {
  return clampWidth(startWidth + dx, min, max);
}

export interface FitOptions {
  /** cell padding left + right and border */
  padding?: number;
  /** extra px for header decorations (sort mark, filter button) added to the header only */
  headerExtra?: number;
  min?: number;
  max?: number;
}

/** Width that shows the widest of `header` and `texts` completely. `measure` returns text width in px. */
export function fitWidth(header: string, texts: Iterable<string>, measure: (s: string) => number, o: FitOptions = {}): number {
  const pad = o.padding ?? 14;
  let w = measure(header) + (o.headerExtra ?? 0);
  for (const t of texts) {
    const m = measure(t);
    if (m > w) w = m;
  }
  return clampWidth(Math.ceil(w + pad), o.min, o.max);
}

/** Saved widths (keyed by column id) overlaid on defaults; invalid entries are dropped. */
export function widthsFor(ids: readonly string[], saved: Record<string, number> | undefined, defaults: (id: string) => number): number[] {
  return ids.map((id) => {
    const w = saved?.[id];
    return typeof w === 'number' && Number.isFinite(w) ? clampWidth(w) : defaults(id);
  });
}

/** Keep only plausible entries of an untrusted widths record. */
export function sanitizeWidths(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && k.length < 24) out[k] = clampWidth(v);
    }
  }
  return out;
}

// ---- "Auto Resize Columns" mode (Studio GdxSymbolViewState sfAutoResizeLV / sfAutoResizeTV) ----
// Studio keeps one flag per symbol for the list view and one for the table view, both on by default
// (gdxsymbolviewstate.cpp constructor). "Auto Resize Columns" (Ctrl+R) fits and turns the flag on
// (gdxsymbolview.cpp autoResizeListViewColumns / autoResizeTableViewColumns); any other change of a column
// width - dragging an edge, or double-clicking it (QTableView resizeColumnToContents) - emits
// QHeaderView::sectionResized and turns it off (onResizeColumnsLV / onResizeColumnsTV).

/** What asks for a fit:
 * - `shown`: the view of a symbol was (re)built and its first data arrived (Studio: first init, restored state,
 *   GdxSymbol::triggerListViewAutoResize while loading);
 * - `columns`: the set of columns changed under a loaded view (attributes, squeezed defaults, table filters);
 * - `pivot`: the table dimensions were rearranged (Studio NestedHeaderView::dropEvent calls autoResizeTableViewColumns);
 * - `command`: "Auto Resize Columns" (toolbar, context menu, Ctrl+R). */
export type FitTrigger = 'shown' | 'columns' | 'pivot' | 'command';

/** Whether `trigger` fits the columns of a view whose auto-resize flag is `auto`, and the flag afterwards. */
export function autoFitDecision(auto: boolean, trigger: FitTrigger): { fit: boolean; auto: boolean } {
  if (trigger === 'command' || trigger === 'pivot') return { fit: true, auto: true };
  return { fit: auto, auto };
}

/**
 * Defers a fit until the data requests of a freshly loaded view have settled: `arm()` when the view's data is
 * reset, `settle(inFlight)` after each response (with the requests still pending). Returns true exactly once per
 * `arm()`, when nothing is in flight any more - later pages / blocks (scrolling) do not refit.
 */
export class FitGate {
  private armed = false;
  arm(): void { this.armed = true; }
  settle(inFlight: number): boolean {
    if (!this.armed || inFlight > 0) return false;
    this.armed = false;
    return true;
  }
}
