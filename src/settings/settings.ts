/**
 * @file Pure defaults, normalization and saved form of the settings and timer.
 */
import { isRecord } from '../guards';
import {
	createTimer,
	freezeTimer,
	restoreTimer,
	setCountdownDuration
} from '../timer/timer';
import {
	DEFAULT_SETTINGS,
	MAX_COUNTDOWN_MINUTES,
	MIN_COUNTDOWN_MINUTES,
	MINUTE_MS,
	type DisplayOptions,
	type PageUnit,
	type SavedData,
	type TimerState,
	type WhitespaceRevealScope,
	type WordCensusSettings
} from '../types';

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
 * Builds the data to save, with the timer, saved paused, only when the user has
 * chosen to keep it.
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
	return settings.keepTimerState
		? { ...settings, timer: freezeTimer(timer, now) }
		: { ...settings };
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
 * Turns saved data of any shape into complete, valid settings without throwing,
 * using the default for a missing or invalid field and dropping unknown ones.
 *
 * @param raw - The saved data, of any shape.
 * @returns A new settings object; never the defaults themselves.
 */
export function normalizeSettings(raw: unknown): WordCensusSettings {
	const stored = isRecord(raw) ? raw : {};
	const minutes = stored.defaultCountdownMinutes;
	const validMinutes = typeof minutes === 'number' && Number.isFinite(minutes);
	return {
		charactersPerPage: pageSizeOr(stored.charactersPerPage, DEFAULT_SETTINGS.charactersPerPage),
		defaultCountdownMinutes: validMinutes
			? Math.min(MAX_COUNTDOWN_MINUTES, Math.max(MIN_COUNTDOWN_MINUTES, Math.round(minutes)))
			: DEFAULT_SETTINGS.defaultCountdownMinutes,
		heading: typeof stored.heading === 'string' ? stored.heading.trim() : DEFAULT_SETTINGS.heading,
		includeCodeBlocks: booleanOr(stored.includeCodeBlocks, DEFAULT_SETTINGS.includeCodeBlocks),
		includeComments: booleanOr(stored.includeComments, DEFAULT_SETTINGS.includeComments),
		includeEmbeds: booleanOr(stored.includeEmbeds, DEFAULT_SETTINGS.includeEmbeds),
		includeFootnotes: booleanOr(stored.includeFootnotes, DEFAULT_SETTINGS.includeFootnotes),
		includeFormattingInCharacterCount: booleanOr(stored.includeFormattingInCharacterCount, DEFAULT_SETTINGS.includeFormattingInCharacterCount),
		includeInlineCode: booleanOr(stored.includeInlineCode, DEFAULT_SETTINGS.includeInlineCode),
		includeSpacesInCharacterCount: booleanOr(stored.includeSpacesInCharacterCount, DEFAULT_SETTINGS.includeSpacesInCharacterCount),
		keepTimerState: booleanOr(stored.keepTimerState, DEFAULT_SETTINGS.keepTimerState),
		pageUnit: pageUnitOr(stored.pageUnit, DEFAULT_SETTINGS.pageUnit),
		revealWhitespace: booleanOr(stored.revealWhitespace, DEFAULT_SETTINGS.revealWhitespace),
		showCharacters: booleanOr(stored.showCharacters, DEFAULT_SETTINGS.showCharacters),
		showPages: booleanOr(stored.showPages, DEFAULT_SETTINGS.showPages),
		showStatusBar: booleanOr(stored.showStatusBar, DEFAULT_SETTINGS.showStatusBar),
		whitespaceRevealScope: revealScopeOr(stored.whitespaceRevealScope, DEFAULT_SETTINGS.whitespaceRevealScope),
		wordsPerPage: pageSizeOr(stored.wordsPerPage, DEFAULT_SETTINGS.wordsPerPage)
	};
}

/**
 * Reads a page size from an unknown value.
 *
 * @param value - The value to read.
 * @param fallback - The result when `value` is not a finite number.
 * @returns `value` rounded to a whole number of at least 1, with no upper limit, otherwise `fallback`.
 */
function pageSizeOr(value: unknown, fallback: number): number {
	return typeof value === 'number' && Number.isFinite(value)
		? Math.max(1, Math.round(value))
		: fallback;
}

/**
 * Reads what a page is measured in from an unknown value.
 *
 * @param value - The value to read.
 * @param fallback - The result when `value` is not a known unit.
 * @returns `value` if it is `words` or `characters`, otherwise `fallback`.
 */
function pageUnitOr(value: unknown, fallback: PageUnit): PageUnit {
	return value === 'words' || value === 'characters' ? value : fallback;
}

/**
 * Reads where whitespace is revealed from an unknown value.
 *
 * @param value - The value to read.
 * @param fallback - The result when `value` is not a known scope.
 * @returns `value` if it is `region` or `note`, otherwise `fallback`.
 */
function revealScopeOr(value: unknown, fallback: WhitespaceRevealScope): WhitespaceRevealScope {
	return value === 'region' || value === 'note' ? value : fallback;
}

/**
 * Gets the timer to start with.
 *
 * @param raw - The saved data, of any shape.
 * @param settings - The normalized settings.
 * @returns The saved timer, paused and normalized, or a new one when the user
 * is not keeping timer state or nothing usable was saved.
 */
export function timerFromData(raw: unknown, settings: WordCensusSettings): TimerState {
	const stored = isRecord(raw) ? raw.timer : undefined;
	if (!settings.keepTimerState || !isRecord(stored)) {
		return freshTimer(settings);
	}
	return restoreTimer(stored);
}

/**
 * Says whether the spaces and formatting choices affect any figure: the
 * character count is shown, or a page is measured in characters.
 *
 * @param display - The display settings.
 * @returns True when the choices matter.
 */
export function usesCharacterChoices(display: DisplayOptions): boolean {
	return display.showCharacters || display.pageUnit === 'characters';
}