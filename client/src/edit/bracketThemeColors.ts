// SPDX-License-Identifier: GPL-3.0-or-later
import * as vscode from 'vscode';
import { colorPool, DEFAULT_POOL, parseJsonc } from './bracketColorsCore';

/**
 * Name of the active color theme, as `workbench.colorTheme` (or the preferred theme when the color scheme follows the OS).
 */
function activeThemeName(): string | undefined {
  const wb = vscode.workspace.getConfiguration('workbench');
  const win = vscode.workspace.getConfiguration('window');
  const kind = vscode.window.activeColorTheme.kind;
  const hc = kind === vscode.ColorThemeKind.HighContrast || kind === vscode.ColorThemeKind.HighContrastLight;
  if (hc && win.get<boolean>('autoDetectHighContrast', true)) {
    const name = wb.get<string>(kind === vscode.ColorThemeKind.HighContrast ? 'preferredHighContrastColorTheme' : 'preferredHighContrastLightColorTheme');
    if (name) return name;
  }
  if (!hc && win.get<boolean>('autoDetectColorScheme', false)) {
    return wb.get<string>(kind === vscode.ColorThemeKind.Dark ? 'preferredDarkColorTheme' : 'preferredLightColorTheme');
  }
  return wb.get<string>('colorTheme');
}

interface ThemeContribution { id?: string; label?: string; path?: string }

function findTheme(name: string): vscode.Uri | undefined {
  for (const ext of vscode.extensions.all) {
    const themes = (ext.packageJSON?.contributes?.themes ?? []) as ThemeContribution[];
    for (const t of themes) {
      if (t.path && (t.id === name || t.label === name)) return vscode.Uri.joinPath(ext.extensionUri, t.path);
    }
  }
  return undefined;
}

/** The `colors` of a theme file, following `include` (the including file wins). */
async function themeColors(uri: vscode.Uri, depth = 0): Promise<Record<string, unknown>> {
  if (depth > 10) return {};
  const json = parseJsonc(new TextDecoder().decode(await vscode.workspace.fs.readFile(uri))) as {
    include?: string; colors?: Record<string, unknown>;
  };
  const base = typeof json.include === 'string' ? await themeColors(vscode.Uri.joinPath(uri, '..', json.include), depth + 1) : {};
  return { ...base, ...(json.colors ?? {}) };
}

/** `workbench.colorCustomizations` for the theme: global entries, then `[Theme Name]` scoped ones. */
function customizations(name: string | undefined): Record<string, unknown> {
  const all = vscode.workspace.getConfiguration('workbench').get<Record<string, unknown>>('colorCustomizations') ?? {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(all)) if (!k.startsWith('[')) out[k] = v;
  if (name) {
    for (const [k, v] of Object.entries(all)) {
      if (k.startsWith('[') && k.includes(`[${name}]`) && v && typeof v === 'object') Object.assign(out, v);
    }
  }
  return out;
}

/**
 * Indices of the bracket colors (`editorBracketHighlight.foreground1..6`) that the active theme makes visible. The
 * extension API exposes no theme color values, so the theme file is read; if it cannot be found, the three colors every
 * built-in theme defines are used.
 */
export async function activeColorPool(): Promise<number[]> {
  const name = activeThemeName();
  let colors: Record<string, unknown> = {};
  let found = false;
  try {
    const uri = name ? findTheme(name) : undefined;
    if (uri) {
      colors = await themeColors(uri);
      found = true;
    }
  } catch {
    found = false;
  }
  const custom = customizations(name);
  if (!found) {
    // unknown theme: only trust what the user customized on top of the default three
    const pool = colorPool(custom);
    return pool.length ? pool : [...DEFAULT_POOL];
  }
  return colorPool({ ...colors, ...custom });
}
