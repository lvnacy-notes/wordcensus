/** @file Turns a note's count into the headline and detail line shown by the panel, blocks and status bar. */
import { estimatePages } from './pages';
import type {
	DisplayOptions,
	NoteCount,
	PanelSummary
} from '../types';

/**
 * Builds the headline and detail line for a count. The headline holds the
 * words, then the characters and pages when they are switched on.
 *
 * @param count - The note's count, or `null` when no note is open.
 * @param display - The display settings.
 * @returns The summary text to display.
 */
export function buildSummary(count: NoteCount | null, display: DisplayOptions): PanelSummary {
	if (count === null) {
		return { detail: '', headline: 'No note open' };
	}
	if (count.words === null) {
		return { detail: `No heading “${ count.heading }” in this note`, headline: 'Region not found' };
	}
	const headline = formatHeadline(count, display);
	switch (count.mode) {
		case 'sentinel':
			return { detail: `Between markers (${ formatAmount(count.pairs, 'region') })`, headline };
		case 'heading':
			return { detail: `Under “${ count.heading }”`, headline };
		case 'note':
			return { detail: 'Whole note', headline };
	}
}

/**
 * Gets the character figure chosen by the spaces and formatting settings.
 *
 * @param count - The note's count.
 * @param display - The display settings.
 * @returns The figure, or `null` when the region is missing.
 */
function chooseCharacters(count: NoteCount, display: DisplayOptions): number | null {
	if (display.includeFormattingInCharacterCount) {
		return display.includeSpacesInCharacterCount
			? count.charactersFormatted
			: count.charactersFormattedNoSpaces;
	}
	return display.includeSpacesInCharacterCount ? count.characters : count.charactersNoSpaces;
}

/**
 * Formats a total with the correct singular or plural noun.
 *
 * @param amount - The total.
 * @param noun - The singular noun.
 * @returns For example `1 page` or `12 pages`.
 */
function formatAmount(amount: number, noun: string): string {
	return `${ amount } ${ noun }${ amount === 1 ? '' : 's' }`;
}

/**
 * Formats a character total, saying what was counted beyond the plain text.
 *
 * @param characters - The number of characters.
 * @param display - The display settings.
 * @returns For example `812 characters with spaces`.
 */
function formatCharacters(characters: number, display: DisplayOptions): string {
	const spaces = display.includeSpacesInCharacterCount ? 'spaces' : '';
	const formatting = display.includeFormattingInCharacterCount ? 'formatting' : '';
	const extras = [spaces, formatting].filter(Boolean).join(' and ');
	const label = formatAmount(characters, 'character');
	return extras === '' ? label : `${ label } with ${ extras }`;
}

/**
 * Joins the figures that are switched on, in the order words, characters, pages.
 *
 * @param count - The note's count, with its region found.
 * @param display - The display settings.
 * @returns For example `142 words · 812 characters · 1 page`.
 */
function formatHeadline(count: NoteCount, display: DisplayOptions): string {
	const { words } = count;
	const characters = chooseCharacters(count, display);
	const figures: string[] = [];
	if (words !== null) {
		figures.push(formatAmount(words, 'word'));
	}
	if (display.showCharacters && characters !== null) {
		figures.push(formatCharacters(characters, display));
	}
	const measured = display.pageUnit === 'words' ? words : characters;
	if (display.showPages && measured !== null) {
		const perPage = display.pageUnit === 'words' ? display.wordsPerPage : display.charactersPerPage;
		figures.push(formatAmount(estimatePages(measured, perPage), 'page'));
	}
	return figures.join(' · ');
}