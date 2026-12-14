/** @file Exported constants and interfaces of settings and saved data. */

import {
	type CountOptions,
	DEFAULT_COUNT_OPTIONS,
	type PageUnit
} from './counting';
import {
	DEFAULT_COUNTDOWN_MS,
	MAX_COUNTDOWN_MS,
	MINUTE_MS,
	type TimerState
} from './timer';

/******************************************************************************
 * Declared Variables
 *****************************************************************************/

/** The settings used for any value that is missing or invalid. */
export const DEFAULT_SETTINGS: Readonly<WordCensusSettings> = Object.freeze({
	...DEFAULT_COUNT_OPTIONS,
	charactersPerPage: 1500,
	defaultCountdownMinutes: DEFAULT_COUNTDOWN_MS / MINUTE_MS,
	heading: '',
	includeFormattingInCharacterCount: false,
	includeSpacesInCharacterCount: false,
	keepTimerState: false,
	pageUnit: 'words',
	revealWhitespace: false,
	showCharacters: false,
	showPages: false,
	showStatusBar: true,
	whitespaceRevealScope: 'region',
	wordsPerPage: 250
});

/** The longest allowed default countdown, in minutes. */
export const MAX_COUNTDOWN_MINUTES = MAX_COUNTDOWN_MS / MINUTE_MS;

/** The shortest allowed default countdown, in minutes. */
export const MIN_COUNTDOWN_MINUTES = 1;

/******************************************************************************
 * Types
 *****************************************************************************/

/** Where whitespace is revealed: in the counted region, or the whole note. */
export type WhitespaceRevealScope = 'region' | 'note';

/******************************************************************************
 * Interfaces
 *****************************************************************************/

/** The settings that change how figures are shown, never what is counted. */
export interface DisplayOptions {
	/** Characters on a page, when a page is measured in characters. Whole, at least 1. */
	charactersPerPage: number;
	/** Show and measure characters with Markdown syntax kept. */
	includeFormattingInCharacterCount: boolean;
	/** Show and measure characters with spaces included. */
	includeSpacesInCharacterCount: boolean;
	/** What a page is measured in. */
	pageUnit: PageUnit;
	/** Draw a glyph for each whitespace character in the editor. */
	revealWhitespace: boolean;
	/** Show the character count in the status bar and sidebar panel. */
	showCharacters: boolean;
	/** Show the page count in the status bar and sidebar panel. */
	showPages: boolean;
	/** Where whitespace is revealed. */
	whitespaceRevealScope: WhitespaceRevealScope;
	/** Words on a page, when a page is measured in words. Whole, at least 1. */
	wordsPerPage: number;
}

/** Where saved data lives. In the plugin this is `loadData` and `saveData`. */
export interface Persistence {
	load(): Promise<unknown>;
	save(data: unknown): Promise<void>;
}

/** What gets written to `data.json`. */
export interface SavedData extends WordCensusSettings {
	/** Present only when `keepTimerState` is on. */
	timer?: TimerState;
}

export interface Store {
	readonly settings: WordCensusSettings;
	readonly timer: TimerState;
	/** Replaces the current timer state. */
	replaceTimer(timer: TimerState): void;
	/** Reads saved data. Malformed data never throws; it falls back to defaults. */
	load(): Promise<void>;
	/** Writes the current settings, and the timer if the user is keeping it. */
	save(): Promise<void>;
	/** Calls `listener` after every settings change. Returns the unsubscribe function. */
	subscribe(listener: () => void): () => void;
	/** Applies a change to the settings, normalized, then saves. */
	updateSettings(change: Partial<WordCensusSettings>): Promise<void>;
}

export interface WordCensusSettings extends CountOptions, DisplayOptions {
	/** Length of a new countdown, in minutes. */
	defaultCountdownMinutes: number;
	/** Count under this heading when a note has no sentinels. Blank means none. */
	heading: string;
	/** Keep the timer's state across restarts. */
	keepTimerState: boolean;
	/** Show the word count in the status bar. Desktop only. */
	showStatusBar: boolean;
}
