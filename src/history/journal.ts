/**
 * @file The session journal: reading it back from storage, changing it, and
 * recovering its sessions at launch. The journal is untrusted data; reading it
 * never throws. Imports nothing from Obsidian.
 */

import { isRecord } from '../guards';
import { restoreSession } from '../timer/timer';
import type {
	AppState,
	JournalEntry,
	JournalRecovery,
	RegionMarkers,
	RegionMode,
	RegionSnapshot,
	Segment,
	SessionLog,
	TextCounts
} from '../types';

/******************************************************************************
 * Interfaces and Types
******************************************************************************/

/** This device's id, and whether an active session is to be restored. */
interface RecoveryOptions { deviceId: string; restore: boolean; }

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The app states a segment may hold. */
const APP_STATES: readonly AppState[] = [
	'active',
	'background',
	'unfocused'
];

/** The region modes a snapshot may hold. */
const REGION_MODES: readonly RegionMode[] = [
	'heading',
	'note',
	'sentinel'
];

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Tells whether a value is a finite number, zero or more.
 *
 * @param value - The value to test.
 * @returns `true` for a usable count or time.
 */
function isAmount(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * Reads a journal back from storage, dropping every entry that is not usable.
 *
 * @param raw - The stored value, of any shape.
 * @returns The usable entries.
 */
export function normalizeJournal(raw: unknown): JournalEntry[] {
	const stored = isRecord(raw) && Array.isArray(raw.entries) ? raw.entries as unknown[] : [];
	return stored.map(restoreEntry).filter((entry) => entry !== null);
}

/**
 * Adds an entry, replacing any other for the same session.
 *
 * @param entries - The journal.
 * @param entry - The entry to add.
 * @returns The new journal.
 */
export function putEntry(entries: readonly JournalEntry[], entry: JournalEntry): JournalEntry[] {
	return [...removeEntry(entries, entry.session.log.id), entry];
}

/**
 * Decides what to do with the journal at launch. This device's most recent
 * active session stays active when it is to be restored; each other active one
 * is ended when it was last known to be running. Another device's entries are
 * left as they are.
 *
 * @param entries - The journal.
 * @param options - This device's id, and whether an active session is to be restored.
 * @returns The journal as it now stands and the entry to restore, if any.
 */
export function recoverJournal(entries: readonly JournalEntry[], options: RecoveryOptions): JournalRecovery {
	const active = entries
		.filter((entry) => entry.deviceId === options.deviceId && entry.endedAt === null)
		.sort((first, second) => second.session.log.lastActiveAt - first.session.log.lastActiveAt);
	const restored = options.restore ? active[0] ?? null : null;
	const recovered = entries.map((entry) => entry === restored || !active.includes(entry)
		? entry
		: { ...entry, endedAt: entry.session.log.lastActiveAt });
	return { entries: recovered, restored };
}

/**
 * Removes a session's entry.
 *
 * @param entries - The journal.
 * @param id - The session's id.
 * @returns The new journal.
 */
export function removeEntry(entries: readonly JournalEntry[], id: string): JournalEntry[] {
	return entries.filter((entry) => entry.session.log.id !== id);
}

/**
 * Restores a segment. One that is open or has no time in it is not usable.
 *
 * @param value - The saved segment, of any shape.
 * @returns The segment, or `null`.
 */
function restoreSegment(value: unknown): Segment | null {
	if (!isRecord(value)) {
		return null;
	}
	const {
		appState,
		endedAt,
		startedAt
	} = value;
	const state = APP_STATES.find((candidate) => candidate === appState);
	if (state === undefined || !isAmount(startedAt) || !isAmount(endedAt) || endedAt <= startedAt) {
		return null;
	}
	return {
		appState: state,
		endCounts: restoreCounts(value.endCounts),
		endedAt,
		startCounts: restoreCounts(value.startCounts),
		startedAt
	};
}

/**
 * Restores one journal entry.
 *
 * @param value - The saved entry, of any shape.
 * @returns The entry, or `null` when it has no device, end time or record that can be used.
 */
function restoreEntry(value: unknown): JournalEntry | null {
	if (!isRecord(value) || !isRecord(value.session)) {
		return null;
	}
	const { deviceId, endedAt } = value;
	const log = restoreLog(value.session.log);
	if (typeof deviceId !== 'string' || deviceId === '' || !(endedAt === null || isAmount(endedAt)) || log === null) {
		return null;
	}
	return {
		deviceId,
		endedAt,
		session: { ...restoreSession(value.session), log }
	};
}

/**
 * Restores the four character figures and the words of a region.
 *
 * @param value - The saved counts, of any shape.
 * @returns The counts, or `null` unless every figure is valid.
 */
function restoreCounts(value: unknown): TextCounts | null {
	if (!isRecord(value)) {
		return null;
	}
	const {
		characters,
		charactersFormatted,
		charactersFormattedNoSpaces,
		charactersNoSpaces,
		words
	} = value;
	if (!isAmount(characters)
		|| !isAmount(charactersFormatted)
		|| !isAmount(charactersFormattedNoSpaces)
		|| !isAmount(charactersNoSpaces)
		|| !isAmount(words)) {
		return null;
	}
	return {
		characters,
		charactersFormatted,
		charactersFormattedNoSpaces,
		charactersNoSpaces,
		words
	};
}

/**
 * Restores a session record.
 *
 * @param value - The saved record, of any shape.
 * @returns The record, or `null` when it has no id or times. Unusable segments and figures are left out.
 */
function restoreLog(value: unknown): SessionLog | null {
	if (!isRecord(value)) {
		return null;
	}
	const {
		id,
		lastActiveAt,
		startedAt,
		wordsPerPage
	} = value;
	if (typeof id !== 'string' || id === '' || !isAmount(startedAt) || !isAmount(lastActiveAt) || !isAmount(wordsPerPage) || wordsPerPage < 1) {
		return null;
	}
	const flags = isRecord(value.flags) ? value.flags : {};
	const segments: unknown[] = Array.isArray(value.segments) ? value.segments : [];
	return {
		baseline: restoreSnapshot(value.baseline),
		flags: { markersAdded: flags.markersAdded === true, markersRemoved: flags.markersRemoved === true },
		id,
		lastActiveAt,
		latest: restoreSnapshot(value.latest),
		segments: segments.map(restoreSegment).filter((segment) => segment !== null),
		startedAt,
		startMarkers: restoreMarkers(value.startMarkers),
		wordsPerPage
	};
}

/**
 * Restores marker numbers.
 *
 * @param value - The saved markers, of any shape.
 * @returns The markers, or `null` unless both numbers are valid.
 */
function restoreMarkers(value: unknown): RegionMarkers | null {
	if (!isRecord(value)) {
		return null;
	}
	const { ends, starts } = value;
	return isAmount(ends) && isAmount(starts) ? { ends, starts } : null;
}

/**
 * Restores the figures of a region at one moment.
 *
 * @param value - The saved snapshot, of any shape.
 * @returns The snapshot, or `null` when its mode or markers are invalid.
 */
function restoreSnapshot(value: unknown): RegionSnapshot | null {
	if (!isRecord(value)) {
		return null;
	}
	const mode = REGION_MODES.find((candidate) => candidate === value.mode);
	const markers = restoreMarkers(value.markers);
	if (mode === undefined || markers === null) {
		return null;
	}
	return {
		counts: restoreCounts(value.counts),
		heading: typeof value.heading === 'string' ? value.heading : null,
		markers,
		mode
	};
}
