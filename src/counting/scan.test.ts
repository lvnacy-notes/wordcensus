/** @file Tests which spans a whole note is split into, and how a range of it is written out. */
import {
	describe,
	expect,
	it
} from 'vitest';
import { renderRange, scanNote } from './scan';
import { DEFAULT_COUNT_OPTIONS, type RenderOptions } from '../types';

/** Writes left-out spans as `_` and keeps what is set aside as it is. */
const OPTIONS: RenderOptions = {
	...DEFAULT_COUNT_OPTIONS,
	gap: '_',
	hold: (value) => value,
	keepBackticks: false,
	keepMarkers: false
};

/**
 * Lists each span's kind and text.
 *
 * @param source - The note text.
 * @returns The pairs, in order.
 */
function spansOf(source: string): [string, string][] {
	return scanNote(source).map((span) => [span.kind, source.slice(span.from, span.to)]);
}

describe('scanNote', () => {
	it.each([
		[
			'a comment before a backtick',
			'%% a` %% `b`',
			[['comment', '%% a` %%'], ['code', '`b`']]
		],
		[
			'code before a comment marker',
			'`%%` c',
			[['code', '`%%`']]
		],
		[
			'a fence before a comment marker',
			'```\n%%\n```',
			[['fence', '```\n%%\n```']]
		],
		[
			'an escaped marker',
			'\\%% a',
			[]
		],
		[
			'an unterminated comment',
			'a <!-- b\nc',
			[['comment', '<!-- b\nc']]
		],
		[
			'a sentinel marker',
			'<!-- word count start -->',
			[['marker', '<!-- word count start -->']]
		],
		[
			'frontmatter',
			'---\na: `b`\n---\n',
			[['frontmatter', '---\na: `b`\n---\n']]
		]
	])('finds %s', (_name, source, expected) => {
		expect(spansOf(source)).toEqual(expected);
	});

	it('gives the code and fences inside a comment as its children', () => {
		const [comment] = scanNote('%%\n```\nx\n```\n`y` %%');

		expect(comment?.children.map((span) => span.kind)).toEqual(['fence', 'code']);
	});
});

describe('renderRange', () => {
	it('leaves out the part of a comment that lies in the range', () => {
		const source = '%% ab %% cd';

		const result = renderRange(
			source,
			scanNote(source),
			{ from: 3, to: source.length },
			OPTIONS
		);

		expect(result).toBe('_ cd');
	});

	it('writes the part of an included code span that lies in the range', () => {
		const source = '`abcd`';

		const result = renderRange(
			source,
			scanNote(source),
			{ from: 0, to: 3 },
			{ ...OPTIONS, includeInlineCode: true }
		);

		expect(result).toBe('ab');
	});

	it('writes the opening line again for a range that starts inside a fence, so its code is not read as prose', () => {
		const source = 'one\n```js\ncode\n```\ntwo';

		const result = renderRange(
			source,
			scanNote(source),
			{ from: source.indexOf('code'), to: source.length },
			OPTIONS
		);

		expect(result).toBe('```js\ncode\n```\ntwo');
	});

	it('writes a closing line for a range that ends inside a fence, so the next range is not read as code', () => {
		const source = '```\ncode\nmore\n```';

		const result = renderRange(
			source,
			scanNote(source),
			{ from: 0, to: source.indexOf('more') + 2 },
			OPTIONS
		);

		expect(result).toBe('```\ncode\nmo\n```');
	});
});
