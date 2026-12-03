/**
 * @file Tests the recorder with the real timer and store, an in-memory history
 * repository and journal storage, and a clock and app state the test drives.
 */

import {
	describe,
	expect,
	it,
	vi
} from 'vitest';
import { normalizeJournal } from './journal';
import {
	ACTIVE_KEPT_MESSAGE,
	CLEAR_FAILED_MESSAGE,
	JOURNAL_FAILED_MESSAGE,
	OPEN_FAILED_MESSAGE,
	UNUSABLE_MESSAGE,
	createRecorder
} from './recorder';
import { createStore } from '../settings/store';
import { createTimerDriver } from '../timer/timer-driver';
import {
	buildNoteInfo,
	buildSession,
	buildSnapshot,
	fakeEnvironment,
	fakePersistence,
	fakeRepository
} from '../test/fakes';
import type { FakeRepository } from '../test/test-types';
import type {
	ClearChoice,
	JournalEntry,
	NoteInfo,
	Recorder,
	RunningChoice,
	SessionRow,
	SessionStart,
	WordCensusSettings
} from '../types';

const DAY = 86_400_000;
const MINUTE = 60_000;
const T0 = Date.UTC(
	2026,
	5,
	15,
	12
);

const NOTE: SessionStart = {
	counting: {
		heading: '',
		includeCodeBlocks: false,
		includeEmbeds: false,
		includeFootnotes: true
	},
	path: 'Draft.md',
	snapshot: buildSnapshot(100)
};

/** What a test sets up before the recorder begins. */
interface HarnessOptions {
	data?: Record<string, unknown>;
	journal?: unknown;
	repository?: FakeRepository;
	settings?: Partial<WordCensusSettings>;
}

/**
 * Lets pending promises finish.
 *
 * @returns Once the queue has drained.
 */
async function settle(): Promise<void> {
	for (let turn = 0; turn < 20; turn += 1) {
		await Promise.resolve();
	}
}

/**
 * A journal entry for a session that is still active.
 *
 * @param change - The fields to differ.
 * @returns The entry.
 */
function activeEntry(change: Partial<JournalEntry> & { id?: string } = {}): JournalEntry {
	const { id = 'journalled', ...rest } = change;
	const session = buildSession({ id, startedAt: T0 - 10 * MINUTE });
	return {
		deviceId: 'device-1',
		endedAt: null,
		session: session as JournalEntry['session'],
		...rest
	};
}

/**
 * Starts the plugin's timer and recorder over fakes.
 *
 * @param options - Settings, saved data, journal and repository to start with.
 * @returns The recorder and everything around it.
 */
async function buildHarness(options: HarnessOptions = {}) {
	const environment = fakeEnvironment(T0);
	const repository = options.repository ?? fakeRepository();
	const journal = {
		fail: false,
		saves: 0,
		value: options.journal
	};
	const dialogs = {
		askedClear: [] as boolean[],
		askedRunning: 0,
		clear: 'all' as ClearChoice,
		running: 'restart' as RunningChoice,
		whileOpen: (): void => undefined
	};
	const notes = new Map<string, NoteInfo>([[NOTE.path, buildNoteInfo(NOTE.path, 120)]]);
	const { persistence, saved } = fakePersistence({
		recordSessionHistory: true,
		...options.settings,
		...options.data
	});
	const hooks = { beforeSave: (): void => undefined };
	const store = createStore({load: () => persistence.load(), save: (data) => {
		hooks.beforeSave();
		return persistence.save(data);
	}}, () => environment.time);
	await store.load();
	const driver = createTimerDriver(store, environment);
	hooks.beforeSave = () => driver.checkpoint();
	let ids = 0;
	const recorder: Recorder = createRecorder({
		askClear: (offerRunning) => {
			dialogs.askedClear.push(offerRunning);
			dialogs.whileOpen();
			return Promise.resolve(dialogs.clear);
		},
		askRunning: () => {
			dialogs.askedRunning += 1;
			dialogs.whileOpen();
			return Promise.resolve(dialogs.running);
		},
		deviceId: 'device-1',
		driver,
		journal: {load: () => journal.value, save: (value) => {
			if (journal.fail) {
				throw new Error('quota');
			}
			journal.saves += 1;
			journal.value = JSON.parse(JSON.stringify(value));
		}},
		newId: () => {
			ids += 1;
			return `session-${ ids }`;
		},
		notify: (message) => environment.notices.push(message),
		now: () => environment.time,
		readNote: (path) => Promise.resolve(notes.get(path) ?? null),
		repository,
		store
	});
	environment.newLog = () => recorder.newLog();
	environment.notes.set(NOTE.path, NOTE.snapshot);
	recorder.begin();
	driver.begin();
	driver.selectMode('session');
	await settle();

	return {
		dialogs,
		driver,
		environment,
		/** The journal as the next launch would read it. */
		entries: (): JournalEntry[] => normalizeJournal(journal.value),
		journal,
		notes,
		recorder,
		repository,
		/** The stored row of a session. */
		row: (id = 'session-1'): SessionRow | undefined => repository.records.get(id)?.session,
		saved,
		store
	};
}

