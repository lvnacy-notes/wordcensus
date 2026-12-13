/** @file Turns a note's count into the headline and detail line shown by the panel, blocks and status bar. */

import type {
	DisplayOptions,
	NoteCount,
	PanelSummary
} from '../types';

/**
 * Builds the headline and detail line for a count.
 *
 * @param count - The note's count, or `null` when no note is open.
 * @param _display - The display settings.
 * @returns The summary text to display.
 */
export function buildSummary(count: NoteCount | null, _display: DisplayOptions): PanelSummary {
	if (count === null) {
		return { detail: '', headline: 'No note open' };
	}
	const { words } = count;
	if (words === null) {
		return { detail: `No heading “${ count.heading }” in this note`, headline: 'Region not found' };
	}
	switch (count.mode) {
		case 'sentinel':
			return { detail: `Between markers (${ count.pairs } ${ count.pairs === 1 ? 'region' : 'regions' })`, headline: formatWords(words) };
		case 'heading':
			return { detail: `Under “${ count.heading }”`, headline: formatWords(words) };
		case 'note':
			return { detail: 'Whole note', headline: formatWords(words) };
	}
}

/**
 * Formats a word total with the correct singular or plural noun.
 *
 * @param words - The number of words.
 * @returns For example `1 word` or `12 words`.
 */
function formatWords(words: number): string {
	return `${ words } ${ words === 1 ? 'word' : 'words' }`;
}