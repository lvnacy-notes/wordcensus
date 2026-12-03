/**
 * Pure settings logic; imports nothing from Obsidian.
 *
 * Saved data is untrusted: it may be missing, hand-edited, from an older
 * version, or the wrong shape. `normalizeSettings` turns any value into a
 * complete, valid settings object and never throws.
 *
 * The saved file holds the settings as top-level fields and, only when "keep
 * timer state" is on, a `timer` field. `buildSaveData` writes the file and
 * `timerFromData` reads the timer back.
 */

import { DEFAULT_COUNT_OPTIONS } from '../counting/count';
import { isRecord } from '../guards';
import { DEFAULT_RETENTION, isRetention } from '../history/retention';
import {
	DEFAULT_COUNTDOWN_MS,
	MAX_COUNTDOWN_MS,
	MINUTE_MS,
	createTimer,
	freezeTimer,
	restoreTimer,
	setCountdownDuration,
	withoutRecord
} from '../timer/timer';
import type {
	ExportFiles,
	SavedData,
	TimerState,
	WordCensusSettings
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The words on a page when no valid number is saved. */
const DEFAULT_WORDS_PER_PAGE = 250;

/** The largest allowed number of words on a page. */
export const MAX_WORDS_PER_PAGE = 10_000;

/** The smallest allowed number of words on a page. */
export const MIN_WORDS_PER_PAGE = 1;

/** The settings used for any value that is missing or invalid. */
export const DEFAULT_SETTINGS: Readonly<WordCensusSettings> = Object.freeze({
	...DEFAULT_COUNT_OPTIONS,
	defaultCountdownMinutes: DEFAULT_COUNTDOWN_MS / MINUTE_MS,
	heading: '',
	historyRetention: DEFAULT_RETENTION,
	keepTimerState: false,
	lastExportedAt: null,
	lastExportFiles: Object.freeze({
		segments: false,
		sessions: false,
		sqlite: false
	}),
	lastExportFolder: '',
	recordSessionHistory: false,
	showStatusBar: true,
	wordsPerPage: DEFAULT_WORDS_PER_PAGE
});

/** The longest allowed default countdown, in minutes. */
export const MAX_COUNTDOWN_MINUTES = MAX_COUNTDOWN_MS / MINUTE_MS;

/** The shortest allowed default countdown, in minutes. */
export const MIN_COUNTDOWN_MINUTES = 1;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Reads a boolean from an unknown value.
 *
 * @param value - The value to read.
 * @param fallback - The result when `value` is not a boolean.
 * @returns `value` if it is a boolean, otherwise `fallback`.
 */
function booleanOr(value: unknown, fallback: boolean): boolean {
	return typeof value === 'boolean' ? value : fallback;
}

/**
 * Builds the data to save. The timer is included, frozen so that anything
 * running is saved paused, only when the user has chosen to keep it. Turning
 * that setting off drops any previously saved timer on the next save. A
 * session's record is never saved here.
 *
 * @param settings - The current settings.
 * @param timer - The current timer.
 * @param now - The current time in milliseconds.
 * @returns The data to persist.
 */
export function buildSaveData(
	settings: WordCensusSettings,
	timer: TimerState,
	now: number
): SavedData {
	if (!settings.keepTimerState) {
		return { ...settings };
	}
	const frozen = freezeTimer(timer, now);
	return { ...settings, timer: { ...frozen, session: withoutRecord(frozen.session) } };
}

/**
 * Reads a whole number within a range from an unknown value.
 *
 * @param value - The value to read.
 * @param fallback - The result when `value` is not a finite number.
 * @param min - The smallest allowed result.
 * @param max - The largest allowed result.
 * @returns `value` rounded and clamped, otherwise `fallback`.
 */
function clampedInteger(
	value: unknown,
	fallback: number,
	min: number,
	max: number
): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		return fallback;
	}
	return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Creates a new timer whose countdown has the length chosen in settings.
 *
 * @param settings - The current settings.
 * @returns The new timer.
 */
