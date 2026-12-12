import {
	describe,
	expect,
	it
} from 'vitest';
import {
	createTimer,
	endSession,
	pauseTimer,
	resetTimer,
	restoreSession,
	sessionStats,
	startTimer,
	isSessionActive
} from './timer';
import { buildCounts } from '../test/fakes';
import type { SessionBinding, TimerState } from '../types';

const MINUTE = 60_000;
const T0 = 1_000_000;
const NOTE: SessionBinding = { baselineWords: 100, path: 'Draft.md' };

/**
 * A session that started at T0.
 *
 * @returns The timer with the session selected and running.
 */
function recording(): TimerState {
	return startTimer(
		{ ...createTimer(), mode: 'session' },
		T0,
		NOTE
	);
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
	it('keeps its character baselines', () => {
		const characters = {
			characters: 1,
			charactersFormatted: 2,
			charactersFormattedNoSpaces: 3,
			charactersNoSpaces: 4
		};
		const stored = { binding: { ...NOTE, baselineCharacters: characters } };

		const result = restoreSession(JSON.parse(JSON.stringify(stored)));

		expect(result.binding?.baselineCharacters).toEqual(characters);
	});

	it('restores a session saved by 1.0.x with neither', () => {
		const result = restoreSession({ accumulatedMs: 5000, binding: NOTE });

		expect(result).toEqual({
			accumulatedMs: 5000,
			binding: NOTE,
			result: null,
			startedAt: null
		});
		expect('baselineCharacters' in (result.binding ?? {})).toBe(false);
	});

	it('keeps a baseline of null words, from a region missing at the start', () => {
		const result = restoreSession({ binding: { baselineWords: null, path: 'Draft.md' } });

		expect(result.binding).toEqual({ baselineWords: null, path: 'Draft.md' });
	});

	it.each([
		['not an object', 5],
		['missing a figure', { characters: 1 }],
		['negative', { ...buildCounts(1), characters: -1 }]
	])('drops character baselines that are %s', (_name, baselineCharacters) => {
		const result = restoreSession({ binding: { ...NOTE, baselineCharacters } });

		expect(result.binding).toEqual(NOTE);
	});
});
