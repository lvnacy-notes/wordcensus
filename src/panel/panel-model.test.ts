/** @file Tests the panel model built for each timer mode. */
import {
	describe,
	expect,
	it
} from 'vitest';
import { buildPanelModel } from './panel-model';
import { buildSummary } from '../counting/summary';
import {
	createTimer,
	endSession,
	setCountdownDuration,
	startTimer,
	tickTimer
} from '../timer/timer';
import {
	buildBaselines,
	buildCounts,
	buildNoteCount,
	buildSettings
} from '../test/fakes';
import {
	DEFAULT_COUNT_OPTIONS,
	type NoteCount,
	type NoteInfo,
	type PanelInput,
	type TimerMode,
	type TimerState
} from '../types';

const DISPLAY = buildSettings();
const MINUTE = 60_000;
const T0 = 1_000_000;

/**
 * Builds a whole-note count of 120 words, with the given fields changed.
 *
 * @param overrides - Fields to change.
 * @returns The count.
 */
function buildCount(overrides: Partial<NoteCount> = {}): NoteCount {
	return buildNoteCount({ words: 120, ...overrides });
}

/**
 * Builds a note with its count.
 *
 * @param overrides - Fields of the count to change.
 * @param path - The note's path.
 * @returns The note.
 */
function buildNote(overrides: Partial<NoteCount> = {}, path = 'a.md'): NoteInfo {
	return {
		count: buildCount(overrides),
		path,
		selection: null,
		settings: DISPLAY,
		title: path.replace('.md', '')
	};
}

/**
 * Builds the panel input for a timer mode, with the given fields changed.
 *
 * @param mode - The selected timer mode.
 * @param overrides - Fields to change.
 * @returns The input.
 */
function buildInput(mode: TimerMode, overrides: Partial<PanelInput> = {}): PanelInput {
	return {
		active: buildNote(),
		bound: null,
		now: T0,
		settings: DISPLAY,
		timer: { ...createTimer(), mode },
		...overrides
	};
}

