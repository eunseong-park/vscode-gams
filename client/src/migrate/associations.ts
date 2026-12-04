// SPDX-License-Identifier: GPL-3.0-or-later
// Extension feature (no GAMS Studio counterpart): older setups mapped GAMS file types with `files.associations`
// (typically `"*.lst": "gams"`). Such a user mapping beats the extension's own languages, so a listing opens as a
// GAMS model and loses the listing view, its outline and its links. Only mappings to another GAMS language are
// reported; a mapping to an unrelated language is taken as deliberate.

/** Our language id per file extension (lower case, with the dot), from `contributes.languages[].extensions`. */
export function languageByExtension(languages: ReadonlyArray<{ id: string; extensions?: string[] }>): Map<string, string> {
  const m = new Map<string, string>();
  for (const l of languages) for (const e of l.extensions ?? []) m.set(e.toLowerCase(), l.id);
  return m;
}

export interface Conflict {
  /** The `files.associations` key, as written by the user. */
  pattern: string;
  /** The language the user's mapping assigns. */
  mapped: string;
  /** The language the extension assigns to that file type. */
  own: string;
}

/**
 * Associations of the plain form `*.ext` that send one of our file types to a different GAMS language
 * (`gams`, `gams-inc`, ...). Patterns with folders or other globs are left alone.
 */
export function conflictingAssociations(assoc: Record<string, unknown> | undefined, own: Map<string, string>): Conflict[] {
  const out: Conflict[] = [];
  for (const [pattern, mapped] of Object.entries(assoc ?? {})) {
    if (typeof mapped !== 'string') continue;
    const m = /^\*(\.[^*?/\\[\]{}]+)$/.exec(pattern.trim());
    if (!m) continue;
    const ownId = own.get(m[1].toLowerCase());
    if (!ownId || ownId === mapped) continue;
    if (!/^gams(-|$)/i.test(mapped)) continue;
    out.push({ pattern, mapped, own: ownId });
  }
  return out;
}

/** `assoc` without the given keys. */
export function withoutPatterns(assoc: Record<string, unknown>, patterns: readonly string[]): Record<string, unknown> {
  const drop = new Set(patterns);
  return Object.fromEntries(Object.entries(assoc).filter(([k]) => !drop.has(k)));
}

/** Notification text for the conflicts of one settings scope. */
export function describeConflicts(conflicts: readonly Conflict[], scope: 'user' | 'workspace'): string {
  const list = conflicts.map((c) => `"${c.pattern}": "${c.mapped}"`).join(', ');
  const lst = conflicts.some((c) => c.own === 'gams-lst');
  const effect = lst
    ? 'Listings then open as GAMS models, without the GAMS Listing view, their sections and links.'
    : 'These files then miss the features of their own GAMS file type.';
  return `GAMS: your ${scope} setting files.associations maps ${list}. ${effect} Remove ${conflicts.length === 1 ? 'this mapping' : 'these mappings'}?`;
}
