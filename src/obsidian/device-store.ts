/**
 * @file What is kept in storage local to this device and vault: the device id
 * and the session journal. File sync never carries it.
 */

import type { App } from 'obsidian';
import type { JournalStorage } from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The storage key of the device id. */
export const DEVICE_ID_KEY = 'wordcensus-device-id';

/** The storage key of the session journal. */
export const JOURNAL_KEY = 'wordcensus-session-journal';

/** A device id, which is part of a file name. */
const DEVICE_ID = /^[0-9a-f]{32}$/;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Gives the journal its storage.
 *
 * @param app - The Obsidian application instance.
 * @returns The storage.
 */
export function buildJournalStorage(app: App): JournalStorage {
	return { load: (): unknown => app.loadLocalStorage(JOURNAL_KEY), save: (journal) => app.saveLocalStorage(JOURNAL_KEY, journal) };
}

/**
 * Makes a random id.
 *
 * @returns 32 hexadecimal characters.
 */
export function randomId(): string {
	return Array.from(window.crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Reads this device's id, making and keeping one the first time.
 *
 * @param app - The Obsidian application instance.
 * @returns The device id.
 */
export function readDeviceId(app: App): string {
	const stored: unknown = app.loadLocalStorage(DEVICE_ID_KEY);
	if (typeof stored === 'string' && DEVICE_ID.test(stored)) {
		return stored;
	}
	const id = randomId();
	app.saveLocalStorage(DEVICE_ID_KEY, id);
	return id;
}