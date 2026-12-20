/** @file Tests how a `wordcount` block is kept current. */
import {
	afterEach,
	describe,
	expect,
	it
} from 'vitest';
import { createBlockController } from './block-controller';
import { createStore } from '../settings/store';
import {
	createTimer,
	pauseTimer,
	startTimer
} from '../timer/timer';
import {
	buildBaselines,
	buildSettings,
	fakePersistence
} from '../test/fakes';
import type {
	BlockController,
	BlockOptions,
	NoteSelection,
	NoteText,
	SelectionHandler,
	Store,
	WordCensusSettings
} from '../types';

const hosts: HTMLElement[] = [];

const TEXT = [
	'Intro words here.',
	'',
	'# Chapter 3',
	'one two three'
].join('\n');

interface SelectionWatcher {
	handler: SelectionHandler;
	stopped: boolean;
}

interface Setup {
	controller: BlockController;
	host: HTMLElement;
	/** The paths of the session notes read. */
	reads: string[];
	/** The selection subscribers. */
	selections: SelectionWatcher[];
	state: SetupState;
	store: Store;
	/** The timer subscribers. */
	timers: Watcher[];
	watchers: Watcher[];
	opened: string[];
}

interface SetupState {
	/** While set, reads capture the note now but finish only when this resolves. */
	gate: Promise<void> | null;
	note: NoteText | null;
	/** The active editor's selection. */
	selection: NoteSelection | null;
	/** The session's note, as read by its path. */
	sessionNote: NoteText | null;
}

interface Watcher {
	handler: () => void;
	stopped: boolean;
}

/**
 * Builds a note for a test.
 *
 * @param content - The note's text.
 * @param path - The note's path.
 * @returns The note.
 */
function buildNote(content = TEXT, path = 'novel.md'): NoteText {
	return {
		blockSettings: {},
		headingOverride: null,
		path,
		text: content,
		title: path.replace('.md', '')
	};
}

/**
 * Lets pending reads finish.
 *
 * @returns Once the queue has drained.
 */
async function flush(): Promise<void> {
	for (let turn = 0; turn < 10; turn += 1) {
		await Promise.resolve();
	}
}

/**
 * Records a subscription.
 *
 * @param list - Where to record it.
 * @param handler - The subscriber.
 * @returns The stop function.
 */
function subscribe(list: Watcher[], handler: () => void): () => void {
	const watcher: Watcher = { handler, stopped: false };
	list.push(watcher);
	return () => {
		watcher.stopped = true;
	};
}

/**
 * Builds a closed controller and everything it depends on.
 *
 * @param options - Block options to change.
 * @param settings - The saved settings.
 * @returns The controller and its controls.
 */
async function buildSetup(options: Partial<BlockOptions> = {}, settings: WordCensusSettings = buildSettings()): Promise<Setup> {
	const { persistence } = fakePersistence(settings);
	const store = createStore(persistence, () => 0);
	await store.load();

	const state: SetupState = {
		gate: null,
		note: buildNote(),
		selection: null,
		sessionNote: null
	};
	const opened: string[] = [];
	const reads: string[] = [];
	const selections: SelectionWatcher[] = [];
	const timers: Watcher[] = [];
	const watchers: Watcher[] = [];
	const controller = createBlockController({
		now: () => 60_000,
		openNote: (path) => opened.push(path),
		options: {
			display: [],
			heading: null,
			settings: {},
			...options
		},
		readSelection: () => state.selection,
		readSessionText: (path) => {
			reads.push(path);
			return Promise.resolve(state.sessionNote);
		},
		readText: async () => {
			const { note } = state;
			await state.gate;
			return note;
		},
		store,
		subscribeSelection: (handler) => {
			const watcher: SelectionWatcher = { handler, stopped: false };
			selections.push(watcher);
			return () => {
				watcher.stopped = true;
			};
		},
		subscribeTimer: (handler) => subscribe(timers, handler),
		watchNotes: (handler) => subscribe(watchers, handler)
	});

	const host = createDiv();
	document.body.appendChild(host);
	hosts.push(host);
	return {
		controller,
		host,
		opened,
		reads,
		selections,
		state,
		store,
		timers,
		watchers
	};
}

/**
 * Starts a session on a note that had one word.
 *
 * @param store - The store holding the timer.
 * @param path - The note's path.
 */
function startSession(store: Store, path: string): void {
	store.replaceTimer(startTimer(
		{ ...createTimer(), mode: 'session' },
		0,
		{ baselines: buildBaselines(1), path }
	));
}

