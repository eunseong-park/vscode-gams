// SPDX-License-Identifier: GPL-3.0-or-later
import * as vscode from 'vscode';

/**
 * Studio's checkable run actions action1_Create_GDX / action3_Profiling (mainwindow.ui, MainWindow::initToolBar)
 * as the settings gams.run.createGdx and gams.run.profiling; the run menu shows them with `toggled`.
 */
export type RunToggle = 'createGdx' | 'profiling';

export function readRunToggles(): Record<RunToggle, boolean> {
  const c = vscode.workspace.getConfiguration('gams.run');
  return { createGdx: c.get<boolean>('createGdx', true), profiling: c.get<boolean>('profiling', false) };
}

export async function writeRunToggle(key: RunToggle, value: boolean): Promise<void> {
  const c = vscode.workspace.getConfiguration('gams.run');
  if (c.get<boolean>(key) === value) return;
  const target = vscode.workspace.workspaceFolders?.length ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
  try {
    await c.update(key, value, target);
  } catch {
    await c.update(key, value, vscode.ConfigurationTarget.Global);
  }
}

export function registerRunToggles(): vscode.Disposable[] {
  return [
    vscode.commands.registerCommand('gams.toggleCreateGdx', () => writeRunToggle('createGdx', !readRunToggles().createGdx)),
    vscode.commands.registerCommand('gams.toggleProfiling', () => writeRunToggle('profiling', !readRunToggles().profiling)),
  ];
}
