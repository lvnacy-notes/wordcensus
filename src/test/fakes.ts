/**
 * Shared test support: a settings factory, the malformed-settings fixture
 * and an in-memory persistence.
 */

import { choiceKey } from '../counting/choices';
import { DEFAULT_SETTINGS } from '../settings/settings';
import {
	INCLUDE_CHOICES,
	type NoteCount,
	type NoteInfo,
	type Persistence,
	type RegionSnapshot,
	type SessionBaselines,
	type TextCounts,
	type WordCensusSettings
} from '../types';
import type { FakeEnvironment, FakePersistence } from './test-types';

/** Every saved settings field set to a value of the wrong type. */
export const MALFORMED_SETTINGS: Readonly<Record<string, unknown>> = Object.freeze({
	charactersPerPage: 'many',
	defaultCountdownMinutes: 'ten',
	heading: 42,
	includeCodeBlocks: 'yes',
	includeEmbeds: null,
	includeFootnotes: 1,
	keepTimerState: 'true',
	pageUnit: 'pages',
	showStatusBar: [],
	wordsPerPage: Infinity
});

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

/**
 * A session's baselines for a test: the same figures under every choice of
 * what to include, except where `overrides` gives a choice its own words.
 *
 * @param words - The words under every choice, or `null` for a region missing at the start.
 * @param overrides - Words for particular choices, keyed as `choiceKey` gives them.
 * @returns The baselines.
 */
export function buildBaselines(words: number | null,overrides: Readonly<Record<string, number>> = {}): SessionBaselines {
	const baselines: SessionBaselines = {};
	for (const choice of INCLUDE_CHOICES) {
		const key = choiceKey(choice);
		const amount = overrides[key] ?? words;
		baselines[key] = amount === null ? null : buildCounts(amount);
	}
	return baselines;
}

/** Saved baselines that cannot be restored, each named for what is wrong with it. */
export const MALFORMED_BASELINES: Readonly<Record<string, unknown>> = Object.freeze({ 'an entry that is not valid': { ...buildBaselines(1),'010': { words: 1 } },'not an object': 5 });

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

/** A note with `words` words, as counted. */
export function buildNoteInfo(path: string, words: number): NoteInfo {
	return {
		count: buildNoteCount(buildCounts(words)),
		path,
		title: path.replace(/\.md$/, '')
	};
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

/** Settings for a test: the real defaults with the given fields changed. */
export function buildSettings(overrides: Partial<WordCensusSettings> = {}): WordCensusSettings {
	return { ...DEFAULT_SETTINGS, ...overrides };
}

/** A driver environment with a clock, scheduler and foreground hook that tests drive by hand. */
export function fakeEnvironment(startTime = 1_000_000): FakeEnvironment {
	let tickHandler: (() => void) | null = null;
	let backgroundHandler: (() => void) | null = null;
	let foregroundHandler: (() => void) | null = null;
	const environment: FakeEnvironment = {
		cancelled: 0,
		notes: new Map(),
		goToBackground: () => backgroundHandler?.(),
		notices: [],
		notify: (message) => {
			environment.notices.push(message);
		},
		now: () => environment.time,
		onBackground: (handler) => {
			backgroundHandler = handler;
		},
		onForeground: (handler) => {
			foregroundHandler = handler;
		},
		returnToForeground: () => foregroundHandler?.(),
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

/** Persistence that returns `initial` when loaded and records everything saved. */
export function fakePersistence(initial: unknown): FakePersistence {
	const saved: unknown[] = [];
	const persistence: Persistence = { load: () => Promise.resolve(initial), save: (data) => { saved.push(data); return Promise.resolve(); } };
	return { persistence, saved };
}