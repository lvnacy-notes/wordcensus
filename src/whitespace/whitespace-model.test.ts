/** @file Tests whitespace glyphs, and where in a note they are drawn. */
import {
	describe,
	expect,
	it
} from 'vitest';
import {
	containsPosition,
	findWhitespace,
	glyphFor,
	revealRanges,
	visibleStretches
} from './whitespace-model';
import { buildSettings } from '../test/fakes';
import type { SourceRange } from '../types';

const REVEAL = buildSettings({ revealWhitespace: true });

/** The text each range covers. */
function covered(text: string, ranges: readonly SourceRange[]): string[] {
	return ranges.map((range) => text.slice(range.from, range.to));
}

describe('containsPosition', () => {
	it('takes in the start of a range and leaves out its end', () => {
		const ranges = [{ from: 2, to: 4 }];

		const found = [
			1,
			2,
			3,
			4
		].map((position) => containsPosition(ranges, position));

		expect(found).toEqual([
			false,
			true,
			true,
			false
		]);
	});
});

describe('findWhitespace', () => {
	it('gives each whitespace character its place in the note', () => {
		const marks = findWhitespace(
			'a \tb\n',
			10,
			[{ from: 0, to: 100 }]
		);

		expect(marks).toEqual([
			{ from: 11, glyph: '·' },
			{ from: 12, glyph: '→' },
			{ from: 14, glyph: '¶' }
		]);
	});

	it('leaves out whitespace outside the ranges', () => {
		const marks = findWhitespace(
			'a b c d',
			0,
			[{ from: 2, to: 4 }]
		);

		expect(marks).toEqual([{ from: 3, glyph: '·' }]);
	});
});

describe('glyphFor', () => {
	it('draws a line break as a pilcrow', () => {
		expect(glyphFor('\n')).toBe('¶');
	});

	it('draws a tab as an arrow', () => {
		expect(glyphFor('\t')).toBe('→');
	});

	it('draws a narrow non-breaking space as a middle dot', () => {
		expect(glyphFor('\u202f')).toBe('·');
	});

	it('draws nothing for a character that is not whitespace', () => {
		expect(glyphFor('a')).toBeNull();
	});
});

describe('revealRanges', () => {
	it('draws nothing while reveal is off', () => {
		expect(revealRanges(
			'a b',
			buildSettings(),
			null
		)).toEqual([]);
	});

	it('draws the whole of a note with no markers and no heading', () => {
		const text = 'one two\nthree';

		const ranges = revealRanges(
			text,
			REVEAL,
			null
		);

		expect(covered(text, ranges)).toEqual([text]);
	});

	it('draws under the heading in the settings', () => {
		const text = 'intro\n## Draft\nbody\n## Notes\nmore';

		const ranges = revealRanges(
			text,
			{ ...REVEAL, heading: 'Draft' },
			null
		);

		expect(covered(text, ranges)).toEqual(['body\n']);
	});

	it('takes the note\'s heading property over the settings', () => {
		const text = '## Draft\nbody\n## Notes\nmore';

		const ranges = revealRanges(
			text,
			{ ...REVEAL, heading: 'Draft' },
			'Notes'
		);

		expect(covered(text, ranges)).toEqual(['more']);
	});

	it('draws nothing when the region is missing', () => {
		const ranges = revealRanges(
			'no such heading',
			{ ...REVEAL, heading: 'Draft' },
			null
		);

		expect(ranges).toEqual([]);
	});

	it('draws the whole note when the scope is the note', () => {
		const text = 'intro\n## Draft\nbody';

		const ranges = revealRanges(
			text,
			{
				...REVEAL,
				heading: 'Draft',
				whitespaceRevealScope: 'note'
			},
			null
		);

		expect(covered(text, ranges)).toEqual([text]);
	});

	it('lets a block turn reveal on for its note', () => {
		const text = '```wordcount\nreveal-whitespace: true\n```';

		const ranges = revealRanges(
			text,
			buildSettings(),
			null
		);

		expect(covered(text, ranges)).toEqual([text]);
	});

	it('lets a block turn reveal off for its note', () => {
		const ranges = revealRanges(
			'```wordcount\nreveal-whitespace: false\n```',
			REVEAL,
			null
		);

		expect(ranges).toEqual([]);
	});
});

describe('visibleStretches', () => {
	it('takes in the line break past each visible range', () => {
		const stretches = visibleStretches([{ from: 0, to: 3 }, { from: 10, to: 12 }], 20);

		expect(stretches).toEqual([{ from: 0, to: 4 }, { from: 10, to: 13 }]);
	});

	it('stops at the end of the note', () => {
		expect(visibleStretches([{ from: 0, to: 5 }], 5)).toEqual([{ from: 0, to: 5 }]);
	});

	it('does not search the same place twice', () => {
		const stretches = visibleStretches([{ from: 0, to: 3 }, { from: 3, to: 6 }], 20);

		expect(stretches).toEqual([{ from: 0, to: 4 }, { from: 4, to: 7 }]);
	});
});