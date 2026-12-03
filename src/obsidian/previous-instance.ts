/**
 * @file Lets a reloaded plugin wait for the instance before it to finish
 * writing, by keeping that write on the app, which outlives both.
 */

import type { App } from 'obsidian';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The app property holding the last write of the instance that stopped. */
const LAST_WRITE = Symbol.for('wordcensus.last-write');

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Gets the last write of the instance that stopped before this one.
 *
 * @param app - The Obsidian app.
 * @returns A promise of that write finishing, already resolved when there was none.
 */
export function previousWrite(app: App): Promise<unknown> {
	return Promise.resolve(Reflect.get(app, LAST_WRITE));
}

/**
 * Keeps this instance's last write for the next one to wait for.
 *
 * @param app - The Obsidian app.
 * @param write - Resolves once the write has finished or been given up on.
 */
export function rememberWrite(app: App, write: Promise<unknown>): void {
	Reflect.set(
		app,
		LAST_WRITE,
		write
	);
}