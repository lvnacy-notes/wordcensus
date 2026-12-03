/**
 * @file Remembers the latest figures read for the session's note, so that they
 * are still known when the note can no longer be read. Imports nothing from
 * Obsidian.
 */

import { isWithin } from '../paths';
import type { LastCounts, RegionSnapshot } from '../types';

/**
 * Creates an empty record of one note's latest figures.
 *
 * @returns The record, with `move`, `recall` and `remember`.
 */
export function createLastCounts(): LastCounts {
	let remembered: { path: string; snapshot: RegionSnapshot } | null = null;

	return {
		/** Follows the remembered note from `oldPath`, a note or a folder, to `newPath`. */
		move(oldPath, newPath): void {
			if (remembered !== null && isWithin(remembered.path, oldPath)) {
				remembered = { ...remembered, path: newPath + remembered.path.slice(oldPath.length) };
			}
		},
		/** Gives the figures when they belong to `path`. */
		recall: (path) => remembered !== null && remembered.path === path ? remembered.snapshot : null,
		/** Replaces what is remembered. */
		remember(path, snapshot): void {
			remembered = { path, snapshot };
		}
	};
}
