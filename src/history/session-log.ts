/**
 * @file A recorded session's segments, stored figures and marker flags. Every
 * function returns a new record, or the same one when nothing changes. Imports
 * nothing from Obsidian.
 */

import type {
	AppState,
	RegionSnapshot,
	SessionFlags,
	SessionLog,
	SessionLogSeed
} from '../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Closes the open segment with the latest counts. A segment with no time in it
 * is dropped.
 *
 * @param log - The record.
 * @param now - The current time in milliseconds.
 * @returns The new record, or `log` itself when no segment is open.
 */
export function closeSegment(log: SessionLog, now: number): SessionLog {
	const open = log.segments[log.segments.length - 1];
	if (open?.endedAt !== null) {
		return log;
	}
	const earlier = log.segments.slice(0, -1);
	const segments = now > open.startedAt
		? [...earlier,{
			...open,
			endCounts: log.latest?.counts ?? null,
			endedAt: now
		}]
		: earlier;
	return markActive({ ...log, segments }, now);
}

/**
 * Creates the record of a session that is starting.
 *
 * @param seed - The record's id and words per page.
 * @param now - The current time in milliseconds.
 * @param snapshot - The note's figures now, or `null` when there are none.
 * @returns The record, with no segments yet.
 */
export function createSessionLog(
	seed: SessionLogSeed,
	now: number,
	snapshot: RegionSnapshot | null
): SessionLog {
	return {
		baseline: snapshot,
		flags: { markersAdded: false, markersRemoved: false },
		id: seed.id,
		lastActiveAt: now,
		latest: snapshot,
		segments: [],
		startedAt: now,
		startMarkers: snapshot?.markers ?? null,
		wordsPerPage: seed.wordsPerPage
	};
}

/**
 * Names why a session is flagged.
 *
 * @param flags - The session's flags.
 * @returns `markers_added`, `markers_removed`, both joined by a comma, or `null` for an unflagged session.
 */
export function flagReason(flags: SessionFlags): string | null {
	const reasons = [flags.markersAdded ? 'markers_added' : '', flags.markersRemoved ? 'markers_removed' : ''].filter((reason) => reason !== '');
	return reasons.length > 0 ? reasons.join(',') : null;
}

/**
 * Records that the session was running at `now`, and checks its markers.
 *
 * @param log - The record.
 * @param now - The current time in milliseconds.
 * @returns The new record. Its last active time never moves backwards.
 */
export function markActive(log: SessionLog, now: number): SessionLog {
	return reviewMarkers({ ...log, lastActiveAt: Math.max(log.lastActiveAt, now) });
}

/**
 * Stores the note's latest figures. The first figures read also give the
 * starting markers, when none were read at the start.
 *
 * @param log - The record.
 * @param snapshot - The figures, or `null` when there is nothing new.
 * @returns The new record, or `log` itself when `snapshot` is `null`.
 */
export function observe(log: SessionLog, snapshot: RegionSnapshot | null): SessionLog {
	if (snapshot === null) {
		return log;
	}
	return {
		...log,
		latest: snapshot,
		startMarkers: log.startMarkers ?? snapshot.markers
	};
}

/**
 * Opens a segment with the latest counts.
 *
 * @param log - The record, with no segment open.
 * @param now - The current time in milliseconds.
 * @param appState - The app state the segment runs in.
 * @returns The new record.
 */
export function openSegment(
	log: SessionLog,
	now: number,
	appState: AppState
): SessionLog {
	return markActive({...log, segments: [...log.segments,{
		appState,
		endCounts: null,
		endedAt: null,
		startCounts: log.latest?.counts ?? null,
		startedAt: now
	}]}, now);
}

/**
 * Compares markers with those at the start and flags any that were added or
 * removed. Start and end markers are compared separately, and a flag once set
 * stays.
 *
 * @param log - The record.
 * @param snapshot - The figures holding the markers to compare. Defaults to the latest stored.
 * @returns The new record, or `log` itself when no flag changes.
 */
export function reviewMarkers(log: SessionLog, snapshot: RegionSnapshot | null = log.latest): SessionLog {
	const before = log.startMarkers;
	const after = snapshot?.markers;
	if (before === null || after === undefined) {
		return log;
	}
	const markersAdded = log.flags.markersAdded || after.starts > before.starts || after.ends > before.ends;
	const markersRemoved = log.flags.markersRemoved || after.starts < before.starts || after.ends < before.ends;
	if (markersAdded === log.flags.markersAdded && markersRemoved === log.flags.markersRemoved) {
		return log;
	}
	return { ...log, flags: { markersAdded, markersRemoved } };
}
