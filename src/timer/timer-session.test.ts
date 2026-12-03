/** @file Tests how the timer treats a session's record and counting settings. */

import {
	describe,
	expect,
	it
} from 'vitest';
import {
	createTimer,
	endSession,
	freezeTimer,
	isSessionActive,
	pauseTimer,
	resetTimer,
	restoreSession,
	restoreTimer,
	sessionStats,
	splitSession,
	startTimer,
	withoutRecord
} from './timer';
import { createSessionLog, openSegment } from '../history/session-log';
import { buildCounts, buildSnapshot } from '../test/fakes';
import type {
	SessionBinding,
	SessionRun,
	TimerState
} from '../types';
import { DEFAULT_COUNTING } from '../test/test-types';

const MINUTE = 60_000;
const T0 = 1_000_000;
const NOTE: SessionBinding = { baselineWords: 100, path: 'Draft.md' };

/**
 * A recorded session that started at T0 in the active state.
 *
 * @returns The timer with the session selected and running.
 */
function recording(): TimerState {
	const started = startTimer(
		{ ...createTimer(), mode: 'session' },
		T0,
		NOTE
	);
	const log = openSegment(
		createSessionLog(
			{ id: 'session-1', wordsPerPage: 250 },
			T0,
			buildSnapshot(100)
		),
		T0,
		'active'
	);
	return {...started,session: {
		...started.session,
		counting: DEFAULT_COUNTING,
		log
	}};
}

/**
 * Adds up the time of a session's segments.
 *
 * @param session - The session.
 * @returns The milliseconds in closed segments.
 */
function segmentTime(session: SessionRun): number {
	return (session.log?.segments ?? []).reduce((total, segment) => total + (segment.endedAt ?? segment.startedAt) - segment.startedAt, 0);
}

describe('isSessionActive', () => {
	it('is false before the first start and after a reset', () => {
		expect(isSessionActive(createTimer().session)).toBe(false);
		expect(isSessionActive(resetTimer(recording()).session)).toBe(false);
	});

	it('is true while running and while paused', () => {
		expect(isSessionActive(recording().session)).toBe(true);
		expect(isSessionActive(pauseTimer(recording(), T0 + 1).session)).toBe(true);
	});

	it('is true for a paused session with no note', () => {
		const unbound = startTimer({ ...createTimer(), mode: 'session' }, T0);

		expect(isSessionActive(pauseTimer(unbound, T0 + 1).session)).toBe(true);
	});

	it('is false once the session has ended', () => {
		const ended = endSession(
			recording(),
			'Draft.md',
			T0 + MINUTE,
			null
		);

		expect(isSessionActive(ended.session)).toBe(false);
	});
});

describe('a recorded session', () => {
	it('closes its segment when paused', () => {
		const paused = pauseTimer(recording(), T0 + MINUTE);

		expect(paused.session.log?.segments).toMatchObject([{ endedAt: T0 + MINUTE, startedAt: T0 }]);
	});

	it('closes its segment when the timer is frozen', () => {
		const frozen = freezeTimer(recording(), T0 + MINUTE);

		expect(frozen.session.log?.segments).toMatchObject([{ endedAt: T0 + MINUTE }]);
		expect(frozen.session.log?.lastActiveAt).toBe(T0 + MINUTE);
	});

	it('keeps its record when the selected mode is paused and it is not the session', () => {
		const timer = recording();

		const result = pauseTimer({ ...timer, mode: 'stopwatch' }, T0 + MINUTE);

		expect(result.session).toBe(timer.session);
	});

	it('drops its record and counting settings when reset', () => {
		const reset = resetTimer(recording());

		expect(reset.session).toEqual({
			accumulatedMs: 0,
			binding: null,
			result: null,
			startedAt: null
		});
		expect('log' in reset.session).toBe(false);
	});

	it('drops its record when its note is deleted', () => {
		const ended = endSession(
			recording(),
			'Draft.md',
			T0 + MINUTE,
			130
		);

		expect('log' in ended.session).toBe(false);
		expect('counting' in ended.session).toBe(false);
	});

	it('can be stripped of its record while it carries on', () => {
		const result = withoutRecord(recording().session);

		expect('log' in result).toBe(false);
		expect(result.startedAt).toBe(T0);
		expect(result.counting).toEqual(DEFAULT_COUNTING);
	});
});

