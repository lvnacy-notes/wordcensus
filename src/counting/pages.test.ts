/** @file Tests the page estimate. */

import {
	describe,
	expect,
	it
} from 'vitest';
import { estimatePages } from './pages';

describe('estimatePages', () => {
	it.each([
		[
			0,
			250,
			0
		],
		[
			1,
			250,
			1
		],
		[
			250,
			250,
			1
		],
		[
			251,
			250,
			2
		],
		[
			1000,
			300,
			4
		]
	])('turns %i words at %i per page into %i pages', (words, perPage, pages) => {
		expect(estimatePages(words, perPage)).toBe(pages);
	});
});
