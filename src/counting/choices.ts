/**
 * @file Counts a note's region every way the include settings allow, for the
 * baselines a session keeps. Imports nothing from Obsidian.
 */

import { countNote, countsOf } from './note-count';
import {
	INCLUDE_CHOICES,
	type CountOptions,
	type NoteText,
	type SessionBaselines,
	type WordCensusSettings
} from '../types';

/**
 * Names a choice of what to include, to key a session's baselines.
 *
 * @param options - The counting options.
 * @returns Three digits, for code blocks, footnotes and embeds, each `1` when included, for example `010`.
 */
export function choiceKey(options: CountOptions): string {
	return [
		options.includeCodeBlocks,
		options.includeFootnotes,
		options.includeEmbeds
	].map((included) => included ? '1' : '0').join('');
}

/**
 * Counts a note's region once for each choice of what to include. Only the
 * include settings vary: the region is the same for every choice, so it is
 * missing for all of them or none.
 *
 * @param note - The note's text and heading override.
 * @param settings - The current settings, supplying the heading.
 * @returns The figures for each choice, keyed by `choiceKey`; each is null when the region is missing.
 */
export function countChoices(note: NoteText, settings: WordCensusSettings): SessionBaselines {
	const baselines: SessionBaselines = {};
	for (const choice of INCLUDE_CHOICES) {
		baselines[choiceKey(choice)] = countsOf(countNote(
			note.text,
			{ ...settings, ...choice },
			note.headingOverride
		));
	}
	return baselines;
}