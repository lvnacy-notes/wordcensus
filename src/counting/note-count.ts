/**
 * @file Counts the words and characters of one note's region: the text between
 * sentinel markers, else under the configured heading, else the whole note.
 */

import { countText } from './count';
import {
	countSentinelMarkers,
	extractHeadingRegion,
	extractRegion
} from './region';
import type {
	CountOptions,
	NoteCount,
	NoteFigures,
	NoteInfo,
	NoteText,
	RegionSnapshot,
	TextCounts,
	WordCensusSettings
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The figures of a region that is missing. */
const NO_FIGURES: Readonly<NoteFigures> = Object.freeze({
	characters: null,
	charactersFormatted: null,
	charactersFormattedNoSpaces: null,
	charactersNoSpaces: null,
	words: null
});

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Counts the region under `heading`, regardless of any markers or configured
 * heading in the note. A heading that is not found gives no figures, with
 * `headingFound: false`.
 *
 * @param text - The note text.
 * @param settings - The plugin settings supplying the counting options.
 * @param heading - The heading to count under.
 * @returns The count, in `heading` mode.
 */
export function countHeading(
	text: string,
	settings: WordCensusSettings,
	heading: string
): NoteCount {
	const region = extractHeadingRegion(text, heading);
	return {
		...figures(region?.text ?? null, settings),
		heading: region?.heading ?? heading.trim(),
		headingFound: region !== null,
		markers: { ends: 0, starts: 0 },
		mode: 'heading',
		pairs: 0
	};
}

/**
 * Counts `text` using the counting options in `settings`. A non-blank
 * `headingOverride` replaces the configured heading for this note; it has no
 * effect when the note has sentinel markers. The region is missing, with no
 * figures, when the note has no markers and the heading in effect is not in it.
 *
 * @param text - The note text.
 * @param settings - The plugin settings supplying the heading and counting options.
 * @param headingOverride - A per-note heading, or `null` to use the configured one.
 * @returns The count, in `sentinel`, `heading`, or `note` mode.
 */
export function countNote(
	text: string,
	settings: WordCensusSettings,
	headingOverride: string | null = null
): NoteCount {
	const region = extractRegion(text, { heading: effectiveHeading(settings, headingOverride) });
	const missing = region.mode === 'heading' && !region.found;
	return {
		...figures(missing ? null : region.text, settings),
		heading: region.mode === 'heading' ? region.heading : null,
		headingFound: !missing,
		markers: region.mode === 'sentinel' ? countSentinelMarkers(text) : { ends: 0, starts: 0 },
		mode: region.mode,
		pairs: region.mode === 'sentinel' ? region.pairs : 0
	};
}

/**
 * Gets the figures of a count as a complete set.
 *
 * @param count - The note's count.
 * @returns The figures, or `null` when the region is missing.
 */
export function countsOf(count: NoteCount): TextCounts | null {
	const {
		characters,
		charactersFormatted,
		charactersFormattedNoSpaces,
		charactersNoSpaces,
		words
	} = count;

	if (characters === null
		|| charactersFormatted === null
		|| charactersFormattedNoSpaces === null
		|| charactersNoSpaces === null
		|| words === null) {
		return null;
	}
	
	return {
		characters,
		charactersFormatted,
		charactersFormattedNoSpaces,
		charactersNoSpaces,
		words
	};
}

/**
 * Counts a note's region, as the order of precedence gives it, with the values
 * in effect for the note.
 *
 * @param note - The note's text, heading override and block settings.
 * @param saved - The saved settings.
 * @returns The note with its count and the values in effect.
 */
export function describeNote(note: NoteText, saved: WordCensusSettings): NoteInfo {
	const settings = { ...saved, ...note.blockSettings };
	return {
		count: countNote(
			note.text,
			settings,
			note.headingOverride
		),
		path: note.path,
		settings,
		title: note.title
	};
}

/**
 * Gets the heading a note is counted under when it has no markers: its own
 * heading if it names one, otherwise the configured heading.
 *
 * @param settings - The plugin settings supplying the configured heading.
 * @param headingOverride - The note's own heading, or `null`.
 * @returns The heading, blank when there is none.
 */
export function effectiveHeading(settings: WordCensusSettings, headingOverride: string | null): string {
	const override = headingOverride?.trim() ?? '';
	return override === '' ? settings.heading.trim() : override;
}

/**
 * Counts a region's text.
 *
 * @param text - The region text, or `null` when the region is missing.
 * @param settings - The plugin settings supplying the counting options.
 * @returns The figures, all `null` for a missing region.
 */
function figures(text: string | null, settings: WordCensusSettings): NoteFigures {
	return text === null ? { ...NO_FIGURES } : countText(text, settings);
}

/**
 * Gets a count's figures as they are stored for a session.
 *
 * @param count - The note's count.
 * @param options - The counting options it was made with.
 * @returns The figures, with the region and the include choice they came from.
 */
export function snapshotOf(count: NoteCount, options: CountOptions): RegionSnapshot {
	return {
		counts: countsOf(count),
		heading: count.mode === 'heading' ? count.heading : null,
		include: {
			includeCodeBlocks: options.includeCodeBlocks,
			includeEmbeds: options.includeEmbeds,
			includeFootnotes: options.includeFootnotes
		},
		markers: count.markers,
		mode: count.mode
	};
}