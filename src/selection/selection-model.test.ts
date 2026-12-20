/** @file Tests clipping a selection to a region and counting what is left. */
import {
	describe,
	expect,
	it
} from 'vitest';
import {
	buildSelection,
	clipRanges,
	countSelection
} from './selection-model';
import {
	countNote,
	countsOf,
	regionRanges
} from '../counting/note-count';
import { buildSettings } from '../test/fakes';
import type {
	NoteSelection,
	SourceRange,
	WordCensusSettings
} from '../types';

const START = '<!-- word count start -->';
const END = '<!-- word count end -->';

/**
 * Builds a selection in `a.md`.
 *
 * @param ranges - The selected ranges.
 * @param cell - The table cell the selection is in, or `null`.
 * @returns The selection.
 */
function select(ranges: SourceRange[], cell: NoteSelection['cell'] = null): NoteSelection {
	return {
		cell,
		path: 'a.md',
		ranges
	};
}

/**
 * Counts a selection against the region of a note, as the surfaces do.
 *
 * @param text - The note's text.
 * @param ranges - The selected ranges.
 * @param settings - The settings in effect.
 * @returns The figures, or `null` when nothing selected is in the region.
 */
function countIn(
	text: string,
	ranges: SourceRange[],
	settings: WordCensusSettings = buildSettings()
): ReturnType<typeof countSelection> {
	return countSelection(
		select(ranges),
		text,
		regionRanges(text, settings),
		settings
	);
}

/**
 * Gets the range that covers a whole text.
 *
 * @param text - The text.
 * @returns The range.
 */
function everything(text: string): SourceRange[] {
	return [{ from: 0, to: text.length }];
}

describe('buildSelection', () => {
	it('leaves out the empty ranges, which are cursors', () => {
		const result = buildSelection(
			'a.md',
			[{ from: 3, to: 3 }, { from: 5, to: 9 }],
			null
		);

		expect(result).toEqual({
			cell: null,
			path: 'a.md',
			ranges: [{ from: 5, to: 9 }]
		});
	});

	it('gives no selection when every range is a cursor', () => {
		expect(buildSelection(
			'a.md',
			[{ from: 3, to: 3 }],
			null
		)).toBeNull();
	});
});

describe('clipRanges', () => {
	it('keeps the part of the region the selection covers', () => {
		expect(clipRanges([{ from: 10, to: 20 }], { from: 15, to: 30 })).toEqual([{ from: 15, to: 20 }]);
	});

	it('gives a piece for each region the selection runs across', () => {
		const region = [{ from: 0, to: 5 }, { from: 10, to: 15 }];

		expect(clipRanges(region, { from: 3, to: 12 })).toEqual([{ from: 3, to: 5 }, { from: 10, to: 12 }]);
	});

	it('gives nothing for a selection that only touches the region\'s edge', () => {
		expect(clipRanges([{ from: 10, to: 20 }], { from: 20, to: 30 })).toEqual([]);
	});
});

describe('countSelection', () => {
	it.each([
		[
			'a note with frontmatter, a comment, a code block and inline code',
			'---\ntitle: x\n---\none two %% hidden %% three\n\n```js\ncode\n```\n\nfour `inline` five',
			buildSettings()
		],
		[
			'two marker regions',
			`skip a\n${ START }\nb c\n${ END }\nskip d\n${ START }\ne f g\n${ END }\nskip`,
			buildSettings()
		],
		[
			'a heading region',
			'intro\n# Draft\none two\n# Other\nthree',
			buildSettings({ heading: 'Draft' })
		]
	])('gives the region\'s count when everything is selected in %s', (_name, text, settings) => {
		const region = countsOf(countNote(text, settings));

		const result = countIn(
			text,
			everything(text),
			settings
		);

		expect(result).toEqual(region);
	});

	it('counts a partly selected word as one word', () => {
		const result = countIn('alpha beta', [{ from: 2, to: 4 }]);

		expect(result?.words).toBe(1);
	});

	it('counts only the part of a selection that is inside the region', () => {
		const text = `out side ${ START }one two three${ END } tail`;

		const result = countIn(text, [{ from: 0, to: text.indexOf('two') + 3 }]);

		expect(result?.words).toBe(2);
	});

	it('counts the pieces of a selection across regions together', () => {
		const text = `x ${ START }ab cd${ END } y ${ START }ef gh${ END } z`;

		const result = countIn(text, [{ from: text.indexOf('cd'), to: text.indexOf('ef') + 2 }]);

		expect(result?.words).toBe(2);
		expect(result?.characters).toBe(5);
	});

	it('gives nothing for a selection entirely outside the region', () => {
		const text = `out ${ START }in${ END }`;

		expect(countIn(text, [{ from: 0, to: 3 }])).toBeNull();
	});

	it('gives nothing when the region is missing', () => {
		const text = 'one two';

		expect(countSelection(
			select(everything(text)),
			text,
			null,
			buildSettings()
		)).toBeNull();
	});

	it('adds the counts of several selections', () => {
		const result = countIn('one two three four', [{ from: 0, to: 3 }, { from: 8, to: 13 }]);

		expect(result?.words).toBe(2);
	});

	it('reads no words, not nothing, for a selection that holds only excluded text', () => {
		const text = 'one %% hidden words %% two';

		const result = countIn(text, [{ from: text.indexOf('%%'), to: text.lastIndexOf('%%') + 2 }]);

		expect(result?.words).toBe(0);
	});

	it('leaves out a comment that opens before the selection', () => {
		const text = 'one %% hidden words %% two';

		const result = countIn(text, [{ from: text.indexOf('hidden'), to: text.length }]);

		expect(result?.words).toBe(1);
	});

	it('leaves out a code block that opens before the selection', () => {
		const text = 'one\n```\ncode words\n```\ntwo';

		const result = countIn(text, [{ from: text.indexOf('code'), to: text.length }]);

		expect(result?.words).toBe(1);
	});

	it('takes the offsets of a note read with Windows line endings from its text with LF endings', () => {
		const result = countIn('one\r\ntwo three', everything('one\ntwo three'));

		expect(result?.words).toBe(3);
	});

	it('counts the whole text of a table cell whose table is inside the region', () => {
		const text = `a ${ START }b c${ END } d`;
		const cell = { position: text.indexOf('b'), text: 'p q r' };

		const result = countSelection(
			select([{ from: 0, to: 3 }], cell),
			text,
			regionRanges(text, buildSettings()),
			buildSettings()
		);

		expect(result?.words).toBe(2);
	});

	it('gives nothing for a table cell whose table is outside the region', () => {
		const text = `a ${ START }b c${ END } d`;
		const cell = { position: 0, text: 'p q r' };

		const result = countSelection(
			select([{ from: 0, to: 3 }], cell),
			text,
			regionRanges(text, buildSettings()),
			buildSettings()
		);

		expect(result).toBeNull();
	});
});
