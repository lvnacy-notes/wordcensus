/** @file Tests the page estimate, for words and for characters. */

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
		],
		[
			1500,
			1500,
			1
		],
		[
			1501,
			1500,
			2
		]
	])('turns %i into %i-per-page pages: %i', (amount, perPage, pages) => {
		expect(estimatePages(amount, perPage)).toBe(pages);
	});
});