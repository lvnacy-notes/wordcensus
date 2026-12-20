/** @file Turns a note's count into the headline and detail line shown by the panel, blocks and status bar. */
import { estimatePages } from './pages';
import type {
	CharacterCounts,
	DisplayOptions,
	NoteCount,
	PanelSummary,
	TextCounts
} from '../types';

/**
 * Builds the headline and detail line for a count. The headline holds the
 * words, then the characters and pages when they are switched on.
 *
 * @param count - The note's count, or `null` when no note is open.
 * @param display - The display settings.
 * @param selection - The figures of the selection in the region, or `null` for none.
 * @returns The summary text to display.
 */
export function buildSummary(
	count: NoteCount | null,
	display: DisplayOptions,
	selection: TextCounts | null = null
): PanelSummary {
	if (count === null) {
		return { detail: '', headline: 'No note open' };
	}
	if (count.words === null) {
		return { detail: `No heading “${ count.heading }” in this note`, headline: 'Region not found' };
	}
	const headline = formatHeadline(
		count,
		display,
		selection
	);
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
 * @param figures - The four character figures, each possibly `null`.
 * @param display - The display settings.
 * @returns The chosen figure.
 */
export function chooseCharacters<Value extends number | null>(figures: Record<keyof CharacterCounts, Value>,display: DisplayOptions): Value {
	if (display.includeFormattingInCharacterCount) {
		return display.includeSpacesInCharacterCount
			? figures.charactersFormatted
			: figures.charactersFormattedNoSpaces;
	}
	return display.includeSpacesInCharacterCount ? figures.characters : figures.charactersNoSpaces;
}

/**
 * Gets the pages a count fills, measured in the page unit.
 *
 * @param count - The note's count.
 * @param display - The display settings.
 * @returns The number of pages, or `null` when the region is missing.
 */
export function estimateCountPages(count: NoteCount, display: DisplayOptions): number | null {
	const measured = display.pageUnit === 'words' ? count.words : chooseCharacters(count, display);
	if (measured === null) {
		return null;
	}
	return estimatePages(measured, display.pageUnit === 'words' ? display.wordsPerPage : display.charactersPerPage);
}

/**
 * Formats a total with the correct singular or plural noun.
 *
 * @param amount - The total, or `null` when it is unavailable.
 * @param noun - The singular noun.
 * @param selected - The part of the total that is selected, or `null` for none.
 * @returns For example `1 page`, `12 pages` or `3 of 12 pages`, with an em dash for an unavailable total.
 */
export function formatAmount(
	amount: number | null,
	noun: string,
	selected: number | null = null
): string {
	const total = `${ amount ?? '—' } ${ noun }${ amount === 1 ? '' : 's' }`;
	return selected === null ? total : `${ selected } of ${ total }`;
}

/**
 * Formats a character total, saying what was counted beyond the plain text.
 *
 * @param characters - The number of characters, or `null` when it is unavailable.
 * @param display - The display settings.
 * @param selected - The part of the total that is selected, or `null` for none.
 * @returns For example `812 characters with spaces` or `85 of 812 characters`.
 */
export function formatCharacters(
	characters: number | null,
	display: DisplayOptions,
	selected: number | null = null
): string {
	const spaces = display.includeSpacesInCharacterCount ? 'spaces' : '';
	const formatting = display.includeFormattingInCharacterCount ? 'formatting' : '';
	const extras = [spaces, formatting].filter(Boolean).join(' and ');
	const label = formatAmount(
		characters,
		'character',
		selected
	);
	return extras === '' ? label : `${ label } with ${ extras }`;
}

/**
 * Joins the figures that are switched on, in the order words, characters, pages.
 *
 * @param count - The note's count, with its region found.
 * @param display - The display settings.
 * @param selection - The figures of the selection in the region, or `null` for none.
 * @returns For example `142 words · 812 characters · 1 page`, or `12 of 142 words · 85 of 812 characters · 1 page`.
 */
function formatHeadline(
	count: NoteCount,
	display: DisplayOptions,
	selection: TextCounts | null
): string {
	const { words } = count;
	const characters = chooseCharacters(count, display);
	const pages = estimateCountPages(count, display);
	const figures: string[] = [];
	if (words !== null) {
		figures.push(formatAmount(
			words,
			'word',
			selection?.words ?? null
		));
	}
	if (display.showCharacters && characters !== null) {
		figures.push(formatCharacters(
			characters,
			display,
			selection === null ? null : chooseCharacters(selection, display)
		));
	}
	if (display.showPages && pages !== null) {
		figures.push(formatAmount(pages, 'page'));
	}
	return figures.join(' · ');
}