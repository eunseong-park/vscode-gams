// SPDX-License-Identifier: GPL-3.0-or-later
// Search highlight state shared by the grids and the search bar.
import { makeMatcher, SearchOptions } from '../search';

let matcher: ((s: string) => boolean) | undefined;
let active: { r: number; c: number } | undefined;
/** Studio 1.26: matches are highlighted only once a search was started (Enter / F3), not while typing */
let started = false;

export function setSearchOptions(o: SearchOptions): void {
  matcher = makeMatcher(o);
  active = undefined;
  started = false;
}
/** A search was started: highlight the matches of the current options. */
export function startHighlight(): void {
  started = true;
}
export const hasMatcher = (): boolean => matcher !== undefined;
export const isMatchText = (text: string): boolean => started && !!matcher && text !== '' && matcher(text);
export const testMatch = (text: string): boolean => !!matcher && matcher(text);
export const activeMatch = (): { r: number; c: number } | undefined => active;
export function setActiveMatch(c: { r: number; c: number } | undefined): void {
  active = c;
}
