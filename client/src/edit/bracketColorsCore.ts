// SPDX-License-Identifier: GPL-3.0-or-later
// Pure (vscode-free) helpers for the bracket nesting colors (`gams/bracketDepths`).

/** VS Code's `editorBracketHighlight.foreground1` .. `foreground6` (they cycle by depth). */
export const COLOR_COUNT = 6;
/** Index of the decoration type for invalid (unmatched or mismatched) brackets. */
export const INVALID_INDEX = COLOR_COUNT;

export const THEME_COLOR_IDS: readonly string[] = [
  ...Array.from({ length: COLOR_COUNT }, (_, i) => `editorBracketHighlight.foreground${i + 1}`),
  'editorBracketHighlight.unexpectedBracket.foreground',
];

export interface PosJson { line: number; character: number }
export interface RangeJson { start: PosJson; end: PosJson }
export interface BracketDepth { range: RangeJson; depth: number; valid: boolean }

/** All six bracket colors (indices into `THEME_COLOR_IDS`). */
export const FULL_POOL: readonly number[] = Array.from({ length: COLOR_COUNT }, (_, i) => i);
/** The bracket colors VS Code's default themes define (`foreground4..6` default to transparent there). */
export const DEFAULT_POOL: readonly number[] = [0, 1, 2];

/**
 * Decoration type index of a bracket. Like VS Code with `editor.bracketPairColorization.independentColorPoolPerBracketType`
 * off (the default), one color pool for all bracket types: the color only depends on the nesting level. Like VS Code,
 * the cycle only runs over the theme's non-transparent bracket colors (`pool`); otherwise brackets at the levels of the
 * transparent colors would be invisible.
 */
export function colorIndex(depth: number, valid: boolean, pool: readonly number[] = FULL_POOL): number {
  if (!valid) return INVALID_INDEX;
  const p = pool.length ? pool : DEFAULT_POOL;
  return p[((Math.trunc(depth) % p.length) + p.length) % p.length];
}

/** Group the ranges of a `gams/bracketDepths` result by decoration type (index 0..6). */
export function groupByType(brackets: readonly BracketDepth[], pool: readonly number[] = FULL_POOL): RangeJson[][] {
  const out: RangeJson[][] = THEME_COLOR_IDS.map(() => []);
  for (const b of brackets) out[colorIndex(b.depth, b.valid, pool)].push(b.range);
  return out;
}

/** Whether a theme color value is fully transparent (`#RGBA`/`#RRGGBBAA` with alpha 0, or `transparent`). */
export function isTransparent(value: string): boolean {
  const v = value.trim().toLowerCase();
  if (v === 'transparent') return true;
  const m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (!m) return false;
  const h = m[1];
  if (h.length === 4) return h[3] === '0';
  if (h.length === 8) return h.slice(6) === '00';
  return false;
}

/**
 * Color pool of a theme: the indices of the non-transparent `editorBracketHighlight.foregroundN` colors.
 * `colors` maps color ids to values (theme colors overridden by `workbench.colorCustomizations`); a color the
 * theme leaves undefined takes VS Code's default (visible for 1..3, transparent for 4..6).
 */
export function colorPool(colors: Readonly<Record<string, unknown>>): number[] {
  const pool = FULL_POOL.filter((i) => {
    const v = colors[THEME_COLOR_IDS[i]];
    if (typeof v !== 'string') return DEFAULT_POOL.includes(i);
    return !isTransparent(v);
  });
  return pool.length ? pool : [...DEFAULT_POOL];
}

/** Parse JSON with comments and trailing commas (theme files are JSONC). */
export function parseJsonc(text: string): unknown {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 1;
      out += ' ';
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

export interface LineSpan { start: number; end: number }

/**
 * Line spans to request for the visible ranges: every range widened by `margin` lines (clamped to the document)
 * and overlapping/adjacent spans merged, so scrolling by a few lines needs no new data and folded regions give
 * one request per visible block. `end` is the last line, inclusive.
 */
export function batchVisibleLines(visible: readonly LineSpan[], lineCount: number, margin: number): LineSpan[] {
  if (lineCount <= 0) return [];
  const spans = visible
    .map((v) => ({ start: Math.max(0, v.start - margin), end: Math.min(lineCount - 1, v.end + margin) }))
    .filter((v) => v.start <= v.end)
    .sort((a, b) => a.start - b.start);
  const out: LineSpan[] = [];
  for (const s of spans) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end + 1) last.end = Math.max(last.end, s.end);
    else out.push({ ...s });
  }
  return out;
}

/** Whether `inner` is covered by one of the `outer` spans (a scroll that stays inside the loaded margin). */
export function covered(inner: readonly LineSpan[], outer: readonly LineSpan[]): boolean {
  return inner.every((i) => outer.some((o) => o.start <= i.start && i.end <= o.end));
}
