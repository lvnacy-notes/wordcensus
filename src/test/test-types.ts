/** @file Exported constants, types, and interfaces used only by tests. */
import type { EditorView } from '@codemirror/view';
import { buildBaselines } from './fakes';
import type {
	DriverEnvironment,
	Persistence,
	RegionSnapshot,
	WordCensusSettings
} from '../types';

/** Saved baselines that cannot be restored, each named for what is wrong with it. */
export const MALFORMED_BASELINES: Readonly<Record<string, unknown>> = Object.freeze({ 'an entry that is not valid': { ...buildBaselines(1), '01000': { words: 1 } }, 'not an object': 5 });

/** Every saved settings field set to a value of the wrong type. */
export const MALFORMED_SETTINGS: Readonly<Record<string, unknown>> = Object.freeze({
	charactersPerPage: 'many',
	defaultCountdownMinutes: 'ten',
	heading: 42,
	includeCodeBlocks: 'yes',
	includeComments: 'no',
	includeEmbeds: null,
	includeFootnotes: 1,
	includeFormattingInCharacterCount: 'on',
	includeInlineCode: 1,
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

/** Editors drawing whitespace with fake dependencies. */
export interface WhitespaceHarness {
	/** Says that the properties of the note at `path` changed. */
	changeProperties(path: string): void;
	/** Creates an editor holding `doc` under `parent`, the body by default. */
	mount(doc: string, parent?: HTMLElement): EditorView;
	/** The path every editor shows. */
	path: string | null;
	/** The heading property every note has. */
	property: string | null;
	settings: WordCensusSettings;
	/** How many editors are watching properties. */
	watching(): number;
}