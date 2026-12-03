/** @file Tests a session record's segments, stored figures and marker flags. */

import {
	describe,
	expect,
	it
} from 'vitest';
import {
	closeSegment,
	createSessionLog,
	flagReason,
	markActive,
	observe,
	openSegment,
	reviewMarkers
} from './session-log';
import { buildSnapshot } from '../test/fakes';
import type { RegionMarkers, SessionLog } from '../types';

const T0 = 1_000_000;
const SEED = { id: 'session-1', wordsPerPage: 250 };

/**
 * Creates a record that started at T0 with the note's region between markers.
 *
 * @param markers - The markers in effect at the start.
 * @returns The record.
 */
function startedWith(markers: RegionMarkers): SessionLog {
	return createSessionLog(
		SEED,
		T0,
		buildSnapshot(10, { markers, mode: 'sentinel' })
	);
}

/**
 * Gets the flag reason after the note's markers change and counts are stored.
 *
 * @param before - The markers at the start.
 * @param after - The markers now.
 * @returns The flag reason.
 */
function reasonAfter(before: RegionMarkers, after: RegionMarkers): string | null {
	const changed = observe(startedWith(before), buildSnapshot(10, { markers: after }));
	return flagReason(reviewMarkers(changed).flags);
}

describe('createSessionLog', () => {
	it('keeps the starting figures as both the baseline and the latest', () => {
		const snapshot = buildSnapshot(10);

		const log = createSessionLog(
			SEED,
			T0,
			snapshot
		);

		expect(log).toEqual({
			baseline: snapshot,
			flags: { markersAdded: false, markersRemoved: false },
			id: 'session-1',
			lastActiveAt: T0,
			latest: snapshot,
			segments: [],
			startedAt: T0,
			startMarkers: snapshot.markers,
			wordsPerPage: 250
		});
	});

	it('has no figures for a session with no note', () => {
		const log = createSessionLog(
			SEED,
			T0,
			null
		);

		expect(log.baseline).toBeNull();
		expect(log.latest).toBeNull();
		expect(log.startMarkers).toBeNull();
	});
});

describe('segments', () => {
	it('opens with the latest counts and closes with the counts at the end', () => {
		const opened = openSegment(
			createSessionLog(
				SEED,
				T0,
				buildSnapshot(10)
			),
			T0,
			'active'
		);

		const closed = closeSegment(observe(opened, buildSnapshot(14)), T0 + 5000);

		expect(closed.segments).toEqual([{
			appState: 'active',
			endCounts: buildSnapshot(14).counts,
			endedAt: T0 + 5000,
			startCounts: buildSnapshot(10).counts,
			startedAt: T0
		}]);
		expect(closed.lastActiveAt).toBe(T0 + 5000);
	});

	it('has null counts at a boundary where the region is missing', () => {
		const opened = openSegment(
			createSessionLog(
				SEED,
				T0,
				buildSnapshot(null)
			),
			T0,
			'unfocused'
		);

		const closed = closeSegment(opened, T0 + 1000);

		expect(closed.segments[0]?.startCounts).toBeNull();
		expect(closed.segments[0]?.endCounts).toBeNull();
	});

	it('drops a segment with no time in it', () => {
		const opened = openSegment(
			createSessionLog(
				SEED,
				T0,
				null
			),
			T0,
			'active'
		);

		const closed = closeSegment(opened, T0);

		expect(closed.segments).toEqual([]);
	});

	it('drops a segment that the clock moving backwards would make negative', () => {
		const opened = openSegment(
			createSessionLog(
				SEED,
				T0,
				null
			),
			T0,
			'active'
		);

		const closed = closeSegment(opened, T0 - 5000);

		expect(closed.segments).toEqual([]);
		expect(closed.lastActiveAt).toBe(T0);
	});

	it('changes nothing when no segment is open', () => {
		const log = createSessionLog(
			SEED,
			T0,
			null
		);

		expect(closeSegment(log, T0 + 1000)).toBe(log);
	});
});

describe('observe', () => {
	it('keeps the last figures when there is nothing new to store', () => {
		const log = createSessionLog(
			SEED,
			T0,
			buildSnapshot(10)
		);

		expect(observe(log, null)).toBe(log);
	});

	it('stores a missing region as null counts', () => {
		const log = observe(createSessionLog(
			SEED,
			T0,
			buildSnapshot(10)
		), buildSnapshot(null));

		expect(log.latest?.counts).toBeNull();
		expect(log.baseline?.counts?.words).toBe(10);
	});

	it('takes the first figures read as the starting markers when none were read at the start', () => {
		const markers = { ends: 1, starts: 1 };

		const log = observe(createSessionLog(
			SEED,
			T0,
			null
		), buildSnapshot(10, { markers }));

		expect(log.startMarkers).toEqual(markers);
		expect(log.baseline).toBeNull();
	});
});

describe('markActive', () => {
	it('moves the last active time forward and never back', () => {
		const log = markActive(createSessionLog(
			SEED,
			T0,
			null
		), T0 + 60_000);

		expect(markActive(log, T0).lastActiveAt).toBe(T0 + 60_000);
	});
});

describe('marker flags', () => {
	const NONE = { ends: 0, starts: 0 };
	const OPEN = { ends: 0, starts: 1 };
	const PAIR = { ends: 1, starts: 1 };

	it.each<[
		string,
		RegionMarkers,
		RegionMarkers,
string | null
	]>([
		[
			'unchanged markers',
			PAIR,
			PAIR,
			null
		],
		[
			'a new region',
			NONE,
			PAIR,
			'markers_added'
		],
		[
			'an end marker added to an open region',
			OPEN,
			PAIR,
			'markers_added'
		],
		[
			'a region removed',
			PAIR,
			NONE,
			'markers_removed'
		],
		[
			'an end marker removed',
			PAIR,
			OPEN,
			'markers_removed'
		],
		[
			'one more start and one fewer end',
			{ ends: 2, starts: 2 },
			{ ends: 1, starts: 3 },
			'markers_added,markers_removed'
		]
	])('reports %s', (
		_name,
		before,
		after,
		reason
	) => {
		expect(reasonAfter(before, after)).toBe(reason);
	});

	it('keeps a reason after the markers are put back', () => {
		const removed = reviewMarkers(observe(startedWith(PAIR), buildSnapshot(10, { markers: NONE })));

		const restored = reviewMarkers(observe(removed, buildSnapshot(10, { markers: PAIR })));

		expect(flagReason(restored.flags)).toBe('markers_removed');
	});

	it('sets no flag for a change undone before any counts are stored', () => {
		const changed = observe(startedWith(PAIR), buildSnapshot(10, { markers: NONE }));

		const restored = reviewMarkers(observe(changed, buildSnapshot(10, { markers: PAIR })));

		expect(flagReason(restored.flags)).toBeNull();
	});

	it.each<[string, (log: SessionLog) => SessionLog]>([['a segment opens', (log) => openSegment(
		log,
		T0 + 1,
		'active'
	)],['the session is marked active', (log) => markActive(log, T0 + 1)]])('is checked when %s', (_name, store) => {
		const changed = observe(startedWith(PAIR), buildSnapshot(10, { markers: NONE }));

		expect(flagReason(store(changed).flags)).toBe('markers_removed');
	});

	it('is checked when a segment closes', () => {
		const opened = openSegment(
			startedWith(PAIR),
			T0,
			'active'
		);

		const closed = closeSegment(observe(opened, buildSnapshot(10, { markers: NONE })), T0 + 1);

		expect(flagReason(closed.flags)).toBe('markers_removed');
	});
});
