// SPDX-License-Identifier: GPL-3.0-or-later
// "Did a run write this file?" without comparing file times with the clock: the system clock can jump (seen on WSL2,
// tens of seconds back and forth), which made a fresh .ref/.gdx look older than the start of the run.
import * as fs from 'fs';

/** Modification stamp of a file (mtime and size), undefined when it does not exist. */
export type FileStamp = string | undefined;

export function fileStamp(file: string): FileStamp {
  try {
    const s = fs.statSync(file);
    return `${s.mtimeMs}:${s.size}`;
  } catch {
    return undefined;
  }
}

/** Stamps of several files before a run. */
export function fileStamps(files: readonly string[]): Map<string, FileStamp> {
  return new Map(files.map((f) => [f, fileStamp(f)]));
}

/** The file exists and was created or modified since `before` was taken. */
export function writtenSince(file: string, before: FileStamp): boolean {
  const now = fileStamp(file);
  return now !== undefined && now !== before;
}
