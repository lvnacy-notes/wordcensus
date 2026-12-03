/**
 * Shared test support: factories for settings and counts, the
 * malformed-settings fixture, a hand-driven driver environment and an
 * in-memory persistence.
 */

import { DEFAULT_SETTINGS } from '../settings/settings';
import type {
	AppState,
	NoteCount,
	NoteInfo,
	Persistence,
	RegionSnapshot,
	SessionRun,
	TextCounts,
	WordCensusSettings
} from '../types';
import {
	DEFAULT_COUNTING,
	type FakeEnvironment,
	type FakePersistence,
	type FakeRepository,
	type SegmentSpan,
	type SessionOptions
} from './test-types';

/** Five characters a word, so that each figure of a test count is distinct. */
export function buildCounts(words: number): TextCounts {
	return {
		characters: words * 5,
		charactersFormatted: words * 7,
		charactersFormattedNoSpaces: words * 6,
		charactersNoSpaces: words * 4,
		words
	};
}

/** A whole-note count for a test, with the given fields changed. */
export function buildNoteCount(overrides: Partial<NoteCount> = {}): NoteCount {
	return {
		characters: 0,
		charactersFormatted: 0,
		charactersFormattedNoSpaces: 0,
		charactersNoSpaces: 0,
		heading: null,
		headingFound: true,
		markers: { ends: 0, starts: 0 },
		mode: 'note',
		pairs: 0,
		words: 0,
		...overrides
	};
}

/** A note with `words` words, counted with the default settings. */
export function buildNoteInfo(path: string, words: number): NoteInfo {
	return {
		count: buildNoteCount(buildCounts(words)),
		counting: { ...DEFAULT_COUNTING },
		path,
		title: path.replace(/\.md$/, '')
	};
}

/**
 * A recorded session on `Drafts/Chapter.md`, with the defaults counting 100
 * words at the start and now.
 */
export function buildSession(options: SessionOptions = {}): SessionRun {
	const {
		baseline = buildSnapshot(100),
		counting = DEFAULT_COUNTING,
		flags = { markersAdded: false, markersRemoved: false },
		id = 'session-1',
		path = 'Drafts/Chapter.md',
		running = null
	} = options;
	const latest = options.latest === undefined ? buildSnapshot(100) : options.latest;
	const startedAt = options.startedAt ?? 1_000_000;
	const spans: SegmentSpan[] = options.segments ?? [[
		'active',
		startedAt,
		startedAt + 60_000
	]];
	const segments = spans.map(([
		appState,
		from,
		to
	]) => ({
		appState,
		endCounts: to === null ? null : latest?.counts ?? null,
		endedAt: to,
		startCounts: baseline?.counts ?? null,
		startedAt: from
	}));
	return {
		accumulatedMs: segments.reduce((total, segment) => total + (segment.endedAt ?? segment.startedAt) - segment.startedAt, 0),
		binding: path === null ? null : { baselineWords: baseline?.counts?.words ?? null, path },
		log: {
			baseline,
			flags,
			id,
			lastActiveAt: segments.reduce((last, segment) => Math.max(last, segment.endedAt ?? segment.startedAt), startedAt),
			latest,
			segments,
			startedAt,
			startMarkers: baseline?.markers ?? null,
			wordsPerPage: 250
		},
		result: null,
		startedAt: running,
		...(counting === null ? {} : { counting })
	};
}

/** Settings for a test: the real defaults with the given fields changed. */
export function buildSettings(overrides: Partial<WordCensusSettings> = {}): WordCensusSettings {
	return { ...DEFAULT_SETTINGS, ...overrides };
}

/** A region's figures with `words` words, or a missing region for `null`. */
export function buildSnapshot(words: number | null, overrides: Partial<RegionSnapshot> = {}): RegionSnapshot {
	return {
		counts: words === null ? null : buildCounts(words),
		heading: null,
		markers: { ends: 0, starts: 0 },
		mode: 'note',
		...overrides
	};
}

/**
 * A driver environment with a clock, scheduler, app state and session note
 * that tests drive by hand. It records nothing until `recording` is set.
 */
