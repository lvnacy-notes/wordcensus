/** @file Tests how a `wordcount` block is parsed and how notes are counted for it. */
import {
	describe,
	expect,
	it
} from 'vitest';
import {
	countBlock,
	countSessionNote,
	findBlockHeading,
	findBlockSettings,
	parseBlockSource,
	usesSession,
	watchedPaths
} from './block-model';
import { buildSettings } from '../test/fakes';
import type {
	BlockOptions,
	NoteSelection,
	NoteText
} from '../types';

const TEXT = [
	'Intro words here.',
	'',
	'# Chapter 3',
	'one two three',
	'',
	'# Chapter 4',
	'four five'
].join('\n');

/**
 * Builds a note for a test.
 *
 * @param overrides - Fields to change.
 * @returns The note.
 */
function buildNote(overrides: Partial<NoteText> = {}): NoteText {
	return {
		blockSettings: {},
		headingOverride: null,
		path: 'novel.md',
		text: TEXT,
		title: 'novel',
		...overrides
	};
}

/**
 * Builds a block's parsed options.
 *
 * @param overrides - Fields to change.
 * @returns The options.
 */
function buildOptions(overrides: Partial<BlockOptions> = {}): BlockOptions {
	return {
		display: [],
		heading: null,
		settings: {},
		...overrides
	};
}

describe('findBlockHeading', () => {
	it('finds the heading of a wordcount block', () => {
		expect(findBlockHeading('a\n```wordcount\nheading: Chapter 3\n```\nb')).toBe('Chapter 3');
	});

	it('takes the first block that has a heading', () => {
		const text = '```wordcount\n```\n```wordcount\nheading: One\n```\n```wordcount\nheading: Two\n```';

		expect(findBlockHeading(text)).toBe('One');
	});

	it('ignores a block with no heading, and notes with no block', () => {
		expect(findBlockHeading('```wordcount\n```')).toBeNull();
		expect(findBlockHeading('plain')).toBeNull();
	});

	it('ignores a block quoted inside another fence or frontmatter', () => {
		expect(findBlockHeading('````md\n```wordcount\nheading: X\n```\n````')).toBeNull();
		expect(findBlockHeading('---\nt: 1\n---\n~~~\n```wordcount\nheading: X\n```\n~~~')).toBeNull();
	});
});

describe('findBlockSettings', () => {
	it('finds nothing when no block sets anything', () => {
		expect(findBlockSettings('```wordcount\nheading: One\n```\nshow-pages: true')).toEqual({});
	});

	it('takes each setting from the first block that sets it', () => {
		const text = [
			'```wordcount',
			'show-pages: true',
			'```',
			'```wordcount',
			'show-pages: false',
			'show-characters: true',
			'```'
		].join('\n');

		expect(findBlockSettings(text)).toEqual({ showCharacters: true, showPages: true });
	});

	it('ignores a block quoted inside another fence or frontmatter', () => {
		expect(findBlockSettings('---\nt: 1\n---\n~~~\n```wordcount\nshow-pages: true\n```\n~~~')).toEqual({});
	});

	it('reads a note with Windows line endings', () => {
		expect(findBlockSettings('```wordcount\r\nshow-pages: true\r\n```')).toEqual({ showPages: true });
	});
});