function freshTimer(settings: WordCensusSettings): TimerState {
	return setCountdownDuration(createTimer(), settings.defaultCountdownMinutes * MINUTE_MS);
}

/**
 * Turns saved data of unknown shape into valid settings. A field with the
 * wrong type falls back to its default, the countdown length is rounded and
 * clamped, the heading is trimmed, and unknown fields are dropped.
 *
 * @param raw - The saved data, of any shape.
 * @returns A new settings object; never the defaults themselves.
 */
export function normalizeSettings(raw: unknown): WordCensusSettings {
	const stored = isRecord(raw) ? raw : {};
	const exportedAt = stored.lastExportedAt;
	return {
		defaultCountdownMinutes: clampedInteger(
			stored.defaultCountdownMinutes,
			DEFAULT_SETTINGS.defaultCountdownMinutes,
			MIN_COUNTDOWN_MINUTES,
			MAX_COUNTDOWN_MINUTES
		),
		heading: typeof stored.heading === 'string' ? stored.heading.trim() : DEFAULT_SETTINGS.heading,
		historyRetention: isRetention(stored.historyRetention) ? stored.historyRetention : DEFAULT_SETTINGS.historyRetention,
		includeCodeBlocks: booleanOr(stored.includeCodeBlocks, DEFAULT_SETTINGS.includeCodeBlocks),
		includeEmbeds: booleanOr(stored.includeEmbeds, DEFAULT_SETTINGS.includeEmbeds),
		includeFootnotes: booleanOr(stored.includeFootnotes, DEFAULT_SETTINGS.includeFootnotes),
		keepTimerState: booleanOr(stored.keepTimerState, DEFAULT_SETTINGS.keepTimerState),
		lastExportedAt: typeof exportedAt === 'number' && Number.isFinite(exportedAt) && exportedAt >= 0
			? exportedAt
			: DEFAULT_SETTINGS.lastExportedAt,
		lastExportFiles: normalizeExportFiles(stored.lastExportFiles),
		lastExportFolder: typeof stored.lastExportFolder === 'string' ? stored.lastExportFolder : DEFAULT_SETTINGS.lastExportFolder,
		recordSessionHistory: booleanOr(stored.recordSessionHistory, DEFAULT_SETTINGS.recordSessionHistory),
		showStatusBar: booleanOr(stored.showStatusBar, DEFAULT_SETTINGS.showStatusBar),
		wordsPerPage: clampedInteger(
			stored.wordsPerPage,
			DEFAULT_SETTINGS.wordsPerPage,
			MIN_WORDS_PER_PAGE,
			MAX_WORDS_PER_PAGE
		)
	};
}

/**
 * Reads the choice of export files from saved data.
 *
 * @param value - The saved choice, of any shape.
 * @returns A new choice, with `false` for anything that is not a boolean.
 */
function normalizeExportFiles(value: unknown): ExportFiles {
	const stored = isRecord(value) ? value : {};
	const defaults = DEFAULT_SETTINGS.lastExportFiles;
	return {
		segments: booleanOr(stored.segments, defaults.segments),
		sessions: booleanOr(stored.sessions, defaults.sessions),
		sqlite: booleanOr(stored.sqlite, defaults.sqlite)
	};
}

/**
 * Gets the timer to start with: a new one when the user is not keeping timer
 * state or nothing usable was saved, otherwise the saved one, brought back
 * paused and normalized.
 *
 * @param raw - The saved data, of any shape.
 * @param settings - The normalized settings.
 * @returns The starting timer.
 */
export function timerFromData(raw: unknown, settings: WordCensusSettings): TimerState {
	const stored = isRecord(raw) ? raw.timer : undefined;
	if (!settings.keepTimerState || !isRecord(stored)) {
		return freshTimer(settings);
	}
	return restoreTimer(stored);
}