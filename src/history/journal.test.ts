/** @file Tests reading, changing and recovering the session journal. */

import {
	describe,
	expect,
	it
} from 'vitest';
import {
	normalizeJournal,
	putEntry,
	recoverJournal,
	removeEntry
} from './journal';
import { buildSession, buildSnapshot } from '../test/fakes';
import type { JournalEntry, SessionLog } from '../types';
import type { SessionOptions } from '../test/test-types';

const T0 = 1_000_000;

/**
 * Builds a journal entry.
 *
 * @param options - What differs about the session.
 * @param endedAt - When it ended, or `null` while active.
 * @param deviceId - The device that recorded it.
 * @returns The entry.
 */
function entry(
	options: SessionOptions = {},
	endedAt: number | null = null,
	deviceId = 'device-1'
): JournalEntry {
	const session = buildSession(options);
	return {
		deviceId,
		endedAt,
		session: { ...session, log: session.log as SessionLog }
	};
}

/**
 * Passes a journal through JSON, as storage does.
 *
 * @param entries - The entries.
 * @returns What would be read back, before it is checked.
 */
function stored(entries: unknown[]): unknown {
	return JSON.parse(JSON.stringify({ entries }));
}

/**
 * Stores an entry with part of its record replaced and reads it back.
 *
 * @param change - The fields of the record to replace.
 * @returns The entries that survive.
 */
function readWithLog(change: Record<string, unknown>): JournalEntry[] {
	const original = entry();
	return normalizeJournal(stored([{ ...original, session: { ...original.session, log: { ...original.session.log, ...change } } }]));
}

describe('normalizeJournal', () => {
	it('reads back what was stored', () => {
		const entries = [entry({ latest: buildSnapshot(null) }), entry({ id: 'session-2' }, T0 + 5)];

		const result = normalizeJournal(stored(entries));

		expect(result).toEqual(entries);
	});

	it.each([
		['nothing', undefined],
		['null', null],
		['a string', 'journal'],
		['an object with no entries', {}],
		['entries that are not a list', { entries: 'all' }],
		['entries of the wrong types', {entries: [
			null,
			5,
			'x',
			{}
		]}]
	])('is empty for %s', (_name, raw) => {
		expect(normalizeJournal(raw)).toEqual([]);
	});

	it.each<[string, Record<string, unknown>]>([
		['no device', { deviceId: undefined }],
		['a blank device', { deviceId: '' }],
		['a malformed end time', { endedAt: 'later' }],
		['no session', { session: null }],
		['no record, as a 1.0.x timer would', { session: { accumulatedMs: 5 } }]
	])('drops an entry with %s', (_name, change) => {
		const result = normalizeJournal(stored([{ ...entry(), ...change }]));

		expect(result).toEqual([]);
	});

	it.each<[string, Record<string, unknown>]>([
		['no id', { id: '' }],
		['no start time', { startedAt: null }],
		['no last active time', { lastActiveAt: -1 }],
		['no words per page', { wordsPerPage: 0 }]
	])('drops an entry whose record has %s', (_name, change) => {
		expect(readWithLog(change)).toEqual([]);
	});

	it('keeps the good entries beside a bad one', () => {
		const result = normalizeJournal(stored([null, entry()]));

		expect(result).toHaveLength(1);
	});

	it.each([
		['missing', undefined],
		['malformed', 'yes'],
		['half malformed', { markersAdded: 1 }]
	])('reads flags that are %s as unset', (_name, flags) => {
		const [result] = readWithLog({ flags });

		expect(result?.session.log.flags).toEqual({ markersAdded: false, markersRemoved: false });
	});

	it('keeps a set flag', () => {
		const [result] = readWithLog({ flags: { markersRemoved: true } });

		expect(result?.session.log.flags.markersRemoved).toBe(true);
	});

	it.each([
		['is open', { endedAt: null }],
		['has no time in it', { endedAt: T0 }],
		['ends before it starts', { endedAt: T0 - 5 }],
		['has an unknown app state', { appState: 'asleep' }],
		['has no start', { startedAt: 'x' }]
	])('leaves out a segment that %s', (_name, change) => {
		const segment = {
			...entry().session.log.segments[0],
			startedAt: T0,
			...change
		};

		const [result] = readWithLog({ segments: [segment, 7] });

		expect(result?.session.log.segments).toEqual([]);
	});

	it('reads segment counts that are unusable as null', () => {
		const segment = {
			...entry().session.log.segments[0],
			endCounts: { words: 5 },
			startCounts: 'none'
		};

		const [result] = readWithLog({ segments: [segment] });

		expect(result?.session.log.segments[0]).toMatchObject({ endCounts: null, startCounts: null });
	});

	it('reads missing segments, figures and markers as none', () => {
		const [result] = readWithLog({
			baseline: { mode: 'margin' },
			latest: 3,
			segments: undefined,
			startMarkers: { starts: 1 }
		});

		expect(result?.session.log).toMatchObject({
			baseline: null,
			latest: null,
			segments: [],
			startMarkers: null
		});
	});

	it('reads a heading that is not text as none', () => {
		const [result] = readWithLog({ latest: { ...buildSnapshot(4), heading: 9 } });

		expect(result?.session.log.latest?.heading).toBeNull();
	});
});

describe('putEntry and removeEntry', () => {
	it('keeps one entry for each session', () => {
		const first = entry();
		const ended = entry({}, T0 + 9);

		const result = putEntry([first, entry({ id: 'session-2' })], ended);

		expect(result.map((item) => [item.session.log.id, item.endedAt])).toEqual([['session-2', null],['session-1', T0 + 9]]);
	});

	it('removes only the session named', () => {
		const result = removeEntry([entry(), entry({ id: 'session-2' })], 'session-1');

		expect(result.map((item) => item.session.log.id)).toEqual(['session-2']);
	});
});

describe('recoverJournal', () => {
	const OPTIONS = { deviceId: 'device-1', restore: true };
	const older = entry({ id: 'older', startedAt: T0 });
	const newer = entry({ id: 'newer', startedAt: T0 + 500_000 });

	it('restores the most recent active session and ends the others when they were last active', () => {
		const result = recoverJournal([older, newer], OPTIONS);

		expect(result.restored).toBe(newer);
		expect(result.entries).toEqual([{ ...older, endedAt: older.session.log.lastActiveAt }, newer]);
	});

	it('ends every active session when none is to be restored', () => {
		const result = recoverJournal([older, newer], { ...OPTIONS, restore: false });

		expect(result.restored).toBeNull();
		expect(result.entries.map((item) => item.endedAt)).toEqual([older.session.log.lastActiveAt, newer.session.log.lastActiveAt]);
	});

	it('leaves ended sessions as they are', () => {
		const ended = entry({ id: 'ended' }, T0 + 42);

		const result = recoverJournal([ended], OPTIONS);

		expect(result.restored).toBeNull();
		expect(result.entries).toEqual([ended]);
	});

	it('leaves another device\'s entries alone', () => {
		const other = entry(
			{ id: 'other', startedAt: T0 + 900_000 },
			null,
			'device-2'
		);

		const result = recoverJournal([other, older], OPTIONS);

		expect(result.restored).toBe(older);
		expect(result.entries).toEqual([other, older]);
	});
});
