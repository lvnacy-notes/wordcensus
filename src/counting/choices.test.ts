/** @file Tests counting a note's region every way the include settings allow. */

import {
	describe,
	expect,
	it
} from 'vitest';
import { choiceKey, countChoices } from './choices';
import { buildSettings } from '../test/fakes';
import type { NoteText } from '../types';

/** Six words of prose, then code (5 words), a footnote definition (3) and an embed (2). */
const TEXT = [
	'one two three',
	'',
	'```',
	'code four five six seven',
	'```',
	'',
	'A footnote[^1] here.',
	'',
	'![[embedded eight]]',
	'',
	'[^1]: note nine ten'
].join('\n');

/**
 * Builds a note for a test.
 *
 * @param text - The note's text.
 * @param headingOverride - The note's own heading, or `null`.
 * @returns The note.
 */
function note(text: string, headingOverride: string | null = null): NoteText {
	return {
		blockSettings: {},
		headingOverride,
		path: 'Draft.md',
		text,
		title: 'Draft'
	};
}

describe('choiceKey', () => {
	it('names the choice in the order code blocks, footnotes, embeds, inline code, comments', () => {
		const options = {
			includeCodeBlocks: true,
			includeComments: true,
			includeEmbeds: true,
			includeFootnotes: false,
			includeInlineCode: false
		};

		const key = choiceKey(options);

		expect(key).toBe('10101');
	});
});

describe('countChoices', () => {
	it('counts the region once for each of the 32 choices', () => {
		const text = `${ TEXT }\n\n\`twelve\`\n\n%% thirteen fourteen %%`;

		const result = countChoices(note(text), buildSettings());

		expect(Object.keys(result)).toHaveLength(32);
		expect(result['00000']?.words).toBe(6);
		expect(result['10000']?.words).toBe(11);
		expect(result['01000']?.words).toBe(9);
		expect(result['00100']?.words).toBe(8);
		expect(result['00010']?.words).toBe(7);
		expect(result['00001']?.words).toBe(8);
		expect(result['11111']?.words).toBe(19);
	});

	it('ignores the include settings it is given', () => {
		const withCode = countChoices(note(TEXT), buildSettings({ includeCodeBlocks: true }));
		const without = countChoices(note(TEXT), buildSettings({ includeCodeBlocks: false }));

		expect(withCode).toEqual(without);
	});

	it('counts under the heading in the settings', () => {
		const text = '# One\nalpha beta\n# Two\ngamma';

		const result = countChoices(note(text), buildSettings({ heading: 'Two' }));

		expect(result['01000']?.words).toBe(1);
	});

	it('counts under the note\'s own heading in place of the setting', () => {
		const text = '# One\nalpha beta\n# Two\ngamma';

		const result = countChoices(note(text, 'One'), buildSettings({ heading: 'Two' }));

		expect(result['01000']?.words).toBe(2);
	});

	it('gives null for every choice when the region is missing', () => {
		const result = countChoices(note('# One\nalpha'), buildSettings({ heading: 'Missing' }));

		expect(Object.values(result)).toEqual(Array(32).fill(null));
	});
});