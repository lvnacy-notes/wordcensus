/**
 * @file Keeps the session journal and the history in step with the timer:
 * writes rows as sessions pause, change and end, recovers the journal at
 * launch, and carries out the history settings. The timer, storage, dialogs,
 * clock and notices are passed in; it imports nothing from Obsidian.
 */

import { snapshotOf } from '../counting/note-count';
import { isSessionActive, pauseTimer } from '../timer/timer';
import {
	normalizeJournal,
	putEntry,
	recoverJournal,
	removeEntry
} from './journal';
import {
	RETENTION_PERIODS,
	isShorter,
	retentionCutoff
} from './retention';
import { buildSessionRecord } from './session-record';
import type {
	JournalEntry,
	Recorder,
	RecorderDeps,
	SessionEvent,
	SessionRecord,
	SessionRun
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The notice shown when an active session is older than the retention period. */
export const ACTIVE_KEPT_MESSAGE = 'Word Census: the active session started before the history retention cutoff. Its data is kept while it is active, and for the full retention period after it ends.';

/** The notice shown when the history cannot be cleared. */
export const CLEAR_FAILED_MESSAGE = 'Word Census: failed to clear the session history.';

/** The notice shown when the journal cannot be saved. */
export const JOURNAL_FAILED_MESSAGE = 'Word Census: failed to save the session journal. A session may be lost if Obsidian closes unexpectedly.';

/** The notice shown when the history cannot be opened for now. */
export const OPEN_FAILED_MESSAGE = 'Word Census: the session history could not be opened. Sessions are kept in the journal until it can be.';

/** The notice shown when recording is turned on but the history file is refused. */
export const UNUSABLE_MESSAGE = 'Word Census: sessions are not being recorded, because the history file cannot be used.';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Creates the recorder. Call `begin` before the timer driver begins.
 *
 * @param deps - The timer, storage, dialogs, note access, clock, ids and notices.
 * @returns The recorder.
 */
export function createRecorder(deps: RecorderDeps): Recorder {
	const {
		driver,
		repository,
		store
	} = deps;
	let journal: JournalEntry[] = [];
	let recording = false;
	let retention = store.settings.historyRetention;
	let closing: Promise<void> | null = null;
	let keptNoticed = false;
	let journalNoticed = false;
	let openNoticed = false;
	let release: (() => void)[] = [];

	/** Saves the journal, saying so once if it cannot be. */
	const saveJournal = (): void => {
		try {
			deps.journal.save({ entries: journal });
		} catch (error) {
			console.error('Word Census: failed to save the session journal', error);
			if (!journalNoticed) {
				journalNoticed = true;
				deps.notify(JOURNAL_FAILED_MESSAGE);
			}
		}
	};

	/** Reads the journal; storage that cannot be read gives an empty one. */
	const loadJournal = (): JournalEntry[] => {
		try {
			return normalizeJournal(deps.journal.load());
		} catch (error) {
			console.error('Word Census: failed to read the session journal', error);
			return [];
		}
	};

	/** Logs a history failure, and says once if the history cannot be opened. A refused file has its own notice. */
	const reportFailure = (error: unknown): void => {
		console.error('Word Census: the session history is not available', error);
		if (!openNoticed && repository.usable()) {
			openNoticed = true;
			deps.notify(OPEN_FAILED_MESSAGE);
		}
	};

	/** Says, once until the period is shortened, that an old active session is being kept. */
	const noticeKept = (): void => {
		const { log } = store.timer.session;
		if (!keptNoticed && log !== undefined && log.startedAt < retentionCutoff(deps.now(), store.settings.historyRetention)) {
			keptNoticed = true;
			deps.notify(ACTIVE_KEPT_MESSAGE);
		}
	};

	/** Builds the journal entry of a recorded session as it stands at `at`, or null when it is unrecorded. */
	const entryFor = (
		session: SessionRun,
		at: number,
		endedAt: number | null
	): JournalEntry | null => {
		const paused = pauseTimer({
			...store.timer,
			mode: 'session',
			session
		}, at).session;
		const { log } = paused;
		return log === undefined
			? null
			: {
				deviceId: deps.deviceId,
				endedAt,
				session: { ...paused, log }
			};
	};

	/** Writes an entry's session to the history. An ended entry leaves the journal once it is on disk. */
	const write = (entry: JournalEntry): void => {
		const { id, lastActiveAt } = entry.session.log;
		// An entry always has a record.
		const record = buildSessionRecord(entry.session, {
			at: entry.endedAt ?? lastActiveAt,
			deviceId: entry.deviceId,
			endedAt: entry.endedAt
		}) as SessionRecord;
		repository.upsert([record]).then(() => {
			if (entry.endedAt !== null) {
				// Once closed, a newer instance of the plugin may have saved the journal since.
				journal = removeEntry(closing === null ? journal : loadJournal(), id);
				saveJournal();
			}
		}, reportFailure);
	};

	/** Journals a recorded session and, when asked, writes it. */
	const keep = (entry: JournalEntry | null, andWrite: boolean): void => {
		if (entry === null) {
			return;
		}
		journal = putEntry(journal, entry);
		saveJournal();
		if (andWrite) {
			write(entry);
			noticeKept();
		}
	};

	/** Ends a session's record at `at`. */
	const end = (session: SessionRun, at: number): void => keep(entryFor(
		session,
		at,
		at
	), true);

	/** Records what happened to the session. */
	const handle = (event: SessionEvent): void => {
		if (closing !== null) {
			return;
		}
		const {
			after,
			at,
			before,
			kind
		} = event;
		if (kind === 'reset' || kind === 'deleted') {
			end(before, at);
			return;
		}
		keep(entryFor(
			after,
			at,
			null
		), kind === 'pause' || kind === 'state');
	};

	/** Tells whether the session is active, unrecorded, and recording is on. */
	const canRestart = (): boolean => {
		const { session } = store.timer;
		return closing === null
			&& store.settings.recordSessionHistory
			&& session.log === undefined
			&& isSessionActive(session);
	};

	/** Offers to restart a session that started before recording was on. */
	const offerRestart = async (): Promise<void> => {
		if (!canRestart() || await deps.askRunning() !== 'restart' || !canRestart()) {
			return;
		}
		const path = store.timer.session.binding?.path;
		const note = path === undefined ? null : await deps.readNote(path);
		if (!canRestart()) {
			return;
		}
		driver.restartSession(note === null
			? undefined
			: {
				counting: note.counting,
				path: note.path,
				snapshot: snapshotOf(note.count)
			});
	};

	/** Checks that the history can be used, then deals with a session already under way. */
	const turnOn = async (): Promise<void> => {
		if (!repository.usable()) {
			deps.notify(UNUSABLE_MESSAGE);
			return;
		}
		await repository.prepare().catch(reportFailure);
		if (repository.usable()) {
			await offerRestart();
		}
	};

	/** Ends the record of a session under way; the session carries on. */
	const turnOff = (): void => {
		const taken = driver.takeRecord();
		if (taken !== null) {
			end(taken, deps.now());
		}
	};

	/** Prunes to a new retention period, saying what a shorter one deleted. */
	const applyRetention = async (shorter: boolean): Promise<void> => {
		const removed = await repository.prune();
		if (shorter && removed > 0) {
			const { label } = RETENTION_PERIODS[store.settings.historyRetention];
			deps.notify(`Word Census: deleted ${ removed } ${ removed === 1 ? 'session' : 'sessions' } older than ${ label }.`);
		}
	};

	/** Carries out a change to the history settings. */
	const settingsChanged = (): void => {
		if (closing !== null) {
			return;
		}
		const { historyRetention, recordSessionHistory } = store.settings;
		if (recordSessionHistory !== recording) {
			recording = recordSessionHistory;
			if (recording) {
				turnOn().catch((error: unknown) => {
					console.error('Word Census: failed to turn on session recording', error);
				});
			} else {
				turnOff();
			}
		}
		if (historyRetention !== retention) {
			const shorter = isShorter(
				historyRetention,
				retention,
				deps.now()
			);
			retention = historyRetention;
			applyRetention(shorter).catch(reportFailure);
			if (shorter) {
				keptNoticed = false;
				noticeKept();
			}
		}
	};

	/** Writes the active session for the last time. */
	const close = (): Promise<void> => {
		// Stores the latest figures and journals the session.
		driver.checkpoint();
		const now = deps.now();
		const ending = !store.settings.keepTimerState;
		const entry = entryFor(
			// A session that ends takes the note's figures as they are now.
			ending ? driver.latestSession() : store.timer.session,
			now,
			ending ? now : null
		);
		if (entry !== null) {
			journal = putEntry(journal, entry);
			saveJournal();
			write(entry);
		}
		return repository.shutdown();
	};

	return {
		/** Journals each change of app state, and writes the history on going to the background. */
		appStateChanged(state): void {
			driver.checkpoint();
			if (state === 'background' && closing === null) {
				repository.flush().catch(reportFailure);
			}
		},
		/** Recovers the journal and queues what it holds, ahead of anything the timer does. */
		begin(): void {
			const {
				historyRetention,
				keepTimerState,
				recordSessionHistory
			} = store.settings;
			recording = recordSessionHistory;
			retention = historyRetention;
			const recovery = recoverJournal(loadJournal(), { deviceId: deps.deviceId, restore: keepTimerState && recordSessionHistory });
			journal = recovery.entries;
			const { restored } = recovery;
			if (restored !== null) {
				store.replaceTimer({ ...store.timer, session: restored.session });
			}
			if (journal.length > 0) {
				saveJournal();
			}
			release = [driver.onSession(handle), store.subscribe(settingsChanged)];
			repository.prepare().catch(reportFailure);
			for (const entry of journal) {
				if (entry.deviceId === deps.deviceId) {
					write(entry);
				}
			}
			repository.endOpenSessions(restored?.session.log.id ?? null).catch(reportFailure);
			repository.prune().catch(reportFailure);
			noticeKept();
		},
		/** Asks, then deletes this device's history and the journal's copies of it. */
		async clearHistory(): Promise<void> {
			const offered = store.timer.session.log !== undefined;
			const choice = await deps.askClear(offered);
			if (choice === 'cancel') {
				return;
			}
			if (offered && choice === 'all') {
				driver.takeRecord();
			}
			// A session still being recorded is kept.
			const kept = store.timer.session.log?.id;
			const cleared = journal.map((entry) => entry.session.log.id).filter((id) => id !== kept);
			journal = cleared.reduce(removeEntry, journal);
			saveJournal();
			await repository.clear(kept).catch((error: unknown) => {
				console.error('Word Census: failed to clear the session history', error);
				deps.notify(CLEAR_FAILED_MESSAGE);
			});
		},
		/** A seed for a new record while recording is on and the history can be used. */
		newLog: () => store.settings.recordSessionHistory && repository.usable()
			? { id: deps.newId(), wordsPerPage: store.settings.wordsPerPage }
			: null,
		/** Writes the active session for the last time. */
		shutdown(): Promise<void> {
			if (closing === null) {
				for (const stop of release.splice(0)) {
					stop();
				}
				closing = close();
			}
			return closing;
		}
	};
}
