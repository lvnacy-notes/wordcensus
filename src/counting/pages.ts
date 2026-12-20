/** @file Estimates a page count from a word or character count.
 * Imports nothing from Obsidian.
 */

/**
 * Estimates how many pages an amount of words or characters fills.
 *
 * @param amount - The number of words or characters.
 * @param perPage - The words or characters on one page, at least 1.
 * @returns The number of pages, rounded up; an amount of 0 is 0 pages.
 */
export function estimatePages(amount: number, perPage: number): number {
	return Math.ceil(amount / perPage);
}