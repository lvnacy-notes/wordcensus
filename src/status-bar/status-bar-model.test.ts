/** @file Tests the status bar item's text and tooltip. */
import {
	describe,
	expect,
	it
} from 'vitest';
import { buildStatusContent } from './status-bar-model';
import { buildNoteCount, buildSettings } from '../test/fakes';
import type { NoteCount } from '../types';

const DISPLAY = buildSettings();

/**
 * Builds a whole-note count of 142 words, with the given fields changed.
 *
 * @param overrides - Fields to change.
 * @returns The count.
 */
function count(overrides: Partial<NoteCount>): NoteCount {
	return buildNoteCount({ words: 142, ...overrides });
}

describe('buildStatusContent', () => {
	it('shows nothing when there is no note', () => {
		expect(buildStatusContent(null, DISPLAY)).toBeNull();
	});

	it('marks a counted region and says how it was found', () => {
		expect(buildStatusContent(count({ mode: 'sentinel', pairs: 2 }), DISPLAY)).toEqual({ text: '142 words (region)', tooltip: 'Between markers (2 regions)' });
	});

	it('leaves the mark off for the whole note', () => {
		expect(buildStatusContent(count({}), DISPLAY)).toEqual({ text: '142 words', tooltip: 'Whole note' });
	});

	it('says so when the region is missing, without the region mark', () => {
		const content = buildStatusContent(count({
			heading: 'Draft',
			headingFound: false,
			mode: 'heading',
			words: null
		}), DISPLAY);

		expect(content?.text).toBe('Region not found');
	});
});