/**
 * Gets the text of the first match.
 *
 * @param host - Where to look.
 * @param selector - What to look for.
 * @returns The text, or `null`.
 */
function text(host: HTMLElement, selector: string): string | null {
	return host.querySelector(selector)?.textContent ?? null;
}

afterEach(() => {
	for (const host of hosts.splice(0)) {
		host.remove();
	}
});

describe('createBlockController', () => {
	it('shows the note\'s count', async () => {
		const { controller, host } = await buildSetup();

		controller.open(host);
		await flush();

		expect(text(host, '.wordcensus-block-count')).toBe('8 words');
		expect(text(host, '.wordcensus-block-detail')).toBe('Whole note');
	});

	it('shows words only, whatever the character and page toggles say', async () => {
		const settings = buildSettings({ showCharacters: true, showPages: true });
		const { controller, host } = await buildSetup({}, settings);

		controller.open(host);
		await flush();

		expect(text(host, '.wordcensus-block-count')).toBe('8 words');
	});

	it('shows the count under the block\'s heading', async () => {
		const { controller, host } = await buildSetup({ heading: 'Chapter 3' });

		controller.open(host);
		await flush();

		expect(text(host, '.wordcensus-block-count')).toBe('3 words');
		expect(text(host, '.wordcensus-block-detail')).toBe('Under “Chapter 3”');
	});

	it('says the region was not found when the heading is not in the note', async () => {
		const { controller, host } = await buildSetup({ heading: 'Nowhere' });

		controller.open(host);
		await flush();

		expect(text(host, '.wordcensus-block-count')).toBe('Region not found');
	});

	it('says so when the note cannot be read', async () => {
		const {
			controller,
			host,
			state
		} = await buildSetup();
		state.note = null;

		controller.open(host);
		await flush();

		expect(text(host, '.wordcensus-block-count')).toBe('Word count unavailable');
		expect(text(host, '.wordcensus-block-detail')).toBe('');
	});

	it('follows the note as it changes', async () => {
		const {
			controller,
			host,
			state,
			watchers
		} = await buildSetup();
		controller.open(host);
		await flush();

		state.note = buildNote('one two');
		watchers[0]?.handler();
		await flush();

		expect(text(host, '.wordcensus-block-count')).toBe('2 words');
	});

	describe('selection', () => {
		const inNote: NoteSelection = {
			cell: null,
			path: 'novel.md',
			ranges: [{ from: 0, to: 17 }]
		};

		it('shows the selection in its note against the count', async () => {
			const {
				controller,
				host,
				state
			} = await buildSetup();
			state.selection = inNote;

			controller.open(host);
			await flush();

			expect(text(host, '.wordcensus-block-count')).toBe('3 of 8 words');
		});

		it('follows a selection made in its note', async () => {
			const {
				controller,
				host,
				selections,
				state
			} = await buildSetup();
			controller.open(host);
			await flush();

			state.selection = inNote;
			selections[0]?.handler(inNote);
			await flush();

			expect(text(host, '.wordcensus-block-count')).toBe('3 of 8 words');
		});

		it('does not read again for a selection in another note', async () => {
			const {
				controller,
				host,
				selections,
				state
			} = await buildSetup();
			controller.open(host);
			await flush();

			state.note = buildNote('one two');
			selections[0]?.handler({ ...inNote, path: 'other.md' });
			await flush();

			expect(text(host, '.wordcensus-block-count')).toBe('8 words');
		});

		it('reads again when a selection it showed is gone', async () => {
			const {
				controller,
				host,
				selections,
				state
			} = await buildSetup();
			state.selection = inNote;
			controller.open(host);
			await flush();

			state.selection = null;
			state.note = buildNote('one two');
			selections[0]?.handler(null);
			await flush();

			expect(text(host, '.wordcensus-block-count')).toBe('2 words');
		});
	});

	describe('lifecycle', () => {
		it('stops watching and removes the count when closed', async () => {
			const {
				controller,
				host,
				watchers
			} = await buildSetup();
			controller.open(host);
			await flush();

			controller.close();

			expect(watchers[0]?.stopped).toBe(true);
			expect(host.querySelector('.wordcensus-block')).toBeNull();
		});

		it('stops following the selection when closed, and leaves one subscription after reopening', async () => {
			const {
				controller,
				host,
				selections
			} = await buildSetup();
			controller.open(host);

			controller.close();
			controller.open(host);

			expect(selections[0]?.stopped).toBe(true);
			expect(selections.filter((watcher) => !watcher.stopped)).toHaveLength(1);
		});

		it('leaves exactly one watcher and one count after closing and reopening', async () => {
			const {
				controller,
				host,
				watchers
			} = await buildSetup();

			controller.open(host);
			controller.close();
			controller.open(host);
			await flush();

			expect(watchers.filter((watcher) => !watcher.stopped)).toHaveLength(1);
			expect(host.querySelectorAll('.wordcensus-block')).toHaveLength(1);
		});

		it('replaces the count when opened twice without closing', async () => {
			const {
				controller,
				host,
				watchers
			} = await buildSetup();

			controller.open(host);
			controller.open(host);
			await flush();

			expect(watchers.filter((watcher) => !watcher.stopped)).toHaveLength(1);
			expect(host.querySelectorAll('.wordcensus-block')).toHaveLength(1);
		});

		it('ignores a read that finishes after the block was closed and reopened', async () => {
			const {
				controller,
				host,
				state
			} = await buildSetup();
			let release: () => void = () => undefined;
			state.gate = new Promise<void>((resolve) => {
				release = resolve;
			});
			controller.open(host);
			controller.close();
			state.gate = null;
			state.note = buildNote('one two three four');
			controller.open(host);
			await flush();

			release();
			await flush();

			expect(text(host, '.wordcensus-block-count')).toBe('4 words');
		});
	});

	describe('session figures', () => {
		it('does not follow the timer when none is listed', async () => {
			const {
				controller,
				host,
				timers
			} = await buildSetup({ display: ['word-count'] });

			controller.open(host);
			await flush();

			expect(timers).toEqual([]);
		});

		it('reads the session\'s note when the timer moves to one, and links it', async () => {
			const {
				controller,
				host,
				opened,
				reads,
				state,
				store,
				timers
			} = await buildSetup({ display: ['session-words'] });
			state.sessionNote = buildNote('one two three', 'other.md');
			controller.open(host);
			await flush();

			startSession(store, 'other.md');
			timers[0]?.handler();
			await flush();
			host.querySelector<HTMLElement>('a')?.click();

			expect(reads).toEqual(['other.md']);
			expect(host.textContent).toBe('2 words this sessionSession note: other');
			expect(opened).toEqual(['other.md']);
		});

		it('redraws on a tick without reading again', async () => {
			const {
				controller,
				host,
				reads,
				state,
				store,
				timers
			} = await buildSetup({ display: ['session-words'] });
			state.sessionNote = buildNote('one two three', 'other.md');
			startSession(store, 'other.md');
			controller.open(host);
			await flush();

			store.replaceTimer(pauseTimer(store.timer, 30_000));
			timers[0]?.handler();
			await flush();

			expect(text(host, '.wordcensus-block-count')).toBe('2 words this session (paused)');
			expect(reads).toHaveLength(1);
		});

		it('shows dashes, not the old note\'s figures, while a new session note is read', async () => {
			const {
				controller,
				host,
				state,
				store,
				timers
			} = await buildSetup({ display: ['session-words'] });
			state.sessionNote = buildNote('one two three', 'other.md');
			startSession(store, 'other.md');
			controller.open(host);
			await flush();
			state.gate = new Promise<void>(() => undefined);

			startSession(store, 'third.md');
			timers[0]?.handler();
			timers[0]?.handler();

			expect(text(host, '.wordcensus-block-count')).toBe('— words this session');
		});

		it('follows the timer exactly once after closing and reopening', async () => {
			const {
				controller,
				host,
				timers
			} = await buildSetup({ display: ['session-time'] });

			controller.open(host);
			controller.close();
			controller.open(host);
			await flush();

			expect(timers.filter((timer) => !timer.stopped)).toHaveLength(1);
		});

		it('uses the block\'s own note for a session bound to it', async () => {
			const {
				controller,
				host,
				reads,
				store
			} = await buildSetup({ display: ['session-words'] });
			startSession(store, 'novel.md');

			controller.open(host);
			await flush();

			expect(reads).toEqual([]);
			expect(host.textContent).toBe('7 words this session');
		});

		it('releases the timer when closed', async () => {
			const {
				controller,
				host,
				timers
			} = await buildSetup({ display: ['session-time'] });
			controller.open(host);

			controller.close();

			expect(timers[0]?.stopped).toBe(true);
		});
	});

	it('drops a read overtaken by a later one', async () => {
		const {
			controller,
			host,
			state,
			watchers
		} = await buildSetup();
		let release: () => void = () => undefined;
		state.gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		controller.open(host);
		state.gate = null;
		state.note = buildNote('one two');
		watchers[0]?.handler();
		await flush();

		release();
		await flush();

		expect(text(host, '.wordcensus-block-count')).toBe('2 words');
	});
});