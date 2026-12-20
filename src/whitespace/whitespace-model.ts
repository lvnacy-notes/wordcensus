/**
 * @file Pure rules for whitespace reveal: which glyph a character gets and
 * where glyphs are drawn.
 */
import { findBlockHeading, findBlockSettings } from '../block/block-model';
import { effectiveHeading } from '../counting/note-count';
import { extractRegion } from '../counting/region';
import {
	LINE_BREAK_GLYPH,
	SPACE_GLYPH,
	TAB_GLYPH,
	type SourceRange,
	type WhitespaceMark,
	type WordCensusSettings
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** Matches a block line that can turn whitespace reveal on for a note. */
const REVEAL_LINE = /reveal-whitespace/i;

/** Matches one whitespace character, by the Unicode definition. */
const WHITESPACE = /\p{White_Space}/u;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Says whether a position lies in any of the ranges.
 *
 * @param ranges - The ranges.
 * @param position - The offset to look for.
 * @returns `true` when a range holds the character at `position`.
 */
export function containsPosition(ranges: readonly SourceRange[], position: number): boolean {
	return ranges.some((range) => range.from <= position && position < range.to);
}

/**
 * Finds the whitespace to draw in one stretch of a note.
 *
 * @param slice - The text of the stretch, with LF line endings.
 * @param offset - Where the stretch starts in the note.
 * @param ranges - The ranges of the note in which whitespace is drawn.
 * @returns The characters to draw, in order.
 */
export function findWhitespace(
	slice: string,
	offset: number,
	ranges: readonly SourceRange[]
): WhitespaceMark[] {
	const marks: WhitespaceMark[] = [];
	for (let index = 0; index < slice.length; index++) {
		const glyph = glyphFor(slice.charAt(index));
		if (glyph !== null && containsPosition(ranges, offset + index)) {
			marks.push({ from: offset + index, glyph });
		}
	}
	return marks;
}

/**
 * Gets the glyph drawn for a character.
 *
 * @param character - One character.
 * @returns The glyph, or `null` for a character that is not whitespace.
 */
export function glyphFor(character: string): string | null {
	if (character === '\n') {
		return LINE_BREAK_GLYPH;
	}
	if (character === '\t') {
		return TAB_GLYPH;
	}
	return WHITESPACE.test(character) ? SPACE_GLYPH : null;
}

/**
 * Gets the ranges of a note in which whitespace is drawn, with the values in
 * effect for the note: none when reveal is off, the whole note, or the counted
 * region. A missing region has none.
 *
 * @param text - The note text, with LF line endings.
 * @param saved - The saved settings.
 * @param headingProperty - The note's `word-count-heading` property, or `null`.
 * @returns The ranges.
 */
export function revealRanges(
	text: string,
	saved: WordCensusSettings,
	headingProperty: string | null
): SourceRange[] {
	// Only a note with a `reveal-whitespace` line can turn reveal on while it is off.
	if (!saved.revealWhitespace && !REVEAL_LINE.test(text)) {
		return [];
	}
	const settings = { ...saved, ...findBlockSettings(text) };
	if (!settings.revealWhitespace) {
		return [];
	}
	if (settings.whitespaceRevealScope === 'note') {
		return [{ from: 0, to: text.length }];
	}
	const heading = effectiveHeading(settings, findBlockHeading(text) ?? headingProperty);
	return extractRegion(text, { heading }).ranges;
}

/**
 * Gets the stretches of a note to search for whitespace: the visible ranges,
 * each taking in the line break just past its end, without overlap.
 *
 * @param visible - The visible ranges, in order.
 * @param length - The length of the note.
 * @returns The stretches.
 */
export function visibleStretches(visible: readonly SourceRange[], length: number): SourceRange[] {
	let covered = 0;
	return visible.map((range) => {
		const from = Math.max(range.from, covered);
		covered = Math.max(from, Math.min(range.to + 1, length));
		return { from, to: covered };
	});
}