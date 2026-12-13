/** @file Tests the headline and detail line built for a note's count. */
import {
	describe,
	expect,
	it
} from 'vitest';
import { buildSummary } from './summary';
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
});