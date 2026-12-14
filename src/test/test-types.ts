/** @file Exported constants, types, and interfaces used only by tests. */
import { buildBaselines } from './fakes';
import type {
	DriverEnvironment,
	Persistence,
	RegionSnapshot
} from '../types';

/** Saved baselines that cannot be restored, each named for what is wrong with it. */
export const MALFORMED_BASELINES: Readonly<Record<string, unknown>> = Object.freeze({ 'an entry that is not valid': { ...buildBaselines(1), '010': { words: 1 } }, 'not an object': 5 });

/** Every saved settings field set to a value of the wrong type. */
export const MALFORMED_SETTINGS: Readonly<Record<string, unknown>> = Object.freeze({
	charactersPerPage: 'many',
	defaultCountdownMinutes: 'ten',
	heading: 42,
	includeCodeBlocks: 'yes',
	includeEmbeds: null,
	includeFootnotes: 1,
	includeFormattingInCharacterCount: 'on',
	includeSpacesInCharacterCount: 0,
	keepTimerState: 'true',
	pageUnit: 'pages',
	revealWhitespace: 'yes',
	showCharacters: 'false',
	showPages: null,
	showStatusBar: [],
	whitespaceRevealScope: 'all',
	wordsPerPage: Infinity
});

export interface FakeEnvironment extends DriverEnvironment {
	cancelled: number;
	goToBackground(): void;
	/** The figures held for each note, as `snapshot` gives them. */
	notes: Map<string, RegionSnapshot>;
	notices: string[];
	returnToForeground(): void;
	scheduled: number;
	tick(): void;
	time: number;
}

export interface FakePersistence {
	persistence: Persistence;
	saved: unknown[];
}