describe('createRecorder', () => {
	describe('what is recorded', () => {
		it('journals a session when it starts, without writing a row', async () => {
			const {
				driver,
				entries,
				repository
			} = await buildHarness();

			driver.start(NOTE);

			expect(entries()).toMatchObject([{
				deviceId: 'device-1',
				endedAt: null,
				session: { log: { id: 'session-1' }, startedAt: null }
			}]);
			expect(repository.records.size).toBe(0);
		});

		it('writes nothing for a run that never started', async () => {
			const {
				driver,
				entries,
				recorder,
				repository
			} = await buildHarness();

			driver.pause();
			driver.reset();
			await recorder.shutdown();

			expect(entries()).toEqual([]);
			expect(repository.records.size).toBe(0);
		});

		it('neither journals nor writes a session while recording is off', async () => {
			const {
				driver,
				environment,
				journal,
				repository,
				store
			} = await buildHarness({ settings: { recordSessionHistory: false } });

			driver.start(NOTE);
			environment.time += MINUTE;
			driver.pause();
			driver.reset();

			expect(store.timer.session.log).toBeUndefined();
			expect(journal.saves).toBe(0);
			expect(repository.records.size).toBe(0);
		});

		it('records neither stopwatch nor countdown runs', async () => {
			const {
				driver,
				environment,
				repository
			} = await buildHarness();

			driver.selectMode('stopwatch');
			driver.start();
			environment.time += MINUTE;
			driver.pause();
			driver.reset();

			expect(repository.records.size).toBe(0);
		});

		it('records a session with no note, with null note and count columns', async () => {
			const {
				driver,
				environment,
				row
			} = await buildHarness();

			driver.start();
			environment.time += MINUTE;
			driver.pause();

			expect(row()).toMatchObject({
				baseline_words: null,
				final_words: null,
				note_path: null,
				note_title: null,
				running_ms: MINUTE
			});
		});

		it('takes the words per page in effect at the start', async () => {
			const {
				driver,
				environment,
				row,
				store
			} = await buildHarness({ settings: { wordsPerPage: 300 } });

			driver.start(NOTE);
			await store.updateSettings({ wordsPerPage: 500 });
			environment.time += MINUTE;
			driver.pause();

			expect(row()?.words_per_page).toBe(300);
		});

		it('gives a seed only while the history can be used', async () => {
			const { recorder, repository } = await buildHarness();

			repository.refused = true;

			expect(recorder.newLog()).toBeNull();
		});
	});

	describe('rows', () => {
		it('writes an open row with the figures so far when a session pauses', async () => {
			const {
				driver,
				entries,
				environment,
				row
			} = await buildHarness();
			driver.start(NOTE);
			environment.notes.set(NOTE.path, buildSnapshot(150));
			environment.time += 2 * MINUTE;

			driver.pause();

			expect(row()).toMatchObject({
				ended_at: null,
				final_words: 150,
				net_words: 50,
				running_ms: 2 * MINUTE,
				words_per_minute: 25
			});
			expect(entries()).toHaveLength(1);
		});

		it('writes the row at each change of app state while running', async () => {
			const {
				driver,
				environment,
				repository,
				row
			} = await buildHarness();
			driver.start(NOTE);
			environment.time += MINUTE;

			environment.changeState('unfocused');
			environment.time += MINUTE;
			environment.changeState('background');

			expect(row()).toMatchObject({
				ended_at: null,
				running_ms: 2 * MINUTE,
				unfocused_ms: MINUTE
			});
			expect(repository.records.get('session-1')?.segments.map((segment) => segment.app_state)).toEqual(['active', 'unfocused']);
		});

		it('journals a running session as paused, with its open segment ending at the save', async () => {
			const {
				driver,
				entries,
				environment,
				store
			} = await buildHarness();
			driver.start(NOTE);
			environment.time += 5000;

			driver.checkpoint();

			expect(entries()[0]?.session.log.segments).toMatchObject([{ endedAt: environment.time, startedAt: T0 }]);
			expect(entries()[0]?.session.accumulatedMs).toBe(5000);
			expect(store.timer.session.startedAt).toBe(T0);
			expect(store.timer.session.log?.segments[0]?.endedAt).toBeNull();
		});

		it('journals with every save of the plugin data, even with the timer not kept', async () => {
			const {
				driver,
				entries,
				environment,
				store
			} = await buildHarness({ settings: { keepTimerState: false } });
			driver.start(NOTE);
			environment.time += 7000;

			await store.updateSettings({ heading: 'Body' });

			expect(entries()[0]?.session.log.lastActiveAt).toBe(environment.time);
		});

		it('journals every minute while running, and not while paused', async () => {
			const {
				driver,
				environment,
				journal,
				repository
			} = await buildHarness();
			driver.start(NOTE);
			const atStart = journal.saves;

			environment.time += MINUTE - 1;
			environment.tick();
			const beforeMinute = journal.saves;
			environment.time += 1;
			environment.tick();
			const afterMinute = journal.saves;
			driver.pause();
			const paused = journal.saves;
			environment.time += 5 * MINUTE;
			environment.tick();

			expect(beforeMinute).toBe(atStart);
			expect(afterMinute).toBe(atStart + 1);
			expect(journal.saves).toBe(paused);
			expect(repository.calls.filter((call) => call.startsWith('upsert'))).toHaveLength(1);
		});

		it('journals each change of app state of a paused session', async () => {
			const {
				driver,
				journal,
				recorder
			} = await buildHarness();
			driver.start(NOTE);
			driver.pause();
			const before = journal.saves;

			recorder.appStateChanged('unfocused');

			expect(journal.saves).toBe(before + 1);
		});

		it('writes the history at once on going to the background only', async () => {
			const { recorder, repository } = await buildHarness();
			repository.calls.length = 0;

			recorder.appStateChanged('unfocused');
			recorder.appStateChanged('active');
			recorder.appStateChanged('background');

			expect(repository.calls).toEqual(['flush']);
		});
	});

	describe('ending a session', () => {
		it('ends it at the time of a reset, and keeps the journal entry until it is written', async () => {
			const repository = fakeRepository();
			const {
				driver,
				entries,
				environment,
				row
			} = await buildHarness({ repository });
			driver.start(NOTE);
			environment.time += MINUTE;
			repository.holdWrites = true;

			driver.reset();
			await settle();
			const held = entries();
			repository.persist();
			await settle();

			expect(row()).toMatchObject({ ended_at: T0 + MINUTE, running_ms: MINUTE });
			expect(held).toMatchObject([{ endedAt: T0 + MINUTE }]);
			expect(entries()).toEqual([]);
		});

		it('keeps the final row when the session is used again', async () => {
			const {
				driver,
				environment,
				repository,
				row
			} = await buildHarness();
			driver.start(NOTE);
			environment.time += MINUTE;
			driver.reset();

			driver.start(NOTE);
			environment.time += MINUTE;
			driver.pause();

			expect(row('session-1')?.ended_at).toBe(T0 + MINUTE);
			expect(repository.records.size).toBe(2);
		});

		it('ends it at the time its note is deleted', async () => {
			const {
				driver,
				environment,
				row
			} = await buildHarness();
			driver.start(NOTE);
			environment.time += MINUTE;
			driver.pause();
			environment.time += MINUTE;

			driver.endSession(NOTE.path);

			expect(row()).toMatchObject({
				ended_at: T0 + 2 * MINUTE,
				note_path: NOTE.path,
				running_ms: MINUTE
			});
		});

		it('keeps an entry whose final write fails', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const repository = fakeRepository();
			const {
				driver,
				entries,
				environment
			} = await buildHarness({ repository });
			driver.start(NOTE);
			environment.time += MINUTE;
			repository.failure = new Error('read failed');

			driver.reset();
			await settle();
			driver.start(NOTE);
			driver.reset();
			await settle();

			expect(entries().map((entry) => entry.session.log.id)).toEqual(['session-1', 'session-2']);
			expect(environment.notices).toEqual([OPEN_FAILED_MESSAGE]);
		});

		it('says nothing more about a refused file', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const repository = fakeRepository();
			repository.refused = true;
			repository.failure = new Error('refused');

			const { environment } = await buildHarness({ repository });

			expect(environment.notices).toEqual([]);
		});

		describe('on quitting or unloading', () => {
			it('ends the session at that moment when the timer is not kept', async () => {
				const {
					driver,
					entries,
					environment,
					recorder,
					repository,
					row
				} = await buildHarness({ settings: { keepTimerState: false } });
				driver.start(NOTE);
				environment.time += MINUTE;

				await recorder.shutdown();
				await settle();

				expect(row()).toMatchObject({ ended_at: T0 + MINUTE, running_ms: MINUTE });
				expect(entries()).toEqual([]);
				expect(repository.calls.slice(-2)).toEqual(['upsert session-1', 'shutdown']);
			});

			it('leaves the session open and journalled when the timer is kept', async () => {
				const {
					driver,
					entries,
					environment,
					recorder,
					row
				} = await buildHarness({ settings: { keepTimerState: true } });
				driver.start(NOTE);
				environment.time += MINUTE;
				environment.notes.set(NOTE.path, buildSnapshot(180));

				await recorder.shutdown();

				expect(row()).toMatchObject({
					ended_at: null,
					final_words: 180,
					running_ms: MINUTE
				});
				expect(entries()).toMatchObject([{ endedAt: null }]);
			});

			it.each([[
				'ends',
				false,
				900
			],[
				'leaves open',
				true,
				100
			]])('%s a paused session with the figures that go with it', async (_name, keepTimerState, words) => {
				const {
					driver,
					environment,
					recorder,
					row
				} = await buildHarness({ settings: { keepTimerState } });
				driver.start(NOTE);
				environment.time += MINUTE;
				driver.pause();
				environment.time += MINUTE;
				environment.notes.set(NOTE.path, buildSnapshot(900, { markers: { ends: 0, starts: 1 }, mode: 'sentinel' }));
				// A journal save while paused must not carry the later edits into an open row.
				recorder.appStateChanged('unfocused');

				await recorder.shutdown();

				expect(row()).toMatchObject({
					final_words: words,
					flag_reason: 'markers_added',
					running_ms: MINUTE
				});
			});

			it('removes its written entry from the journal as it stands, keeping what a newer instance saved', async () => {
				const repository = fakeRepository();
				const {
					driver,
					entries,
					environment,
					journal,
					recorder
				} = await buildHarness({ repository, settings: { keepTimerState: false } });
				driver.start(NOTE);
				environment.time += MINUTE;
				repository.holdWrites = true;
				void recorder.shutdown();
				const newer = activeEntry({ id: 'newer' });
				journal.value = JSON.parse(JSON.stringify({ entries: [...entries(), newer] }));

				repository.persist();
				await settle();

				expect(entries().map((entry) => entry.session.log.id)).toEqual(['newer']);
			});

			it('writes once however often it is asked, and ignores what happens afterwards', async () => {
				const {
					driver,
					environment,
					recorder,
					repository,
					store
				} = await buildHarness({ settings: { keepTimerState: true } });
				driver.start(NOTE);
				environment.time += MINUTE;

				const first = recorder.shutdown();
				const second = recorder.shutdown();
				await first;
				repository.calls.length = 0;
				driver.pause();
				driver.reset();
				await store.updateSettings({ historyRetention: '30d', recordSessionHistory: false });
				recorder.appStateChanged('background');

				expect(second).toBe(first);
				expect(repository.calls).toEqual([]);
			});

			it('only closes the history when no session is recorded', async () => {
				const { recorder, repository } = await buildHarness();
				repository.calls.length = 0;

				await recorder.shutdown();

				expect(repository.calls).toEqual(['shutdown']);
			});
		});
	});

	describe('launch', () => {
		it('opens the history, ends rows left open and prunes, writing nothing for an empty journal', async () => {
			const { journal, repository } = await buildHarness();

			expect(repository.calls).toEqual([
				'prepare',
				'endOpen all',
				'prune'
			]);
			expect(journal.saves).toBe(0);
		});

		it('restores the journalled session, paused, over the saved timer', async () => {
			const {
				entries,
				repository,
				row,
				store
			} = await buildHarness({
				data: { timer: { mode: 'session', session: { accumulatedMs: 5 } } },
				journal: { entries: [activeEntry()] },
				settings: { keepTimerState: true }
			});

			expect(store.timer.session).toMatchObject({ accumulatedMs: MINUTE, startedAt: null });
			expect(store.timer.session.log?.id).toBe('journalled');
			expect(row('journalled')?.ended_at).toBeNull();
			expect(repository.calls).toEqual([
				'prepare',
				'upsert journalled',
				'endOpen journalled',
				'prune'
			]);
			expect(entries()).toHaveLength(1);
		});

		it('keeps recording a restored session in a new segment', async () => {
			const {
				driver,
				environment,
				repository
			} = await buildHarness({ journal: { entries: [activeEntry()] }, settings: { keepTimerState: true } });
			driver.start(NOTE);
			environment.time += MINUTE;
			driver.pause();

			expect(repository.records.get('journalled')?.segments).toHaveLength(2);
		});

		it('ends a session lost without warning at its last active time', async () => {
			const first = await buildHarness({ settings: { keepTimerState: false } });
			first.driver.start(NOTE);
			first.environment.time += MINUTE;
			first.environment.changeState('background');
			first.environment.time += 10 * MINUTE;

			const next = await buildHarness({ journal: first.journal.value, settings: { keepTimerState: false } });
			await settle();

			expect(next.row()).toMatchObject({ ended_at: T0 + MINUTE, running_ms: MINUTE });
			expect(next.store.timer.session.log).toBeUndefined();
			expect(next.entries()).toEqual([]);
		});

		it('loses no more than the time since the last periodic save', async () => {
			const first = await buildHarness();
			first.driver.start(NOTE);
			first.environment.time += MINUTE;
			first.environment.tick();
			first.environment.time += 30_000;

			const next = await buildHarness({ journal: first.journal.value });

			expect(next.row()?.running_ms).toBe(MINUTE);
		});

		it('restores without a record while recording is off, and ends the record', async () => {
			const {
				entries,
				row,
				store
			} = await buildHarness({
				data: { timer: { mode: 'session', session: { accumulatedMs: 5000 } } },
				journal: { entries: [activeEntry()] },
				settings: { keepTimerState: true, recordSessionHistory: false }
			});

			expect(store.timer.session).toMatchObject({ accumulatedMs: 5000 });
			expect(store.timer.session.log).toBeUndefined();
			expect(row('journalled')?.ended_at).toBe(T0 - 9 * MINUTE);
			expect(entries()).toEqual([]);
		});

		it('restores a 1.0.x timer unrecorded', async () => {
			const {
				driver,
				environment,
				repository,
				store
			} = await buildHarness({ data: { timer: { mode: 'session', session: { accumulatedMs: 5000, binding: { baselineWords: 3, path: NOTE.path } } } }, settings: { keepTimerState: true } });
			driver.start(NOTE);
			environment.time += MINUTE;
			driver.pause();

			expect(store.timer.session.log).toBeUndefined();
			expect(repository.records.size).toBe(0);
		});

		it('leaves another device\'s entries alone', async () => {
			const {
				entries,
				repository,
				store
			} = await buildHarness({ journal: { entries: [activeEntry({ deviceId: 'device-2' })] }, settings: { keepTimerState: true } });

			expect(store.timer.session.log).toBeUndefined();
			expect(repository.records.size).toBe(0);
			expect(entries()).toMatchObject([{ deviceId: 'device-2', endedAt: null }]);
		});

		it('starts with an empty journal when it cannot be read', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const journal = {get entries(): never {
				throw new Error('denied');
			} };

			const { repository } = await buildHarness({ journal });

			expect(repository.records.size).toBe(0);
		});

		it('says once that the journal cannot be saved', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const {
				driver,
				environment,
				journal
			} = await buildHarness();
			journal.fail = true;

			driver.start(NOTE);
			driver.pause();

			expect(environment.notices).toEqual([JOURNAL_FAILED_MESSAGE]);
		});
	});

	describe('turning recording off', () => {
		it('ends the row at that moment and lets the session carry on unrecorded', async () => {
			const {
				driver,
				entries,
				environment,
				repository,
				row,
				store
			} = await buildHarness();
			driver.start(NOTE);
			environment.time += MINUTE;

			await store.updateSettings({ recordSessionHistory: false });
			await settle();
			environment.time += MINUTE;
			driver.pause();

			expect(row()).toMatchObject({ ended_at: T0 + MINUTE, running_ms: MINUTE });
			expect(repository.records.get('session-1')?.segments).toMatchObject([{ ended_at: T0 + MINUTE }]);
			expect(store.timer.session.accumulatedMs).toBe(2 * MINUTE);
			expect(store.timer.session.log).toBeUndefined();
			expect(entries()).toEqual([]);
		});

		it('writes nothing when no session is recorded', async () => {
			const { repository, store } = await buildHarness();

			await store.updateSettings({ recordSessionHistory: false });

			expect(repository.records.size).toBe(0);
		});
	});

	describe('turning recording on during a session', () => {
		/**
		 * Starts a session with recording off, a minute ago.
		 *
		 * @returns The harness.
		 */
		async function buildUnrecorded() {
			const harness = await buildHarness({ settings: { recordSessionHistory: false } });
			harness.driver.start(NOTE);
			harness.environment.time += MINUTE;
			return harness;
		}

		it('restarts a running session on its note when asked, and records it', async () => {
			const {
				dialogs,
				entries,
				store
			} = await buildUnrecorded();

			await store.updateSettings({ recordSessionHistory: true });
			await settle();

			expect(dialogs.askedRunning).toBe(1);
			expect(store.timer.session).toMatchObject({ accumulatedMs: 0, startedAt: T0 + MINUTE });
			expect(store.timer.session.binding?.baselineWords).toBe(120);
			expect(entries()).toMatchObject([{ session: { log: { id: 'session-1' } } }]);
		});

		it('only resets a paused session when asked to restart', async () => {
			const { driver, store } = await buildUnrecorded();
			driver.pause();

			await store.updateSettings({ recordSessionHistory: true });
			await settle();

			expect(store.timer.session).toEqual({
				accumulatedMs: 0,
				binding: null,
				result: null,
				startedAt: null
			});
		});

		it('leaves the session unrecorded, and records the next, when asked to', async () => {
			const {
				dialogs,
				driver,
				environment,
				repository,
				store
			} = await buildUnrecorded();
			dialogs.running = 'next';

			await store.updateSettings({ recordSessionHistory: true });
			await settle();
			driver.pause();
			const unrecorded = repository.records.size;
			driver.reset();
			driver.start(NOTE);
			environment.time += MINUTE;
			driver.pause();

			expect(unrecorded).toBe(0);
			expect(repository.records.size).toBe(1);
		});

		it('asks nothing when no session is under way', async () => {
			const { dialogs, store } = await buildHarness({ settings: { recordSessionHistory: false } });

			await store.updateSettings({ recordSessionHistory: true });
			await settle();

			expect(dialogs.askedRunning).toBe(0);
		});

		it('leaves a new session alone when the old one was reset while the dialog was open', async () => {
			const {
				dialogs,
				driver,
				store
			} = await buildUnrecorded();
			dialogs.whileOpen = () => {
				driver.reset();
				driver.start(NOTE);
			};

			await store.updateSettings({ recordSessionHistory: true });
			await settle();

			expect(store.timer.session.log?.id).toBe('session-1');
			expect(store.timer.session.binding?.baselineWords).toBe(100);
		});

		it('says why when the history cannot be used', async () => {
			const {
				dialogs,
				environment,
				repository,
				store
			} = await buildUnrecorded();
			repository.refused = true;

			await store.updateSettings({ recordSessionHistory: true });
			await settle();

			expect(dialogs.askedRunning).toBe(0);
			expect(environment.notices).toEqual([UNUSABLE_MESSAGE]);
		});

		it('asks again after being turned off and on during a recorded session', async () => {
			const {
				dialogs,
				driver,
				store
			} = await buildHarness();
			driver.start(NOTE);
			dialogs.running = 'next';

			await store.updateSettings({ recordSessionHistory: false });
			await store.updateSettings({ recordSessionHistory: true });
			await settle();

			expect(dialogs.askedRunning).toBe(1);
		});
	});

	describe('clearing the history', () => {
		/**
		 * Records one finished session and leaves a second under way.
		 *
		 * @returns The harness.
		 */
		async function buildWithRunning() {
			const harness = await buildHarness();
			harness.driver.start(NOTE);
			harness.environment.time += MINUTE;
			harness.driver.reset();
			harness.driver.start(NOTE);
			harness.environment.time += MINUTE;
			harness.driver.pause();
			await settle();
			return harness;
		}

		it('deletes everything but the running session when asked to keep it', async () => {
			const {
				dialogs,
				entries,
				recorder,
				repository,
				store
			} = await buildWithRunning();
			dialogs.clear = 'keep-running';

			await recorder.clearHistory();

			expect(dialogs.askedClear).toEqual([true]);
			expect([...repository.records.keys()]).toEqual(['session-2']);
			expect(entries()).toHaveLength(1);
			expect(store.timer.session.log?.id).toBe('session-2');
		});

		it('deletes the running session too, and stops recording it', async () => {
			const {
				driver,
				entries,
				environment,
				recorder,
				repository,
				store
			} = await buildWithRunning();

			await recorder.clearHistory();
			driver.start(NOTE);
			environment.time += MINUTE;
			driver.pause();

			expect(repository.records.size).toBe(0);
			expect(entries()).toEqual([]);
			expect(store.timer.session.log).toBeUndefined();
			expect(store.timer.session.accumulatedMs).toBe(2 * MINUTE);
		});

		it('changes nothing when cancelled', async () => {
			const {
				dialogs,
				entries,
				recorder,
				repository
			} = await buildWithRunning();
			dialogs.clear = 'cancel';

			await recorder.clearHistory();

			expect(repository.records.size).toBe(2);
			expect(entries()).toHaveLength(1);
		});

		it('drops finished sessions still waiting in the journal', async () => {
			const repository = fakeRepository();
			repository.holdWrites = true;
			const {
				driver,
				entries,
				environment,
				recorder
			} = await buildHarness({ repository });
			driver.start(NOTE);
			environment.time += MINUTE;
			driver.reset();

			await recorder.clearHistory();

			expect(entries()).toEqual([]);
		});

		it('keeps a session that started while a dialog without that choice was open', async () => {
			const {
				dialogs,
				driver,
				entries,
				recorder,
				repository
			} = await buildHarness();
			dialogs.whileOpen = () => driver.start(NOTE);

			await recorder.clearHistory();

			expect(dialogs.askedClear).toEqual([false]);
			expect(repository.calls).toContain('clear session-1');
			expect(entries()).toHaveLength(1);
		});

		it('says when the history cannot be cleared', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const {
				environment,
				recorder,
				repository
			} = await buildHarness();
			repository.failure = new Error('refused');

			await recorder.clearHistory();

			expect(environment.notices).toEqual([CLEAR_FAILED_MESSAGE]);
		});
	});

	describe('retention', () => {
		it('prunes when the period changes, and says what a shorter one deleted', async () => {
			const {
				environment,
				repository,
				store
			} = await buildHarness();
			repository.pruned = 2;
			repository.calls.length = 0;

			await store.updateSettings({ historyRetention: '30d' });
			await settle();

			expect(repository.calls).toEqual(['prune']);
			expect(environment.notices).toEqual(['Word Census: deleted 2 sessions older than 30 days.']);
		});

		it('says nothing when a longer period is chosen, or a shorter one deletes nothing', async () => {
			const {
				environment,
				repository,
				store
			} = await buildHarness();
			repository.pruned = 1;

			await store.updateSettings({ historyRetention: '12m' });
			await settle();
			repository.pruned = 0;
			await store.updateSettings({ historyRetention: '60d' });
			await settle();

			expect(environment.notices).toEqual([]);
		});

		it('says once that an old active session is kept, and again when the period is shortened', async () => {
			const {
				driver,
				environment,
				store
			} = await buildHarness({ journal: { entries: [activeEntry({ session: buildSession({ id: 'old', startedAt: T0 - 100 * DAY }) as JournalEntry['session'] })] }, settings: { keepTimerState: true } });
			const atLaunch = [...environment.notices];

			driver.start(NOTE);
			environment.time += MINUTE;
			driver.pause();
			const afterWrite = [...environment.notices];
			await store.updateSettings({ historyRetention: '30d' });
			await settle();

			expect(atLaunch).toEqual([ACTIVE_KEPT_MESSAGE]);
			expect(afterWrite).toEqual([ACTIVE_KEPT_MESSAGE]);
			expect(environment.notices).toEqual([ACTIVE_KEPT_MESSAGE, ACTIVE_KEPT_MESSAGE]);
		});

		it('says nothing about a session newer than the cutoff', async () => {
			const {
				driver,
				environment,
				store
			} = await buildHarness();
			driver.start(NOTE);
			driver.pause();

			await store.updateSettings({ historyRetention: '30d' });
			await settle();

			expect(environment.notices).toEqual([]);
		});
	});
});
