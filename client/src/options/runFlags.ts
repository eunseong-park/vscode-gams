// SPDX-License-Identifier: GPL-3.0-or-later
/** Studio "Run with" flags (option/gamsparameterwidget.cpp, MainWindow runOptions bits 1/2/4). Pure. */
import { normalize, tokenize } from './commandLine';

export interface RunFlags { gdx: boolean; ref: boolean; profile: boolean }

export function flagsFromBits(bits: number): RunFlags {
  return { gdx: !!(bits & 1), ref: !!(bits & 2), profile: !!(bits & 4) };
}
export function flagsToBits(f: RunFlags): number {
  return (f.gdx ? 1 : 0) + (f.ref ? 2 : 0) + (f.profile ? 4 : 0);
}

/**
 * Parameters Studio prepends for the checked flags unless the user already set the key.
 * `params` are normalized `key=value` strings. Compile has no profiling flag.
 */
export function withRunFlags(params: string[], flags: RunFlags, compile: boolean): string[] {
  const keys = new Set(params.map((p) => p.split('=')[0].trim().toLowerCase()));
  const pre: string[] = [];
  if (flags.gdx && !keys.has('gdx')) pre.push('GDX=default');
  if (flags.ref && !keys.has('rf')) pre.push('RF=default');
  if (!compile && flags.profile && !keys.has('profile')) pre.push('Profile=300');
  return [...pre, ...params];
}

/** What "Run with ..." / "Compile with ..." runs: the parameters, and whether the profiler runs them. */
export interface RunWithResult {
  params: string[];
  profile: boolean;
  /** false: the run writes no reference file (RF flag off; with it on, RF=default is among the params) */
  reference: boolean;
}

/**
 * The parameters of a Run with / Compile with from the typed text and the flags: GDX / RF flags become
 * parameters (withRunFlags), profiling runs the profiler instead (it adds Profile=300 itself). Compile never profiles.
 */
export function runWithFromText(text: string, flags: RunFlags, compile: boolean): RunWithResult {
  const params = normalize(tokenize(text.trim()));
  return { params: withRunFlags(params, { ...flags, profile: false }, compile), profile: !compile && flags.profile, reference: flags.ref };
}
