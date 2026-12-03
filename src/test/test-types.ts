/**
 * Exported types and interfaces used only by tests.
 */

import type {
	AppState,
	ExportData,
	DriverEnvironment,
	HistoryFiles,
	QueryRow,
	Persistence,
	RegionSnapshot,
	SessionCounting,
	SessionFlags,
	SessionRecord,
	SessionRepository
} from '../types';

/** The counting settings the defaults give. */
export const DEFAULT_COUNTING: Readonly<SessionCounting> = Object.freeze({
	heading: '',
	includeCodeBlocks: false,
	includeEmbeds: false,
	includeFootnotes: true
});

/** Every saved settings field set to a value of the wrong type. */
export const MALFORMED_SETTINGS: Readonly<Record<string, unknown>> = Object.freeze({
	defaultCountdownMinutes: 'ten',
	heading: 42,
	historyRetention: '1y',
	includeCodeBlocks: 'yes',
	includeEmbeds: null,
	includeFootnotes: 1,
	keepTimerState: 'true',
	lastExportedAt: 'yesterday',
	lastExportFiles: 'all',
	lastExportFolder: 7,
	recordSessionHistory: 'on',
	showStatusBar: [],
	wordsPerPage: '250'
});

export interface FakeEnvironment extends DriverEnvironment {
	cancelled: number;
	/** Moves the app to `state` and reports the change. */
	changeState(state: AppState): void;
	goToBackground(): void;
	/** The figures held for each note, as `snapshot` gives them. */
	notes: Map<string, RegionSnapshot>;
	notices: string[];
	/** Whether a new session gets a record. */
	recording: boolean;
	returnToForeground(): void;
	scheduled: number;
	tick(): void;
	time: number;
}

export interface FakeHistoryFiles extends HistoryFiles {
	contents: Map<string, Uint8Array>;
	failReads: boolean;
	failWrites: boolean;
	/** While set, writes wait for `release`. */
	hangWrites: boolean;
	/** Every change made through the files, in order. */
	operations: string[];
	/** Lets every held write finish. */
	release(): void;
}

export interface FakePersistence {
	persistence: Persistence;
	saved: unknown[];
}

export interface FakeRepository extends SessionRepository {
	/** Every call made, in order. */
	calls: string[];
	/** What `exportData` gives. */
	exported: ExportData;
	/** When set, calls that reach the file reject with it. */
	failure: Error | null;
	/** While set, writes are confirmed only by `persist`. */
	holdWrites: boolean;
	/** Confirms every write held back. */
	persist(): void;
	/** How many sessions `prune` reports deleting. */
	pruned: number;
	/** The stored sessions by id. */
	records: Map<string, SessionRecord>;
	/** Set to make the file refused. */
	refused: boolean;
	/** What `query` and `sessions` give. */
	rows: QueryRow[];
}

export interface FakeScheduler {
	/** Runs every task waiting with this delay. */
	run(delayMs: number): void;
	schedule(handler: () => void, delayMs: number): () => void;
	/** The number of tasks waiting with this delay. */
	waiting(delayMs: number): number;
}

/** A segment as its app state, start and end; a null end is open. */
export type SegmentSpan = [
	AppState,
	number,
	number | null
];

/** What a test changes about the recorded session it builds. */
export interface SessionOptions {
	baseline?: RegionSnapshot | null;
	/** Null for a session that kept no counting settings. */
	counting?: SessionCounting | null;
	flags?: SessionFlags;
	id?: string;
	latest?: RegionSnapshot | null;
	/** Null for a session with no note. */
	path?: string | null;
	/** When the current stretch began, or null when paused. */
	running?: number | null;
	segments?: SegmentSpan[];
	startedAt?: number;
}