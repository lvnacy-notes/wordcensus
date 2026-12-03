/** @file Tests the vault path helpers. */

import {
	describe,
	expect,
	it
} from 'vitest';
import { fileTitle, isWithin } from './paths';

describe('fileTitle', () => {
	it.each([
		['Drafts/Novel/Chapter 1.md', 'Chapter 1'],
		['Note.md', 'Note'],
		['archive.md.bak', 'archive.md.bak']
	])('names %s as %s', (path, title) => {
		expect(fileTitle(path)).toBe(title);
	});
});

describe('isWithin', () => {
	it('holds for the path itself and anything inside it', () => {
		expect(isWithin('a/b.md', 'a/b.md')).toBe(true);
		expect(isWithin('a/b.md', 'a')).toBe(true);
	});

	it('does not hold for a similarly named folder', () => {
		expect(isWithin('ab/c.md', 'a')).toBe(false);
	});
});
