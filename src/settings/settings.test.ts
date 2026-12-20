/** @file Tests settings normalization and the saved form of the settings and timer. */
import {
	describe,
	expect,
	it
} from 'vitest';
import {
	buildSaveData,
	normalizeSettings,
	timerFromData,
	usesCharacterChoices
} from './settings';
import { buildBaselines, buildSettings } from '../test/fakes';
import { createTimer, startTimer } from '../timer/timer';
import {
	DEFAULT_SETTINGS,
	MAX_COUNTDOWN_MINUTES,
	MIN_COUNTDOWN_MINUTES
} from '../types';
import { MALFORMED_SETTINGS } from '../test/test-types';

const MINUTE = 60 * 1000;
const T0 = 1_000_000;

describe('buildSaveData', () => {
	it('saves the settings without a timer when keeping timer state is off', () => {
		const settings = buildSettings({ keepTimerState: false });
		const timer = startTimer(createTimer(), T0);

		const result = buildSaveData(
			settings,
			timer,
			T0 + 5000
		);

		expect('timer' in result).toBe(false);
		expect(result).toEqual(settings);
	});

	it('saves the timer paused, with its running time folded in, when keeping timer state is on', () => {
		const settings = buildSettings({ keepTimerState: true });
		const timer = startTimer(createTimer(), T0);

		const result = buildSaveData(
			settings,
			timer,
			T0 + 5000
		);

		expect(result.timer?.stopwatch).toEqual({ accumulatedMs: 5000, startedAt: null });
		expect(result.keepTimerState).toBe(true);
	});
});

describe('normalizeSettings', () => {
	it('returns the defaults when there is no saved data', () => {
		const raw = undefined;

		const result = normalizeSettings(raw);

		expect(result).toEqual(DEFAULT_SETTINGS);
	});

	it('returns a new object, so a caller cannot mutate the defaults', () => {
		const raw = undefined;

		const result = normalizeSettings(raw);

		expect(result === DEFAULT_SETTINGS).toBe(false);
	});

	it('keeps valid saved values', () => {
		const settings = buildSettings({
			charactersPerPage: 1800,
			defaultCountdownMinutes: 45,
			heading: 'Draft',
			includeCodeBlocks: true,
			includeComments: true,
			includeEmbeds: true,
			includeFootnotes: false,
			includeFormattingInCharacterCount: true,
			includeInlineCode: true,
			includeSpacesInCharacterCount: true,
			keepTimerState: true,
			pageUnit: 'characters',
			showCharacters: true,
			showPages: true,
			showStatusBar: false,
			wordsPerPage: 300
		});

		const result = normalizeSettings(JSON.parse(JSON.stringify(settings)));

		expect(result).toEqual(settings);
	});

	it('falls back to the default for every field of the wrong type', () => {
		const raw = MALFORMED_SETTINGS;

		const result = normalizeSettings(raw);

		expect(result).toEqual(DEFAULT_SETTINGS);
	});

	it.each([
		['includeFormattingInCharacterCount'],
		['includeSpacesInCharacterCount'],
		['showCharacters'],
		['showPages']
	] as const)('turns %s off for data saved without it', (field) => {
		const raw = { heading: 'Draft', includeCodeBlocks: true };

		const result = normalizeSettings(raw);

		expect(result[field]).toBe(false);
	});

	it('keeps the whitespace settings', () => {
		const result = normalizeSettings({ revealWhitespace: true, whitespaceRevealScope: 'note' });

		expect(result).toMatchObject({ revealWhitespace: true, whitespaceRevealScope: 'note' });
	});

	it('trims whitespace around the heading', () => {
		const raw = { heading: '  Chapter 3  ' };

		const result = normalizeSettings(raw);

		expect(result.heading).toBe('Chapter 3');
	});

	it.each([['wordsPerPage', 250],['charactersPerPage', 1500]] as const)('uses the default %s when there is none', (field, expected) => {
		const raw = {};

		const result = normalizeSettings(raw);

		expect(result[field]).toBe(expected);
	});

	it.each([['wordsPerPage'],['charactersPerPage']] as const)('raises %s below 1 to 1', (field) => {
		const raw = { [field]: 0 };

		const result = normalizeSettings(raw);

		expect(result[field]).toBe(1);
	});

	it.each([['wordsPerPage'],['charactersPerPage']] as const)('raises a negative %s to 1', (field) => {
		const raw = { [field]: -40 };

		const result = normalizeSettings(raw);

		expect(result[field]).toBe(1);
	});

	it.each([['wordsPerPage'],['charactersPerPage']] as const)('rounds a fractional %s to a whole number', (field) => {
		const raw = { [field]: 12.6 };

		const result = normalizeSettings(raw);

		expect(result[field]).toBe(13);
	});

	it.each([['wordsPerPage'],['charactersPerPage']] as const)('keeps a large %s as entered', (field) => {
		const raw = { [field]: 5_000_000 };

		const result = normalizeSettings(raw);

		expect(result[field]).toBe(5_000_000);
	});

	it.each([
		[
			'wordsPerPage',
			'many',
			250
		],
		[
			'wordsPerPage',
			Infinity,
			250
		],
		[
			'wordsPerPage',
			NaN,
			250
		],
		[
			'charactersPerPage',
			null,
			1500
		],
		[
			'charactersPerPage',
			-Infinity,
			1500
		]
	] as const)('uses the default for a %s of %s', (field, value, expected) => {
		const raw = { [field]: value };

		const result = normalizeSettings(raw);

		expect(result[field]).toBe(expected);
	});

	it.each([['words'],['characters']] as const)('keeps a page unit of %s', (unit) => {
		const raw = { pageUnit: unit };

		const result = normalizeSettings(raw);

		expect(result.pageUnit).toBe(unit);
	});

	it.each([
		['pages'],
		[3],
		[null]
	])('turns an unknown page unit of %s into words', (unit) => {
		const raw = { pageUnit: unit };

		const result = normalizeSettings(raw);

		expect(result.pageUnit).toBe('words');
	});

	it('keeps each unit\'s page size when the unit is switched', () => {
		const stored = buildSettings({
			charactersPerPage: 1800,
			pageUnit: 'characters',
			wordsPerPage: 300
		});

		const switched = normalizeSettings({ ...stored, pageUnit: 'words' });

		expect(switched).toMatchObject({
			charactersPerPage: 1800,
			pageUnit: 'words',
			wordsPerPage: 300
		});
	});

	it('rounds a fractional countdown length', () => {
		const raw = { defaultCountdownMinutes: 12.6 };

		const result = normalizeSettings(raw);

		expect(result.defaultCountdownMinutes).toBe(13);
	});

	it('clamps a countdown length above the maximum', () => {
		const raw = { defaultCountdownMinutes: MAX_COUNTDOWN_MINUTES * 10 };

		const result = normalizeSettings(raw);

		expect(result.defaultCountdownMinutes).toBe(MAX_COUNTDOWN_MINUTES);
	});

	it('clamps a countdown length below the minimum', () => {
		const raw = { defaultCountdownMinutes: -5 };

		const result = normalizeSettings(raw);

		expect(result.defaultCountdownMinutes).toBe(MIN_COUNTDOWN_MINUTES);
	});

	it('falls back to the default for a countdown length that is not finite', () => {
		const raw = { defaultCountdownMinutes: Number.POSITIVE_INFINITY };

		const result = normalizeSettings(raw);

		expect(result.defaultCountdownMinutes).toBe(DEFAULT_SETTINGS.defaultCountdownMinutes);
	});

	it('drops unknown fields left over from an older version', () => {
		const raw = { ...DEFAULT_SETTINGS, legacyTheme: 'dark' };

		const result = normalizeSettings(raw);

		expect(result).toEqual(DEFAULT_SETTINGS);
	});
});