describe('splitSession', () => {
	it('closes the segment and opens the next in the new app state, without pausing', () => {
		const result = splitSession(
			recording().session,
			T0 + MINUTE,
			'background'
		);

		expect(result.startedAt).toBe(T0 + MINUTE);
		expect(result.accumulatedMs).toBe(MINUTE);
		expect(result.log?.segments).toMatchObject([{ appState: 'active',endedAt: T0 + MINUTE },{
			appState: 'background',
			endedAt: null,
			startedAt: T0 + MINUTE
		}]);
	});

	it('leaves a paused session alone', () => {
		const paused = pauseTimer(recording(), T0 + MINUTE).session;

		const result = splitSession(
			paused,
			T0 + 2 * MINUTE,
			'background'
		);

		expect(result).toBe(paused);
	});

	it('leaves an unrecorded session alone', () => {
		const unrecorded = withoutRecord(recording().session);

		const result = splitSession(
			unrecorded,
			T0 + MINUTE,
			'background'
		);

		expect(result).toBe(unrecorded);
	});

	it('keeps the segments adding up to the running time across splits and pauses', () => {
		let session = splitSession(
			recording().session,
			T0 + MINUTE,
			'unfocused'
		);
		session = splitSession(
			session,
			T0 + 3 * MINUTE,
			'background'
		);
		const paused = pauseTimer({
			...createTimer(),
			mode: 'session',
			session
		}, T0 + 7 * MINUTE);
		const resumed = startTimer(paused, T0 + 20 * MINUTE);
		const opened = openSegment(
			resumed.session.log ?? createSessionLog(
				{ id: 'missing', wordsPerPage: 1 },
				T0,
				null
			),
			T0 + 20 * MINUTE,
			'active'
		);

		const end = freezeTimer({ ...resumed, session: { ...resumed.session, log: opened } }, T0 + 21 * MINUTE).session;

		expect(end.accumulatedMs).toBe(8 * MINUTE);
		expect(segmentTime(end)).toBe(end.accumulatedMs);
	});
});

describe('sessionStats with a missing region at the start', () => {
	it('reports no words or rate', () => {
		const started = startTimer(
			{ ...createTimer(), mode: 'session' },
			T0,
			{ baselineWords: null, path: 'Draft.md' }
		);

		const result = sessionStats(
			started,
			T0 + MINUTE,
			40
		);

		expect(result.wordsWritten).toBeNull();
		expect(result.wordsPerMinute).toBeNull();
	});
});

describe('restoring a session', () => {
	it('keeps its counting settings and character baselines', () => {
		const characters = {
			characters: 1,
			charactersFormatted: 2,
			charactersFormattedNoSpaces: 3,
			charactersNoSpaces: 4
		};
		const stored = { binding: { ...NOTE, baselineCharacters: characters },counting: DEFAULT_COUNTING };

		const result = restoreSession(JSON.parse(JSON.stringify(stored)));

		expect(result.binding?.baselineCharacters).toEqual(characters);
		expect(result.counting).toEqual(DEFAULT_COUNTING);
	});

	it('restores a session saved by 1.0.x with neither', () => {
		const result = restoreSession({ accumulatedMs: 5000, binding: NOTE });

		expect(result).toEqual({
			accumulatedMs: 5000,
			binding: NOTE,
			result: null,
			startedAt: null
		});
		expect('counting' in result).toBe(false);
		expect('baselineCharacters' in (result.binding ?? {})).toBe(false);
	});

	it('keeps a baseline of null words, from a region missing at the start', () => {
		const result = restoreSession({ binding: { baselineWords: null, path: 'Draft.md' } });

		expect(result.binding).toEqual({ baselineWords: null, path: 'Draft.md' });
	});

	it.each([
		['not an object', 'strict'],
		['missing a field', { heading: '', includeCodeBlocks: false }],
		['holding the wrong types', { ...DEFAULT_COUNTING, includeEmbeds: 'no' }]
	])('uses the current settings when the saved counting settings are %s', (_name, counting) => {
		const result = restoreSession({ binding: NOTE, counting });

		expect('counting' in result).toBe(false);
	});

	it.each([
		['not an object', 5],
		['missing a figure', { characters: 1 }],
		['negative', { ...buildCounts(1), characters: -1 }]
	])('drops character baselines that are %s', (_name, baselineCharacters) => {
		const result = restoreSession({ binding: { ...NOTE, baselineCharacters } });

		expect(result.binding).toEqual(NOTE);
	});

	it('never takes a record from the saved timer', () => {
		const result = restoreTimer(JSON.parse(JSON.stringify(recording())));

		expect('log' in result.session).toBe(false);
	});
});