describe('parseBlockSource', () => {
	it('gives nothing for an empty body', () => {
		expect(parseBlockSource('')).toEqual(buildOptions());
	});

	describe('heading', () => {
		it('reads the heading, ignoring the case of the key and surrounding space', () => {
			expect(parseBlockSource('  Heading :   Chapter 3  ').heading).toBe('Chapter 3');
		});

		it('removes quotes wrapped around the value', () => {
			expect(parseBlockSource('heading: "Chapter 3"').heading).toBe('Chapter 3');
			expect(parseBlockSource('heading: \'Chapter 3\'').heading).toBe('Chapter 3');
		});

		it('has no heading when the value is blank', () => {
			expect(parseBlockSource('heading:   ').heading).toBeNull();
		});

		it('ignores other lines and takes the first heading with a value', () => {
			const source = 'colour: red\nheading:\nheading: One\nheading: Two';

			expect(parseBlockSource(source).heading).toBe('One');
		});
	});

	describe('display', () => {
		it('lists the options in order, ignoring case, quotes and indentation', () => {
			const source = 'Display:\n  - Page-Count\n- "word-count"\n\t-  \'SESSION-TIME\'  ';

			expect(parseBlockSource(source).display).toEqual([
				'page-count',
				'word-count',
				'session-time'
			]);
		});

		it('shows a repeated option once and drops unknown ones', () => {
			const source = 'display:\n- word-count\n- colour\n- word-count';

			expect(parseBlockSource(source).display).toEqual(['word-count']);
		});

		it('skips blank lines and ends the list at the first other line', () => {
			const source = 'display:\n\n- word-count\n\n- page-count\nheading: One\n- char-count';

			const result = parseBlockSource(source);

			expect(result.display).toEqual(['word-count', 'page-count']);
			expect(result.heading).toBe('One');
		});

		it('is empty for a list with no items', () => {
			expect(parseBlockSource('display:\nheading: One').display).toEqual([]);
		});

		it('ignores a value on the same line, and the items after it', () => {
			expect(parseBlockSource('display: word-count\n- page-count').display).toEqual([]);
		});
	});

	describe('settings', () => {
		it.each([
			['characters-per-page: 1800', { charactersPerPage: 1800 }],
			['include-code-blocks: true', { includeCodeBlocks: true }],
			['include-comments: true', { includeComments: true }],
			['include-embeds: true', { includeEmbeds: true }],
			['include-footnotes: false', { includeFootnotes: false }],
			['include-formatting: true', { includeFormattingInCharacterCount: true }],
			['include-inline-code: true', { includeInlineCode: true }],
			['include-spaces: true', { includeSpacesInCharacterCount: true }],
			['page-unit: characters', { pageUnit: 'characters' }],
			['reveal-whitespace: true', { revealWhitespace: true }],
			['show-characters: true', { showCharacters: true }],
			['show-pages: true', { showPages: true }],
			['show-status-bar: false', { showStatusBar: false }],
			['whitespace-reveal-scope: note', { whitespaceRevealScope: 'note' }],
			['words-per-page: 300', { wordsPerPage: 300 }]
		])('reads %s', (line, expected) => {
			expect(parseBlockSource(line).settings).toEqual(expected);
		});

		it('ignores the case of names and values, surrounding space and quotes', () => {
			expect(parseBlockSource('  Page-Unit :  "CHARACTERS" ').settings).toEqual({ pageUnit: 'characters' });
		});

		it.each([
			'include-code-blocks: yes',
			'page-unit: lines',
			'whitespace-reveal-scope: all',
			'words-per-page: 0',
			'words-per-page: 2.5',
			`words-per-page: ${ '9'.repeat(400) }`,
			'keep-timer-state: true'
		])('ignores %s', (line) => {
			expect(parseBlockSource(line).settings).toEqual({});
		});

		it('takes the first valid line for a setting', () => {
			const source = 'words-per-page: none\nwords-per-page: 100\nwords-per-page: 200';

			expect(parseBlockSource(source).settings).toEqual({ wordsPerPage: 100 });
		});
	});

	it('reads a body with Windows line endings', () => {
		expect(parseBlockSource('colour: red\r\nheading: One').heading).toBe('One');
	});
});

describe('countBlock', () => {
	it('counts the note\'s own region when the block has no heading', () => {
		const { count } = countBlock(
			buildNote(),
			buildOptions(),
			buildSettings()
		);

		expect(count.mode).toBe('note');
		expect(count.words).toBe(12);
	});

	it('honours the note\'s own heading property when the block has no heading', () => {
		const note = buildNote({ headingOverride: 'Chapter 4' });

		const { count } = countBlock(
			note,
			buildOptions(),
			buildSettings()
		);

		expect(count.heading).toBe('Chapter 4');
		expect(count.words).toBe(2);
	});

	it('counts under the block\'s heading, even when the note has markers', () => {
		const text = `<!-- word count start -->a b<!-- word count end -->\n${ TEXT }`;

		const { count } = countBlock(
			buildNote({ text }),
			buildOptions({ heading: 'chapter 3' }),
			buildSettings()
		);

		expect(count).toMatchObject({
			heading: 'Chapter 3',
			headingFound: true,
			mode: 'heading',
			words: 3
		});
	});

	it('gives no figures for a heading that is not in the note', () => {
		const { count } = countBlock(
			buildNote(),
			buildOptions({ heading: 'Nowhere' }),
			buildSettings()
		);

		expect(count.headingFound).toBe(false);
		expect(count.words).toBeNull();
	});

	it('puts the block\'s own settings over the note\'s, and those over the saved ones', () => {
		const note = buildNote({ blockSettings: { wordsPerPage: 100, showPages: true } });

		const { settings } = countBlock(
			note,
			buildOptions({ settings: { wordsPerPage: 5 } }),
			buildSettings({ wordsPerPage: 250, showCharacters: true })
		);

		expect(settings).toMatchObject({
			showCharacters: true,
			showPages: true,
			wordsPerPage: 5
		});
	});
});

