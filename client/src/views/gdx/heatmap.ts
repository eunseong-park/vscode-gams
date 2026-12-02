// SPDX-License-Identifier: GPL-3.0-or-later
// Heatmap of the GDX viewer (pure; no DOM). Port of Studio 1.26 src/gdxviewer/heatmapdelegate.cpp
// (symbolCanShowHeatmap, paint), Theme::heatmapColor (src/theme.cpp) and the heated-attribute
// handling of gdxsymbolview.cpp (setHeatedAttributes, applyDefaults, eventFilter):
//  * every numeric cell is tinted by its position between the column's min and max: below the
//    middle towards the "low" tone, above it towards the "high" tone, stronger towards the ends;
//  * min / max are those of the whole symbol, or - with "Use Filter" - the bounds of the column's
//    value filter; columns whose values are all equal stay uncolored;
//  * UNDF / NA (and text) stay uncolored, EPS counts as 0, +INF / -INF take the high / low end;
//  * in the table view of a variable / equation only the "heated" attributes are colored.
import { SV_EPS, SV_MINF, SV_NA, SV_PINF, SV_UNDEF } from './format';
import type { ValueFilterState } from './query';

/** Bounds of one value column (server `gams/gdxDefaults` `stats`). */
export interface ValueStats {
  /** min / max over the ordinary values; null when the column has none */
  min: number | null;
  max: number | null;
  /** every record holds the same raw value */
  allEqual: boolean;
}

/** Studio `equalDouble`: equal within a few ulps. */
export function equalDouble(x: number, y: number): boolean {
  const eps = Number.EPSILON;
  if (Math.abs(x - y) <= eps * 10) return true;
  return Math.abs(x - y) <= eps * Math.max(Math.abs(x), Math.abs(y));
}

/** Studio `symbolCanShowHeatmap`: some column has different values (with "Use Filter": different min and max). */
export function canShowHeatmap(stats: readonly ValueStats[] | undefined, useFilter: boolean): boolean {
  if (!stats) return false;
  return stats.some((s) => (useFilter ? s.min !== null && s.max !== null && !equalDouble(s.min, s.max) : !s.allEqual));
}

/**
 * Why the heatmap button is disabled (Studio tooltip "Disabled: ..."), or '' when it is enabled. Bounds not
 * fetched yet (`stats` and `error` undefined) leave the button enabled.
 */
export function heatmapDisabledReason(o: { symbol: boolean; numeric: boolean; stats?: readonly ValueStats[]; error?: string; useFilter: boolean }): string {
  if (!o.symbol) return 'no symbol';
  if (!o.numeric) return 'no numerical values';
  if (o.error) return o.error;
  if (o.stats && !canShowHeatmap(o.stats, o.useFilter)) return 'equal values per attribute';
  return '';
}

/**
 * Bounds used for a column: the data min / max, or with `useFilter` the bounds of an active value filter
 * (an unset bound falls back to the data bound).
 */
export function heatBounds(s: ValueStats, filter: ValueFilterState | undefined, useFilter: boolean): { min: number | null; max: number | null } {
  if (useFilter && filter) return { min: filter.min ?? s.min, max: filter.max ?? s.max };
  return { min: s.min, max: s.max };
}

/**
 * Position of a value in [0, 1] (Studio `HeatmapDelegate::paint` alpha), or undefined when the cell is not
 * colored (text, acronym, UNDF, NA, or a column whose values are all equal).
 */
export function heatAlpha(v: number | string | null | undefined, s: ValueStats | undefined, b: { min: number | null; max: number | null }): number | undefined {
  if (typeof v !== 'number' || !s || s.allEqual) return undefined;
  if (v === SV_UNDEF || v === SV_NA) return undefined;
  if (v === SV_PINF) return 1;
  if (v === SV_MINF) return 0;
  const x = v === SV_EPS ? 0 : v;
  if (x >= SV_UNDEF) return undefined; // acronym
  if (b.min === null || b.max === null) return 0.5;
  if (equalDouble(b.min, b.max)) return 0.5;
  return Math.max(0, Math.min(1, (x - b.min) / (b.max - b.min)));
}

// Theme::heatmapColor constants
const MIN_SHADE = 0.15;
const MAX_SHADE = 0.75;
const LOW = 0.5;

/** Tone and strength (percent of the tone mixed into the background) for an alpha (Theme::heatmapColor). */
export function heatShade(alpha: number): { tone: 'low' | 'high'; pct: number } {
  const low = alpha <= LOW;
  const t = low ? (LOW - alpha) / LOW : (alpha - LOW) / (1 - LOW);
  return { tone: low ? 'low' : 'high', pct: Math.round((MIN_SHADE + t * (MAX_SHADE - MIN_SHADE)) * 100) };
}

/** CSS background of a heated cell: the tone mixed into the editor background (theme-aware). */
export function heatCss(alpha: number): string {
  const { tone, pct } = heatShade(alpha);
  return `color-mix(in srgb, var(--heat-${tone}) ${pct}%, var(--vscode-editor-background))`;
}

/** Bit of an attribute slot in the heated-attribute mask. */
export const heatBit = (slot: number): number => 1 << slot;

/** Default heated attributes: Level, or the first shown attribute when Level is hidden (Studio applyDefaults). */
export function defaultHeated(attrs: readonly boolean[]): number {
  if (attrs[0]) return heatBit(0);
  const i = attrs.findIndex(Boolean);
  return heatBit(i < 0 ? 0 : i);
}

/**
 * Click on an attribute while the heatmap is on: heat only that attribute; with Ctrl add / remove it. The last
 * heated attribute cannot be removed (Studio eventFilter on the table view filter header).
 */
export function toggleHeated(mask: number, slot: number, add: boolean): number {
  const next = (add ? mask : 0) ^ heatBit(slot);
  return next === 0 ? mask : next;
}

export const isHeated = (mask: number, slot: number): boolean => (mask & heatBit(slot)) !== 0;

/**
 * Heated attributes actually used: those of `mask` that are shown; when none is shown, the default (Level or the
 * first shown attribute, as Studio restores it) so that a heatmap never silently colors nothing.
 */
export function effectiveHeated(mask: number, attrs: readonly boolean[]): number {
  const shown = attrs.reduce((m, on, i) => (on ? m | heatBit(i) : m), 0);
  return mask & shown ? mask & shown : defaultHeated(attrs);
}

/** A `#rgb` / `#rrggbb` (optionally with alpha) color from a setting, or undefined when it is not one. */
export function sanitizeHexColor(v: unknown): string | undefined {
  return typeof v === 'string' && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v.trim()) ? v.trim() : undefined;
}
