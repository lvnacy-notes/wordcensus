/** @file Tests the headline and detail line built for a note's count. */
import {
	describe,
	expect,
	it
} from 'vitest';
import {
	buildSummary,
	estimateCountPages,
	formatAmount,
	formatCharacters
} from './summary';
import { buildNoteCount, buildSettings } from '../test/fakes';
import type { NoteCount } from '../types';

const DISPLAY = buildSettings();

/**
 * Builds a whole-note count of 120 words, with the given fields changed.
 *
 * @param overrides - Fields to change.
 * @returns The count.
 */
function buildCount(overrides: Partial<NoteCount> = {}): NoteCount {
	return buildNoteCount({ words: 120, ...overrides });
}

describe('buildSummary', () => {
	it('says so when no note is open', () => {
		expect(buildSummary(null, DISPLAY)).toEqual({ detail: '', headline: 'No note open' });
	});

	it('names the whole note, singular for one word', () => {
		const summary = buildSummary(buildCount({ words: 1 }), DISPLAY);

		expect(summary).toEqual({ detail: 'Whole note', headline: '1 word' });
	});

	it('counts the marker regions', () => {
		const summary = buildSummary(buildCount({
			mode: 'sentinel',
			pairs: 2,
			words: 40
		}), DISPLAY);

		expect(summary).toEqual({ detail: 'Between markers (2 regions)', headline: '40 words' });
	});

	it('names a single marker region in the singular', () => {
		const summary = buildSummary(buildCount({
			mode: 'sentinel',
			pairs: 1,
			words: 5
		}), DISPLAY);

		expect(summary).toEqual({ detail: 'Between markers (1 region)', headline: '5 words' });
	});

	it('names the heading', () => {
		const summary = buildSummary(buildCount({
			heading: 'Draft',
			mode: 'heading',
			words: 9
		}), DISPLAY);

		expect(summary).toEqual({ detail: 'Under “Draft”', headline: '9 words' });
	});

	it('says a missing region was not found, and which heading was looked for', () => {
		const summary = buildSummary(buildCount({
			heading: 'Draft',
			headingFound: false,
			mode: 'heading',
			words: null
		}), DISPLAY);

		expect(summary).toEqual({ detail: 'No heading “Draft” in this note', headline: 'Region not found' });
	});

	describe('headline figures', () => {
		const figures = {
			characters: 812,
			charactersFormatted: 1100,
			charactersFormattedNoSpaces: 900,
			charactersNoSpaces: 700,
			words: 142
		};

		it.each([
			[
				false,
				false,
				'142 words · 700 characters'
			],
			[
				true,
				false,
				'142 words · 812 characters with spaces'
			],
			[
				false,
				true,
				'142 words · 900 characters with formatting'
			],
			[
				true,
				true,
				'142 words · 1100 characters with spaces and formatting'
			]
		])('labels the characters with spaces %s and formatting %s', (spaces, formatting, expected) => {
			const display = buildSettings({
				includeFormattingInCharacterCount: formatting,
				includeSpacesInCharacterCount: spaces,
				showCharacters: true
			});

			const summary = buildSummary(buildCount(figures), display);

			expect(summary.headline).toBe(expected);
		});

		it('orders words, characters, then pages, with pages measured in words and rounded up', () => {
			const display = buildSettings({
				showCharacters: true,
				showPages: true,
				wordsPerPage: 100
			});

			const summary = buildSummary(buildCount(figures), display);

			expect(summary.headline).toBe('142 words · 700 characters · 2 pages');
		});

		it.each([
			[
				false,
				false,
				'142 words · 7 pages'
			],
			[
				true,
				false,
				'142 words · 9 pages'
			],
			[
				false,
				true,
				'142 words · 9 pages'
			],
			[
				true,
				true,
				'142 words · 11 pages'
			]
		])('measures pages in characters with spaces %s and formatting %s, without showing them', (spaces, formatting, expected) => {
			const display = buildSettings({
				charactersPerPage: 100,
				includeFormattingInCharacterCount: formatting,
				includeSpacesInCharacterCount: spaces,
				pageUnit: 'characters',
				showPages: true
			});

			const summary = buildSummary(buildCount(figures), display);

			expect(summary.headline).toBe(expected);
		});
	});
});

describe('estimateCountPages', () => {
	it('gives no pages for a missing region', () => {
		const count = buildCount({ words: null });

		expect(estimateCountPages(count, DISPLAY)).toBeNull();
	});

	it('measures a found region in the page unit', () => {
		const display = buildSettings({ wordsPerPage: 50 });

		expect(estimateCountPages(buildCount(), display)).toBe(3);
	});
});

describe('formatAmount', () => {
	it('shows a dash, in the plural, for an unavailable total', () => {
		expect(formatAmount(null, 'page')).toBe('— pages');
	});
});

describe('formatAmount and a selection', () => {
	it('writes the selected part against the total, in the plural of the total', () => {
		expect(formatAmount(
			142,
			'word',
			12
		)).toBe('12 of 142 words');
		expect(formatAmount(
			1,
			'word',
			1
		)).toBe('1 of 1 word');
	});
});

describe('formatCharacters and a selection', () => {
	it('writes the selected part against the total, saying what the characters include', () => {
		const display = buildSettings({ includeSpacesInCharacterCount: true });

		expect(formatCharacters(
			812,
			display,
			85
		)).toBe('85 of 812 characters with spaces');
	});
});

describe('buildSummary and a selection', () => {
	const region = buildCount({
		characters: 812,
		charactersFormatted: 900,
		charactersFormattedNoSpaces: 800,
		charactersNoSpaces: 700,
		words: 142
	});
	const selection = {
		characters: 85,
		charactersFormatted: 95,
		charactersFormattedNoSpaces: 80,
		charactersNoSpaces: 70,
		words: 12
	};

	it('shows the selected words against the region\'s', () => {
		const summary = buildSummary(
			region,
			DISPLAY,
			selection
		);

		expect(summary.headline).toBe('12 of 142 words');
	});

	it('shows the selected characters by the spaces and formatting chosen, when characters are on', () => {
		const display = buildSettings({ includeSpacesInCharacterCount: true, showCharacters: true });

		const summary = buildSummary(
			region,
			display,
			selection
		);

		expect(summary.headline).toBe('12 of 142 words · 85 of 812 characters with spaces');
	});

	it('leaves the pages on the region', () => {
		const display = buildSettings({ showPages: true, wordsPerPage: 100 });
		const whole = buildSummary(region, display);

		const summary = buildSummary(
			region,
			display,
			selection
		);

		expect(summary.headline).toBe(whole.headline.replace('142 words', '12 of 142 words'));
	});

	it('shows the region count alone when there is no selection', () => {
		expect(buildSummary(
			region,
			DISPLAY,
			null
		).headline).toBe('142 words');
	});
});
