// SPDX-License-Identifier: GPL-3.0-or-later
/** Reads the `commandLineParameters` of gamsconfig.yaml files that decide where a run writes its files. No vscode imports. */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const yaml = require('js-yaml') as { load(text: string): unknown };

export const GAMS_CONFIG_FILE = 'gamsconfig.yaml';

/** Parameters that locate output files (PExProjectNode::gamsConfigParameters): curdir, workdir, filestem, output, GDX, Reference. */
const RELEVANT = new Set([
  'curdir', 'cdir', 'workdir', 'wdir', 'filestem', 'fs', 'output', 'o', 'gdx', 'reference', 'rf',
]);

/**
 * Whether `version` (e.g. `54.6.0`) satisfies an entry's `minVersion`/`maxVersion` bound. A bound compares only as many
 * components as it has, so `maxVersion: 31` includes 31.1.0 (GAMS user guide example: 31.1.0 matches min/max 31.1.0).
 */
export function versionInRange(version: string, min: unknown, max: unknown): boolean {
  const parts = (v: unknown): number[] | undefined =>
    v === undefined || v === null ? undefined : String(v).split('.').map((x) => Number(x) || 0);
  const ver = parts(version) ?? [];
  const cmp = (bound: number[]): number => {
    for (let i = 0; i < bound.length; i++) {
      const d = (ver[i] ?? 0) - bound[i];
      if (d) return d;
    }
    return 0;
  };
  const lo = parts(min);
  const hi = parts(max);
  return (!lo || cmp(lo) >= 0) && (!hi || cmp(hi) <= 0);
}

/**
 * Extracts the relevant `key=value` entries of one gamsconfig.yaml text, in file order. With `version`, entries whose
 * `minVersion`/`maxVersion` exclude it are skipped.
 */
export function parseConfigParameters(text: string, version?: string): string[] {
  let doc: unknown;
  try { doc = yaml.load(text); } catch { return []; }
  const list = (doc as { commandLineParameters?: unknown } | null)?.commandLineParameters;
  if (!Array.isArray(list)) return [];
  const res: string[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    for (const [key, body] of Object.entries(entry as Record<string, unknown>)) {
      const b = body as { value?: unknown; minVersion?: unknown; maxVersion?: unknown } | null;
      const value = b?.value;
      if (value === undefined || value === null || !RELEVANT.has(key.toLowerCase())) continue;
      if (version && !versionInRange(version, b?.minVersion, b?.maxVersion)) continue;
      res.push(`${key}=${String(value)}`);
    }
  }
  return res;
}

/**
 * GAMS configuration directories in GAMS's search order (later files win), per the "Standard Locations" chapter of
 * the GAMS User's Guide (`gamsinst -listdirs`): the system directory, then system-wide, then user-specific folders.
 */
export function configSearchDirs(
  sysdir: string,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = os.homedir(),
): string[] {
  if (platform === 'win32') {
    const p = path.win32;
    return [
      sysdir,
      p.join(env.ProgramData || 'C:\\ProgramData', 'GAMS'),
      p.join(env.LOCALAPPDATA || p.join(home, 'AppData', 'Local'), 'GAMS'),
      p.join(home, 'Documents', 'GAMS'),
    ];
  }
  if (platform === 'darwin') return [sysdir, path.posix.join(home, 'Library', 'Preferences', 'GAMS')];
  const xdgDirs = (env.XDG_CONFIG_DIRS || '/etc/xdg').split(':').filter((d) => d);
  return [
    sysdir,
    ...xdgDirs.map((d) => path.posix.join(d, 'GAMS')),
    path.posix.join(env.XDG_CONFIG_HOME || path.posix.join(home, '.config'), 'GAMS'),
  ];
}

/**
 * Relevant parameters of the gamsconfig.yaml files in `dirs` (highest priority first), ordered by ascending
 * priority so that command line parameters appended after them override them.
 */
export function readConfigParameters(dirs: readonly string[], version?: string): string[] {
  const res: string[] = [];
  for (const dir of [...dirs].reverse()) {
    try {
      res.push(...parseConfigParameters(fs.readFileSync(path.join(dir, GAMS_CONFIG_FILE), 'utf8'), version));
    } catch { /* no such file */ }
  }
  return res;
}

/** gamsconfig.yaml directories, highest priority first (input order of `readConfigParameters`). */
export function gamsConfigDirs(sysdir: string): string[] {
  return configSearchDirs(sysdir).reverse();
}