export function fakeEnvironment(startTime = 1_000_000): FakeEnvironment {
	let tickHandler: (() => void) | null = null;
	let stateHandler: ((state: AppState) => void) | null = null;
	let state: AppState = 'active';
	let logs = 0;
	const environment: FakeEnvironment = {
		appState: () => state,
		cancelled: 0,
		changeState: (next) => {
			state = next;
			stateHandler?.(next);
		},
		goToBackground: () => environment.changeState('background'),
		newLog: () => {
			if (!environment.recording) {
				return null;
			}
			logs += 1;
			return { id: `session-${ logs }`, wordsPerPage: 250 };
		},
		notes: new Map(),
		notices: [],
		notify: (message) => {
			environment.notices.push(message);
		},
		now: () => environment.time,
		onAppState: (handler) => {
			stateHandler = handler;
		},
		recording: false,
		returnToForeground: () => environment.changeState('active'),
		schedule: (handler) => {
			environment.scheduled += 1;
			tickHandler = handler;
			return () => {
				environment.cancelled += 1;
				tickHandler = null;
			};
		},
		scheduled: 0,
		snapshot: (path) => environment.notes.get(path) ?? null,
		tick: () => tickHandler?.(),
		time: startTime
	};
	return environment;
}

/**
 * A history repository held in memory. Calls are logged in order; writes can be
 * held back, and the file can be refused or fail to open.
 */
export function fakeRepository(): FakeRepository {
	const waiting: (() => void)[] = [];
	const repository: FakeRepository = {
		calls: [],
		clear: (exceptId) => {
			repository.calls.push(`clear ${ exceptId ?? 'all' }`);
			for (const id of [...repository.records.keys()]) {
				if (id !== exceptId) {
					repository.records.delete(id);
				}
			}
			return repository.failure === null ? Promise.resolve() : Promise.reject(repository.failure);
		},
		endOpenSessions: (exceptId) => {
			repository.calls.push(`endOpen ${ exceptId ?? 'all' }`);
			return repository.failure === null ? Promise.resolve() : Promise.reject(repository.failure);
		},
		exportData: () => {
			repository.calls.push('exportData');
			return repository.failure === null ? Promise.resolve(repository.exported) : Promise.reject(repository.failure);
		},
		exported: {
			database: new Uint8Array([
				1,
				2,
				3
			]),
			segments: { columns: [], rows: [] },
			sessions: { columns: [], rows: [] }
		},
		failure: null,
		flush: () => {
			repository.calls.push('flush');
			return Promise.resolve();
		},
		holdWrites: false,
		persist: () => {
			for (const resolve of waiting.splice(0)) {
				resolve();
			}
		},
		prepare: () => {
			repository.calls.push('prepare');
			return repository.failure === null ? Promise.resolve() : Promise.reject(repository.failure);
		},
		prune: () => {
			repository.calls.push('prune');
			return repository.failure === null ? Promise.resolve(repository.pruned) : Promise.reject(repository.failure);
		},
		pruned: 0,
		query: (sql, params) => {
			repository.calls.push(`query ${ sql } ${ JSON.stringify(params ?? []) }`);
			return Promise.resolve(repository.rows);
		},
		records: new Map(),
		refused: false,
		rows: [],
		sessions: (filter) => {
			repository.calls.push(`sessions ${ JSON.stringify(filter) }`);
			return Promise.resolve(repository.rows);
		},
		shutdown: () => {
			repository.calls.push('shutdown');
			return Promise.resolve();
		},
		upsert: (records) => {
			repository.calls.push(`upsert ${ records.map(({ session }) => session.id).join(' ') }`);
			if (repository.failure !== null) {
				return Promise.reject(repository.failure);
			}
			for (const record of records) {
				// A session that has ended is final.
				if (typeof repository.records.get(record.session.id)?.session.ended_at !== 'number') {
					repository.records.set(record.session.id, record);
				}
			}
			return repository.holdWrites
				? new Promise<void>((resolve) => waiting.push(resolve))
				: Promise.resolve();
		},
		usable: () => !repository.refused
	};
	return repository;
}

/** Persistence that returns `initial` when loaded and records everything saved. */
export function fakePersistence(initial: unknown): FakePersistence {
	const saved: unknown[] = [];
	const persistence: Persistence = { load: () => Promise.resolve(initial), save: (data) => { saved.push(data); return Promise.resolve(); } };
	return { persistence, saved };
}