/** @file Estimates a page count from a word count. Imports nothing from Obsidian. */

/**
 * Estimates how many pages a number of words fills.
 *
 * @param words - The number of words.
 * @param wordsPerPage - The words on one page, at least 1.
 * @returns The number of pages, rounded up; 0 words is 0 pages.
 */
export function estimatePages(words: number, wordsPerPage: number): number {
	return Math.ceil(words / wordsPerPage);
}