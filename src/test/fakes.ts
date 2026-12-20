/**
 * @file Shared test support: settings, count and note factories, malformed
 * fixtures, and fake persistence and environment.
 */
import { choiceKey } from '../counting/choices';
import {
	DEFAULT_SETTINGS,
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

/**
 * Builds a session's baselines, with the same figures under every choice of
 * what to include unless overridden.
 *
 * @param words - The words under every choice, or `null` for a region missing at the start.
 * @param overrides - Words for particular choices, keyed as `choiceKey` gives them.
 * @returns The baselines.
 */
export function buildBaselines(words: number | null, overrides: Readonly<Record<string, number>> = {}): SessionBaselines {
	const baselines: SessionBaselines = {};
	for (const choice of INCLUDE_CHOICES) {
		const key = choiceKey(choice);
		const amount = overrides[key] ?? words;
		baselines[key] = amount === null ? null : buildCounts(amount);
	}
	return baselines;
}

/**
 * Builds figures with a different multiple of the words for each character figure.
 *
 * @param words - The number of words.
 * @returns The figures.
 */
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
 * Builds a whole-note count, with the given fields changed.
 *
 * @param overrides - Fields to change.
 * @returns The count.
 */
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

/**
 * Builds a counted note.
 *
 * @param path - The note's path.
 * @param words - The note's words.
 * @returns The note.
 */
export function buildNoteInfo(path: string, words: number): NoteInfo {
	return {
		count: buildNoteCount(buildCounts(words)),
		path,
		selection: null,
		settings: buildSettings(),
		title: path.replace(/\.md$/, '')
	};
}

/**
 * Builds settings from the real defaults, with the given fields changed.
 *
 * @param overrides - Fields to change.
 * @returns The settings.
 */
export function buildSettings(overrides: Partial<WordCensusSettings> = {}): WordCensusSettings {
	return { ...DEFAULT_SETTINGS, ...overrides };
}

/**
 * Builds a region's figures.
 *
 * @param words - The number of words, or `null` for a missing region.
 * @param overrides - Fields to change.
 * @returns The figures.
 */
export function buildSnapshot(words: number | null, overrides: Partial<RegionSnapshot> = {}): RegionSnapshot {
	return {
		counts: words === null ? null : buildCounts(words),
		heading: null,
		include: {
			includeCodeBlocks: DEFAULT_SETTINGS.includeCodeBlocks,
			includeComments: DEFAULT_SETTINGS.includeComments,
			includeEmbeds: DEFAULT_SETTINGS.includeEmbeds,
			includeFootnotes: DEFAULT_SETTINGS.includeFootnotes,
			includeInlineCode: DEFAULT_SETTINGS.includeInlineCode
		},
		markers: { ends: 0, starts: 0 },
		mode: 'note',
		...overrides
	};
}

/**
 * Builds a driver environment whose clock, scheduler and hooks the test drives by hand.
 *
 * @param startTime - The time the clock starts at.
 * @returns The environment.
 */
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

/**
 * Builds persistence that records everything saved.
 *
 * @param initial - What loading returns.
 * @returns The persistence and the list of saved values.
 */
export function fakePersistence(initial: unknown): FakePersistence {
	const saved: unknown[] = [];
	const persistence: Persistence = { load: () => Promise.resolve(initial), save: (data) => { saved.push(data); return Promise.resolve(); } };
	return { persistence, saved };
}