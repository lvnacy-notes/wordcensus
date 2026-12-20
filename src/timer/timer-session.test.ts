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
import { buildBaselines } from '../test/fakes';
import {
	DEFAULT_COUNT_OPTIONS,
	type SessionBinding,
	type TimerState
} from '../types';
import { MALFORMED_BASELINES } from '../test/test-types';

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
			null,
			DEFAULT_COUNT_OPTIONS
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
			40,
			DEFAULT_COUNT_OPTIONS
		);

		expect(result.wordsWritten).toBeNull();
		expect(result.wordsPerMinute).toBeNull();
	});
});

describe('sessionStats with baselines for every choice', () => {
	const BASELINES = buildBaselines(100, { '11000': 600 });

	/**
	 * A session that started with `BASELINES`.
	 *
	 * @returns The timer with the session running.
	 */
	function withBaselines(): TimerState {
		return startTimer(
			{ ...createTimer(), mode: 'session' },
			T0,
			{ baselines: BASELINES, path: 'Draft.md' }
		);
	}

	it('measures against the baseline taken with the same choices', () => {
		const result = sessionStats(
			withBaselines(),
			T0 + MINUTE,
			640,
			{
				includeCodeBlocks: true,
				includeComments: false,
				includeEmbeds: false,
				includeFootnotes: true,
				includeInlineCode: false
			}
		);

		expect(result.wordsWritten).toBe(40);
	});

	it('reports no words or rate when the region was missing at the start', () => {
		const started = startTimer(
			{ ...createTimer(), mode: 'session' },
			T0,
			{ baselines: buildBaselines(null), path: 'Draft.md' }
		);

		const result = sessionStats(
			started,
			T0 + MINUTE,
			40,
			DEFAULT_COUNT_OPTIONS
		);

		expect(result.wordsWritten).toBeNull();
		expect(result.wordsPerMinute).toBeNull();
	});

	it('uses the one word baseline of a session saved by 1.0.x whatever the choices', () => {
		const started = startTimer(
			{ ...createTimer(), mode: 'session' },
			T0,
			NOTE
		);

		const result = sessionStats(
			started,
			T0 + MINUTE,
			130,
			{
				includeCodeBlocks: true,
				includeComments: false,
				includeEmbeds: true,
				includeFootnotes: false,
				includeInlineCode: false
			}
		);

		expect(result.wordsWritten).toBe(30);
	});
});

describe('restoring a session', () => {
	it('keeps its baselines for every choice', () => {
		const stored = { binding: { baselines: buildBaselines(100, { '11000': 600 }), path: 'Draft.md' } };

		const result = restoreSession(JSON.parse(JSON.stringify(stored)));

		expect(result.binding).toEqual(stored.binding);
	});

	it('keeps a null entry, from a region missing at the start', () => {
		const stored = { binding: { baselines: buildBaselines(null), path: 'Draft.md' } };

		const result = restoreSession(JSON.parse(JSON.stringify(stored)));

		expect(result.binding).toEqual(stored.binding);
	});

	it('restores a session saved by 1.0.x with its one word baseline', () => {
		const result = restoreSession({ accumulatedMs: 5000, binding: NOTE });

		expect(result).toEqual({
			accumulatedMs: 5000,
			binding: NOTE,
			result: null,
			startedAt: null
		});
		expect('baselines' in (result.binding ?? {})).toBe(false);
	});

	it('keeps a baseline of null words, from a region missing at the start', () => {
		const result = restoreSession({ binding: { baselineWords: null, path: 'Draft.md' } });

		expect(result.binding).toEqual({ baselineWords: null, path: 'Draft.md' });
	});

	it.each(Object.entries(MALFORMED_BASELINES))('drops baselines that are %s and falls back to the word baseline', (_name, baselines) => {
		const result = restoreSession({ binding: { ...NOTE, baselines } });

		expect(result.binding).toEqual(NOTE);
	});

	it('drops a binding with neither valid baselines nor a valid word baseline', () => {
		const result = restoreSession({ binding: { baselines: { '01000': null }, path: 'Draft.md' } });

		expect(result.binding).toBeNull();
	});
});