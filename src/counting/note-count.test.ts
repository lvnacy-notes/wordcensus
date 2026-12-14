/** @file Tests counting one note's region, and the precedence that picks it. */
import {
	describe,
	expect,
	it
} from 'vitest';
import {
	countHeading,
	countNote,
	countsOf,
	describeNote,
	snapshotOf
} from './note-count';
import { buildSettings } from '../test/fakes';

const NOTE = [
	'Intro words here.',
	'',
	'# Draft',
	'one two three',
	'',
	'# Other',
	'four five'
].join('\n');

describe('countNote', () => {
	it('counts the whole note when there is no marker and no heading', () => {
		const result = countNote(NOTE, buildSettings());

		expect(result.mode).toBe('note');
		expect(result.words).toBe(10);
	});

	it('counts between markers and reports the number of pairs', () => {
		const text = 'skip <!-- word count start -->a b c<!-- word count end --> skip';

		const result = countNote(text, buildSettings({ heading: 'Draft' }));

		expect(result).toEqual({
			characters: 5,
			charactersFormatted: 5,
			charactersFormattedNoSpaces: 3,
			charactersNoSpaces: 3,
			heading: null,
			headingFound: true,
			markers: { ends: 1, starts: 1 },
			mode: 'sentinel',
			pairs: 1,
			words: 3
		});
	});

	it('counts under the configured heading', () => {
		const result = countNote(NOTE, buildSettings({ heading: 'draft' }));

		expect(result).toEqual({
			characters: 13,
			charactersFormatted: 13,
			charactersFormattedNoSpaces: 11,
			charactersNoSpaces: 11,
			heading: 'Draft',
			headingFound: true,
			markers: { ends: 0, starts: 0 },
			mode: 'heading',
			pairs: 0,
			words: 3
		});
	});

	it('reports a missing heading instead of counting the whole note', () => {
		const result = countNote(NOTE, buildSettings({ heading: 'Missing' }));

		expect(result.headingFound).toBe(false);
		expect(countsOf(result)).toBeNull();
		expect(result.words).toBeNull();
	});

	it('gives no figures when the note\'s own heading is missing, though the configured one is there', () => {
		const result = countNote(
			NOTE,
			buildSettings({ heading: 'Draft' }),
			'Elsewhere'
		);

		expect(result.heading).toBe('Elsewhere');
		expect(countsOf(result)).toBeNull();
	});

	it('counts between markers even when the heading is not in the note', () => {
		const text = '<!-- word count start -->a b<!-- word count end -->';

		const result = countNote(text, buildSettings({ heading: 'Missing' }));

		expect(result.headingFound).toBe(true);
		expect(result.words).toBe(2);
	});

	it('is not missing a region in an empty note with no heading configured', () => {
		const result = countNote('', buildSettings());

		expect(countsOf(result)).toEqual({
			characters: 0,
			charactersFormatted: 0,
			charactersFormattedNoSpaces: 0,
			charactersNoSpaces: 0,
			words: 0
		});
	});

	it('counts an empty section under a heading as zero, not missing', () => {
		const result = countNote('# Draft', buildSettings({ heading: 'Draft' }));

		expect(result.words).toBe(0);
	});

	it.each([
		[
			'an open region',
			'<!-- word count start -->a',
			{ ends: 0, starts: 1 }
		],
		[
			'a stray end marker',
			'a<!-- word count end -->',
			{ ends: 0, starts: 0 }
		],
		[
			'a nested start marker',
			'<!-- word count start --><!-- word count start -->a<!-- word count end -->',
			{ ends: 1, starts: 1 }
		],
		[
			'a closed and an open region',
			'<!-- word count start -->a<!-- word count end --><!-- word count start -->b',
			{ ends: 1, starts: 2 }
		]
	])('reports the markers in effect for %s', (_name, text, markers) => {
		expect(countNote(text, buildSettings()).markers).toEqual(markers);
	});

	it('lets a note override the configured heading', () => {
		const result = countNote(
			NOTE,
			buildSettings({ heading: 'Draft' }),
			' Other '
		);

		expect(result.heading).toBe('Other');
		expect(result.words).toBe(2);
	});

	it('ignores a blank override', () => {
		const result = countNote(
			NOTE,
			buildSettings({ heading: 'Draft' }),
			'   '
		);

		expect(result.heading).toBe('Draft');
	});

	it('applies the counting options', () => {
		const text = 'one two\n\n```\ncode words here\n```';

		const result = countNote(text, buildSettings({ includeCodeBlocks: true }));

		expect(result.words).toBe(5);
	});
});

describe('countHeading', () => {
	it('counts under the heading even when the note has markers', () => {
		const text = `<!-- word count start -->a b<!-- word count end -->\n${ NOTE }`;

		const result = countHeading(
			text,
			buildSettings(),
			'draft'
		);

		expect(result).toEqual({
			characters: 13,
			charactersFormatted: 13,
			charactersFormattedNoSpaces: 11,
			charactersNoSpaces: 11,
			heading: 'Draft',
			headingFound: true,
			markers: { ends: 0, starts: 0 },
			mode: 'heading',
			pairs: 0,
			words: 3
		});
	});

	it('reports a missing heading by the name it was given', () => {
		const result = countHeading(
			NOTE,
			buildSettings(),
			' Missing '
		);

		expect(result.heading).toBe('Missing');
		expect(result.headingFound).toBe(false);
		expect(countsOf(result)).toBeNull();
		expect(result.words).toBeNull();
	});
});
describe('describeNote and the order of precedence', () => {
	it('counts under the note\'s heading override', () => {
		const note = {
			blockSettings: {},
			headingOverride: 'Draft',
			path: 'a.md',
			text: 'one two\n\n## Draft\nthree',
			title: 'a'
		};

		const result = describeNote(note, buildSettings());

		expect(result.count).toMatchObject({ heading: 'Draft', words: 1 });
	});
});

describe('describeNote and block settings', () => {
	it('counts and reports the values in effect: the note\'s block settings over the saved ones', () => {
		const note = {
			blockSettings: { includeCodeBlocks: true },
			headingOverride: null,
			path: 'a.md',
			text: 'one\n```\ntwo\n```',
			title: 'a'
		};

		const result = describeNote(note, buildSettings({ showPages: true }));

		expect(result.count.words).toBe(2);
		expect(result.settings).toMatchObject({ includeCodeBlocks: true, showPages: true });
	});
});

describe('snapshotOf', () => {
	it('keeps the include choice the figures were made with, and nothing else from the settings', () => {
		const count = countNote('one two', buildSettings());

		const result = snapshotOf(count, buildSettings({ includeEmbeds: true }));

		expect(result.include).toEqual({
			includeCodeBlocks: false,
			includeEmbeds: true,
			includeFootnotes: true
		});
		expect(result.counts?.words).toBe(2);
	});
});