describe('buildPanelModel', () => {
	describe('summary', () => {
		it('shows the figures the active note\'s values in effect switch on', () => {
			const active = { ...buildNote(), settings: buildSettings({ showPages: true }) };

			const model = buildPanelModel(buildInput('stopwatch', { active }));

			expect(model.summary.headline).toBe('120 words · 1 page');
		});

		it('summarizes the active note', () => {
			const active = buildNote({
				mode: 'sentinel',
				pairs: 2,
				words: 40
			});

			const model = buildPanelModel(buildInput('stopwatch', { active }));

			expect(model.summary).toEqual(buildSummary(active.count, DISPLAY));
		});

		it('shows the active note\'s selection against its region, and leaves the region words row alone', () => {
			const active = { ...buildNote(), selection: buildCounts(12) };

			const model = buildPanelModel(buildInput('session', { active }));

			expect(model.summary.headline).toBe('12 of 120 words');
			expect(model.rows).toContainEqual({ label: 'Region words', value: '120' });
		});

		it('summarizes no note when none is open', () => {
			const model = buildPanelModel(buildInput('stopwatch', { active: null }));

			expect(model.summary).toEqual(buildSummary(null, DISPLAY));
		});
	});

	describe('stopwatch', () => {
		it('shows elapsed time on the hands and as a readout, with no wedge', () => {
			const timer = startTimer(createTimer(), T0);

			const model = buildPanelModel(buildInput('stopwatch', { now: T0 + 75_000, timer }));

			expect(model.clock).toEqual({ ms: 75_000, wedge: null });
			expect(model.rows).toEqual([{ label: 'Elapsed', value: '1:15' }]);
			expect(model.running).toBe(true);
		});
	});

	describe('countdown', () => {
		it('shows time remaining, the duration and the fraction left', () => {
			const idle = setCountdownDuration(createTimer(), 10 * MINUTE);
			const timer = startTimer({ ...idle, mode: 'countdown' }, T0);

			const model = buildPanelModel(buildInput('countdown', { now: T0 + 2 * MINUTE, timer }));

			expect(model.clock).toEqual({ ms: 8 * MINUTE, wedge: 0.8 });
			expect(model.rows).toEqual([{ label: 'Remaining', value: '8:00' }, { label: 'Duration', value: '10:00' }]);
			expect(model.durationMinutes).toBe(10);
		});

		it('lets the duration be edited only while stopped', () => {
			const stopped: TimerState = { ...createTimer(), mode: 'countdown' };
			const running = startTimer(stopped, T0);

			const whenStopped = buildPanelModel(buildInput('countdown', { timer: stopped }));
			const whenRunning = buildPanelModel(buildInput('countdown', { timer: running }));

			expect(whenStopped.durationEditable).toBe(true);
			expect(whenRunning.durationEditable).toBe(false);
		});

		it('disables Start once the countdown has finished', () => {
			const started = startTimer({ ...createTimer(), mode: 'countdown' }, T0);
			const end = T0 + started.countdown.durationMs;
			const finished = tickTimer(started, end);

			const model = buildPanelModel(buildInput('countdown', { now: end, timer: finished }));

			expect(model.startDisabled).toBe(true);
			expect(model.rows[0]?.value).toBe('0:00');
		});
	});

	describe('session', () => {
		it('shows words written, the rate and the bound note', () => {
			const bound = buildNote({ words: 220 }, 'novel.md');
			const timer = startTimer(
				{ ...createTimer(), mode: 'session' },
				T0,
				{ baselineWords: 120, path: 'novel.md' }
			);

			const model = buildPanelModel(buildInput('session', {
				bound,
				now: T0 + 2 * MINUTE,
				timer
			}));

			expect(model.rows).toEqual([
				{ label: 'Elapsed', value: '2:00' },
				{ label: 'Words written', value: '+100' },
				{ label: 'Words per minute', value: '50' },
				{ label: 'Region words', value: '120' },
				{ label: 'Note', value: 'novel' }
			]);
		});

		it('shows Words written against the baseline taken with the options in effect', () => {
			const timer = startTimer(
				{ ...createTimer(), mode: 'session' },
				T0,
				{ baselines: buildBaselines(1000, { '11000': 1500 }), path: 'novel.md' }
			);

			const model = buildPanelModel(buildInput('session', {
				active: buildNote({ words: 1100 }, 'novel.md'),
				bound: buildNote({ words: 1100 }, 'novel.md'),
				now: T0 + 2 * MINUTE,
				timer
			}));

			expect(model.rows).toContainEqual({ label: 'Words written', value: '+100' });
			expect(model.rows).toContainEqual({ label: 'Region words', value: '1100' });
		});

		it('moves Region words and not Words written when code blocks are included', () => {
			const timer = startTimer(
				{ ...createTimer(), mode: 'session' },
				T0,
				{ baselines: buildBaselines(1000, { '11000': 1500 }), path: 'novel.md' }
			);

			const note = { ...buildNote({ words: 1600 }, 'novel.md'), settings: buildSettings({ includeCodeBlocks: true }) };

			const model = buildPanelModel(buildInput('session', {
				active: note,
				bound: note,
				now: T0 + 2 * MINUTE,
				timer
			}));

			expect(model.rows).toContainEqual({ label: 'Words written', value: '+100' });
			expect(model.rows).toContainEqual({ label: 'Region words', value: '1600' });
		});

		it('counts Words written with the bound note\'s settings and Region words with the active note\'s', () => {
			const timer = startTimer(
				{ ...createTimer(), mode: 'session' },
				T0,
				{ baselines: buildBaselines(1000, { '11000': 1500 }), path: 'novel.md' }
			);
			const bound = { ...buildNote({ words: 1600 }, 'novel.md'), settings: buildSettings({ includeCodeBlocks: true }) };

			const model = buildPanelModel(buildInput('session', {
				active: buildNote({ words: 40 }, 'other.md'),
				bound,
				now: T0 + 2 * MINUTE,
				timer
			}));

			expect(model.rows).toContainEqual({ label: 'Words written', value: '+100' });
			expect(model.rows).toContainEqual({ label: 'Region words', value: '40' });
		});

		it('shows dashes for the figures of a session whose region was missing at the start', () => {
			const timer = startTimer(
				{ ...createTimer(), mode: 'session' },
				T0,
				{ baselines: buildBaselines(null), path: 'novel.md' }
			);

			const model = buildPanelModel(buildInput('session', {
				bound: buildNote({ words: 50 }, 'novel.md'),
				now: T0 + MINUTE,
				timer
			}));

			expect(model.rows).toContainEqual({ label: 'Words written', value: '—' });
			expect(model.rows).toContainEqual({ label: 'Words per minute', value: '—' });
		});

		it('rounds the rate to a whole number', () => {
			const bound = buildNote({ words: 200 }, 'novel.md');
			const timer = startTimer(
				{ ...createTimer(), mode: 'session' },
				T0,
				{ baselineWords: 100, path: 'novel.md' }
			);

			const model = buildPanelModel(buildInput('session', {
				bound,
				now: T0 + 3 * MINUTE,
				timer
			}));

			expect(model.rows[2]?.value).toBe('33');
		});

		it('shows no statistics for a session with no note', () => {
			const model = buildPanelModel(buildInput('session', { active: null }));

			expect(model.rows.map((row) => row.value)).toEqual([
				'0:00',
				'—',
				'—',
				'—',
				'Not bound'
			]);
		});

		it('shows the saved figures of a session that ended when its note was deleted', () => {
			const running = startTimer(
				{ ...createTimer(), mode: 'session' },
				T0,
				{ baselineWords: 100, path: 'drafts/novel.md' }
			);
			const timer = endSession(
				running,
				'drafts/novel.md',
				T0 + 2 * MINUTE,
				160,
				DEFAULT_COUNT_OPTIONS
			);

			const model = buildPanelModel(buildInput('session', {
				bound: null,
				now: T0 + 10 * MINUTE,
				timer
			}));

			expect(model.rows).toEqual([
				{ label: 'Elapsed', value: '2:00' },
				{ label: 'Words written', value: '+60' },
				{ label: 'Words per minute', value: '30' },
				{ label: 'Region words', value: '120' },
				{ label: 'Note', value: 'novel (deleted)' }
			]);
			expect(model.clock).toEqual({ ms: 2 * MINUTE, wedge: null });
			expect(model.running).toBe(false);
		});

		it('keeps Start disabled for an ended session until it is reset', () => {
			const running = startTimer(
				{ ...createTimer(), mode: 'session' },
				T0,
				{ baselineWords: 100, path: 'novel.md' }
			);
			const timer = endSession(
				running,
				'novel.md',
				T0 + MINUTE,
				null,
				DEFAULT_COUNT_OPTIONS
			);

			const model = buildPanelModel(buildInput('session', { bound: null, timer }));

			expect(model.startDisabled).toBe(true);
			expect(model.rows[1]).toEqual({ label: 'Words written', value: '—' });
		});

		it('shows no statistics, not a huge loss, while the bound note can\'t be read', () => {
			const timer = startTimer(
				{ ...createTimer(), mode: 'session' },
				T0,
				{ baselineWords: 5000, path: 'drafts/novel.md' }
			);

			const model = buildPanelModel(buildInput('session', {
				bound: null,
				now: T0 + 2 * MINUTE,
				timer
			}));

			expect(model.rows).toEqual([
				{ label: 'Elapsed', value: '2:00' },
				{ label: 'Words written', value: '—' },
				{ label: 'Words per minute', value: '—' },
				{ label: 'Region words', value: '120' },
				{ label: 'Note', value: 'novel' }
			]);
		});

		it('shows a negative word count and a rate of zero when text was removed', () => {
			const bound = buildNote({ words: 80 }, 'novel.md');
			const timer = startTimer(
				{ ...createTimer(), mode: 'session' },
				T0,
				{ baselineWords: 100, path: 'novel.md' }
			);

			const model = buildPanelModel(buildInput('session', {
				bound,
				now: T0 + MINUTE,
				timer
			}));

			expect(model.rows[1]?.value).toBe('-20');
			expect(model.rows[2]?.value).toBe('0');
		});
	});
});