describe('countSessionNote', () => {
	it('counts the bound note\'s own region, not the block\'s heading, with the block\'s settings over the note\'s', () => {
		const bound = buildNote({ blockSettings: { includeCodeBlocks: false, showPages: true },text: 'one\n```\ntwo\n```' });

		const { count, settings } = countSessionNote(
			bound,
			buildOptions({ heading: 'Chapter 3', settings: { includeCodeBlocks: true } }),
			buildSettings()
		);

		expect(count?.words).toBe(2);
		expect(settings).toMatchObject({ includeCodeBlocks: true, showPages: true });
	});

	it('has no count without a bound note, but keeps the block\'s settings', () => {
		const { count, settings } = countSessionNote(
			null,
			buildOptions({ settings: { includeEmbeds: true } }),
			buildSettings()
		);

		expect(count).toBeNull();
		expect(settings.includeEmbeds).toBe(true);
	});
});

describe('usesSession', () => {
	it('is true only when a session figure is listed', () => {
		expect(usesSession(['word-count', 'session-wpm'])).toBe(true);
		expect(usesSession(['word-count', 'page-count'])).toBe(false);
	});
});

describe('watchedPaths', () => {
	const BINDING = { baselineWords: 0, path: 'other.md' };

	it('follows the session\'s note too when the block shows the session', () => {
		expect(watchedPaths(
			'here.md',
			true,
			BINDING
		)).toEqual(['here.md', 'other.md']);
	});

	it.each([[
		'no session figure listed',
		false,
		BINDING
	],[
		'no session note',
		true,
		null
	]])('follows only its own note with %s', (_case, showsSession, binding) => {
		expect(watchedPaths(
			'here.md',
			showsSession,
			binding
		)).toEqual(['here.md']);
	});
});

describe('countBlock and the selection', () => {
	/**
	 * Builds a selection of the first `to` characters of the note.
	 *
	 * @param to - Where the selection ends.
	 * @param path - The path of the note it is in.
	 * @returns The selection.
	 */
	const selecting = (to: number, path = 'novel.md'): NoteSelection => ({
		cell: null,
		path,
		ranges: [{ from: 0, to }]
	});

	it('counts a selection in the note\'s own region', () => {
		const { selection } = countBlock(
			buildNote(),
			buildOptions(),
			buildSettings(),
			selecting(17)
		);

		expect(selection).toMatchObject({ words: 3 });
	});

	it('gives no selection count for a selection in another note', () => {
		const { selection } = countBlock(
			buildNote(),
			buildOptions(),
			buildSettings(),
			selecting(17, 'other.md')
		);

		expect(selection).toBeNull();
	});

	it('clips the selection to the block\'s own heading', () => {
		const { selection } = countBlock(
			buildNote(),
			buildOptions({ heading: 'Chapter 3' }),
			buildSettings(),
			selecting(TEXT.length)
		);

		expect(selection).toMatchObject({ words: 3 });
	});

	it('counts the selection with the block\'s own settings', () => {
		const text = 'one `two three`';

		const { selection } = countBlock(
			buildNote({ text }),
			buildOptions({ settings: { includeInlineCode: true } }),
			buildSettings(),
			selecting(text.length)
		);

		expect(selection).toMatchObject({ words: 3 });
	});

	it('gives no selection count without a selection', () => {
		const { selection } = countBlock(
			buildNote(),
			buildOptions(),
			buildSettings()
		);

		expect(selection).toBeNull();
	});
});