describe('timerFromData', () => {
	it('starts a new timer, ignoring a saved one, when keeping timer state is off', () => {
		const settings = buildSettings({ keepTimerState: false });
		const raw = { timer: { stopwatch: { accumulatedMs: 5000, startedAt: null } } };

		const result = timerFromData(raw, settings);

		expect(result.stopwatch.accumulatedMs).toBe(0);
	});

	it('gives a new timer the countdown length from settings', () => {
		const settings = buildSettings({ defaultCountdownMinutes: 10 });
		const raw = undefined;

		const result = timerFromData(raw, settings);

		expect(result.countdown.durationMs).toBe(10 * MINUTE);
	});

	it('starts a new timer when keeping timer state is on but nothing was saved', () => {
		const settings = buildSettings({ keepTimerState: true, defaultCountdownMinutes: 10 });
		const raw = {};

		const result = timerFromData(raw, settings);

		expect(result.stopwatch.accumulatedMs).toBe(0);
		expect(result.countdown.durationMs).toBe(10 * MINUTE);
	});

	it('restores a session saved by 1.0.x, with its one word baseline', () => {
		const settings = buildSettings({ keepTimerState: true });
		const raw = { timer: { mode: 'session', session: { accumulatedMs: 9000, binding: { baselineWords: 120, path: 'Draft.md' } } } };

		const result = timerFromData(raw, settings);

		expect(result.session.binding).toEqual({ baselineWords: 120, path: 'Draft.md' });
		expect(result.session.accumulatedMs).toBe(9000);
	});

	it('restores a saved session with its baselines for every choice', () => {
		const settings = buildSettings({ keepTimerState: true });
		const baselines = buildBaselines(120, { '11000': 700 });
		const raw: unknown = JSON.parse(JSON.stringify({ timer: { mode: 'session', session: { binding: { baselines, path: 'Draft.md' } } } }));

		const result = timerFromData(raw, settings);

		expect(result.session.binding).toEqual({ baselines, path: 'Draft.md' });
	});

	it('restores the saved timer, paused, when keeping timer state is on', () => {
		const settings = buildSettings({ keepTimerState: true });
		const raw = { timer: { stopwatch: { accumulatedMs: 5000, startedAt: T0 } } };

		const result = timerFromData(raw, settings);

		expect(result.stopwatch).toEqual({ accumulatedMs: 5000, startedAt: null });
	});
});

describe('usesCharacterChoices', () => {
	it('is true when the character count is shown', () => {
		const settings = buildSettings({ showCharacters: true });

		expect(usesCharacterChoices(settings)).toBe(true);
	});

	it('is true when a page is measured in characters', () => {
		const settings = buildSettings({ pageUnit: 'characters' });

		expect(usesCharacterChoices(settings)).toBe(true);
	});

	it('is false with characters hidden and pages measured in words', () => {
		const settings = buildSettings({ showPages: true });

		expect(usesCharacterChoices(settings)).toBe(false);
	});
});
