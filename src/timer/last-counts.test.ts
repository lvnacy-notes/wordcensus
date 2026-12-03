/** @file Tests the record of the session note's latest figures. */

import {
	describe,
	expect,
	it
} from 'vitest';
import { createLastCounts } from './last-counts';
import { buildSnapshot } from '../test/fakes';

describe('createLastCounts', () => {
	it('recalls the latest figures remembered for a note', () => {
		const counts = createLastCounts();

		counts.remember('a.md', buildSnapshot(10));
		counts.remember('a.md', buildSnapshot(14));

		expect(counts.recall('a.md')).toEqual(buildSnapshot(14));
	});

	it('recalls a missing region as one, not as nothing', () => {
		const counts = createLastCounts();
		counts.remember('a.md', buildSnapshot(10));

		counts.remember('a.md', buildSnapshot(null));

		expect(counts.recall('a.md')?.counts).toBeNull();
	});

	it('recalls nothing before anything is remembered, or for another note', () => {
		const counts = createLastCounts();

		expect(counts.recall('a.md')).toBeNull();
		counts.remember('a.md', buildSnapshot(10));
		expect(counts.recall('b.md')).toBeNull();
	});

	it.each([[
		'the note',
		'Drafts/a.md',
		'Drafts/b.md',
		'Drafts/b.md'
	],[
		'its folder',
		'Drafts',
		'Novel',
		'Novel/a.md'
	]])('follows a move of %s', (
		_name,
		from,
		to,
		path
	) => {
		const counts = createLastCounts();
		counts.remember('Drafts/a.md', buildSnapshot(10));

		counts.move(from, to);

		expect(counts.recall(path)?.counts?.words).toBe(10);
		expect(counts.recall('Drafts/a.md')).toBeNull();
	});

	it('ignores a move of something else, including a similarly named folder', () => {
		const counts = createLastCounts();
		counts.remember('Drafts2/a.md', buildSnapshot(10));

		counts.move('Drafts', 'Novel');

		expect(counts.recall('Drafts2/a.md')?.counts?.words).toBe(10);
	});

	it('ignores a move while nothing is remembered', () => {
		const counts = createLastCounts();

		counts.move('a.md', 'b.md');

		expect(counts.recall('b.md')).toBeNull();
	});
});
