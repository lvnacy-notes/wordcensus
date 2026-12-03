/**
 * @file Runs the timer in real time and reports what happens to the session.
 *
 * It ticks once a second while any run is running and not at all otherwise,
 * re-checks when the app returns from the background, notifies the user when a
 * countdown finishes, and saves after every user action and whenever the app
 * goes to the background. A recorded session's segment is split at every
 * change of app state, and a checkpoint is reported every minute it runs.
 * Scheduling, the clock, the app state, the session note's figures and notices
 * are passed in; it imports nothing from Obsidian.
 */

import {
	endSession,
	isRunning,
	isSessionActive,
	pauseTimer,
	rebindSession,
	resetTimer,
	setCountdownDuration,
	splitSession,
	startTimer,
	tickTimer,
	withoutRecord
} from './timer';
import {
	createSessionLog,
	markActive,
	observe,
	openSegment,
	reviewMarkers
} from '../history/session-log';
import type {
	AppState,
	DriverEnvironment,
	SessionBinding,
	SessionEvent,
	SessionEventKind,
	SessionRun,
	SessionStart,
	Store,
	TimerDriver,
	TimerMode,
	TimerState
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The longest a running recorded session goes without a checkpoint, in milliseconds. */
const CHECKPOINT_MS = 60_000;

/** The notice shown when a countdown finishes. */
const COUNTDOWN_FINISHED_MESSAGE = 'Word Census: countdown finished.';

/** The notice shown when the timer cannot be saved. */
const SAVE_FAILED_MESSAGE = 'Word Census: failed to save the timer.';

/** The notice shown when a session ends because its note was deleted. */
const SESSION_ENDED_MESSAGE = 'Word Census: the session\'s note was deleted, so the session has ended.';

/** The interval between ticks, in milliseconds. */
const TICK_MS = 1000;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Builds the binding for a session starting on a note.
 *
 * @param request - The note, with its figures now.
 * @returns The note's path and the baselines, which are null or absent when its region is missing.
 */
function bindingFor(request: SessionStart): SessionBinding {
	const { counts } = request.snapshot;
	if (counts === null) {
		return { baselineWords: null, path: request.path };
	}
	const { words, ...baselineCharacters } = counts;
	return {
		baselineCharacters,
		baselineWords: words,
		path: request.path
	};
}

/**
 * Creates the driver for the store's timer. Call `begin` to start ticking and
 * saving, and `end` to stop and drop all listeners.
 *
 * @param store - The store holding the timer.
 * @param environment - Scheduling, the clock, the app state, the session note's figures, and notices.
 * @returns The timer driver.
 */
export function createTimerDriver(store: Store, environment: DriverEnvironment): TimerDriver {
	const listeners = new Set<() => void>();
	const sessionListeners = new Set<(event: SessionEvent) => void>();
	let appState: AppState = environment.appState();
	let cancelTicking: (() => void) | null = null;
	let checkpointedAt = environment.now();

	/** Notifies every listener. */
	const emit = (): void => {
		for (const listener of [...listeners]) {
			listener();
		}
	};

	/** Reports something that happened to the session. */
	const report = (
		kind: SessionEventKind,
		before: SessionRun,
		after: SessionRun,
		at: number
	): void => {
		checkpointedAt = at;
		for (const listener of [...sessionListeners]) {
			listener({
				after,
				at,
				before,
				kind
			});
		}
	};

	/**
	 * The timer with the session note's latest figures stored in its record and
	 * its markers checked, for a segment boundary or the session's end.
	 */
	const observed = (): TimerState => {
		const { timer } = store;
		const { binding, log } = timer.session;
		if (binding === null || log === undefined) {
			return timer;
		}
		const next = reviewMarkers(observe(log, environment.snapshot(binding.path)));
		return next === log ? timer : { ...timer, session: { ...timer.session, log: next } };
	};

	/** Saves the store, notifying the user on failure. */
	const saveQuietly = (): void => {
		store.save().catch(() => environment.notify(SAVE_FAILED_MESSAGE));
	};

	/** Starts ticking while any run is running, and stops otherwise. */
	const syncTicking = (): void => {
		const {
			countdown,
			session,
			stopwatch
		} = store.timer;
		const needed = [
			stopwatch,
			countdown,
			session
		].some(isRunning);
		if (needed && cancelTicking === null) {
			cancelTicking = environment.schedule(check, TICK_MS);
		} else if (!needed && cancelTicking !== null) {
			cancelTicking();
			cancelTicking = null;
		}
	};

	/**
	 * Adopts a changed timer: updates ticking, runs `announce`, saves, and
	 * notifies.
	 */
	const commit = (next: TimerState, announce?: () => void): void => {
		store.replaceTimer(next);
		syncTicking();
		announce?.();
		saveQuietly();
		emit();
	};

	/** Adopts a changed timer, ignoring an unchanged one. */
	const commitChange = (next: TimerState): void => {
		if (next !== store.timer) {
			commit(next);
		}
	};

	/**
	 * Reports a checkpoint. A running session's latest figures are stored in its
	 * record. A paused one keeps the figures of its pause, though its markers are
	 * still checked.
	 */
	const checkpoint = (): void => {
		const running = isRunning(store.timer.session);
		const timer = running ? observed() : store.timer;
		const { binding, log } = timer.session;
		if (log === undefined) {
			return;
		}
		const now = environment.now();
		const snapshot = running || binding === null ? null : environment.snapshot(binding.path);
		const next: SessionRun = { ...timer.session, log: running ? markActive(log, now) : reviewMarkers(log, snapshot) };
		store.replaceTimer({ ...timer, session: next });
		report(
			'checkpoint',
			next,
			next,
			now
		);
	};

	/** Advances the timer to the current time, notifying the user if a countdown finished, and checkpoints a session when due. */
	function check(): void {
		const before = store.timer;
		const after = tickTimer(before, environment.now());
		if (after !== before) {
			environment.notify(COUNTDOWN_FINISHED_MESSAGE);
			commit(after);
		}
		const { session } = store.timer;
		if (isRunning(session) && environment.now() - checkpointedAt >= CHECKPOINT_MS) {
			checkpoint();
		}
		if (after === before) {
			emit();
		}
	}

	/** Splits a running recorded session at the new app state, and saves on going to the background. */
	const changeAppState = (next: AppState): void => {
		appState = next;
		// Ticks may not have run while the app was away.
		if (next !== 'background') {
			check();
		}
		const now = environment.now();
		const timer = observed();
		const session = splitSession(
			timer.session,
			now,
			next
		);
		if (session !== timer.session) {
			commit({ ...timer, session }, () => report(
				'state',
				timer.session,
				session,
				now
			));
		} else if (next === 'background') {
			saveQuietly();
		}
	};

	/** Gives a session that has just started its counting settings and, when recording, its record. */
	const openRecord = (
		previous: SessionRun,
		session: SessionRun,
		request: SessionStart | undefined,
		now: number
	): SessionRun => {
		let next = session;
		if (!isSessionActive(previous)) {
			const seed = environment.newLog();
			next = {
				...next,
				...(request === undefined ? {} : { counting: request.counting }),
				...(seed === null ? {} : {log: createSessionLog(
					seed,
					now,
					request?.snapshot ?? null
				)})
			};
		}
		const { binding, log } = next;
		if (log === undefined) {
			return next;
		}
		const latest = isSessionActive(previous) && binding !== null ? environment.snapshot(binding.path) : null;
		return {...next, log: openSegment(
			observe(log, latest),
			now,
			appState
		) };
	};

	return {
		/** Watches the app state and starts ticking if a run is running. */
		begin(): void {
			appState = environment.appState();
			environment.onAppState(changeAppState);
			syncTicking();
			check();
		},
		checkpoint,
		/** Stops ticking and drops all listeners. */
		end(): void {
			cancelTicking?.();
			cancelTicking = null;
			listeners.clear();
			sessionListeners.clear();
		},
		/** Ends the session if its note is `path` or inside it, notifying the user. */
		endSession(path: string): void {
			const timer = observed();
			const { binding } = timer.session;
			if (binding === null) {
				return;
			}
			const now = environment.now();
			const after = endSession(
				timer,
				path,
				now,
				environment.snapshot(binding.path)?.counts?.words ?? null
			);
			if (after === timer) {
				return;
			}
			environment.notify(SESSION_ENDED_MESSAGE);
			commit(after, () => report(
				'deleted',
				timer.session,
				after.session,
				now
			));
		},
		/** The session with the note's latest figures stored in its record, as it would end now. */
		latestSession: () => observed().session,
		/** Calls `listener` after each session event; returns a function that unsubscribes it. */
		onSession(listener: (event: SessionEvent) => void): () => void {
			sessionListeners.add(listener);
			return () => {
				sessionListeners.delete(listener);
			};
		},
		/** Pauses the selected mode. */
		pause(): void {
			const { mode, session } = store.timer;
			const timer = mode === 'session' && isRunning(session) ? observed() : store.timer;
			const now = environment.now();
			const after = pauseTimer(timer, now);
			if (after === timer) {
				return;
			}
			const paused = after.session !== timer.session;
			commit(after, paused
				? () => report(
					'pause',
					timer.session,
					after.session,
					now
				)
				: undefined);
		},
		/** Follows the session's note from `oldPath` to `newPath`. */
		rebind(oldPath: string, newPath: string): void {
			commitChange(rebindSession(
				store.timer,
				oldPath,
				newPath
			));
		},
		/** Resets the selected mode. */
		reset(): void {
			const timer = store.timer.mode === 'session' ? observed() : store.timer;
			const now = environment.now();
			const after = resetTimer(timer);
			commit(after, timer.mode === 'session' && isSessionActive(timer.session)
				? () => report(
					'reset',
					timer.session,
					after.session,
					now
				)
				: undefined);
		},
		/** Resets the session and starts it again if it was running, leaving the selected mode as it is. */
		restartSession(request?: SessionStart): void {
			const timer = observed();
			const { session } = timer;
			if (!isSessionActive(session)) {
				return;
			}
			const now = environment.now();
			const running = isRunning(session);
			const cleared = resetTimer({ ...timer, mode: 'session' });
			const announceReset = (): void => report(
				'reset',
				session,
				cleared.session,
				now
			);
			if (!running) {
				commit({ ...cleared, mode: timer.mode }, session.log === undefined ? undefined : announceReset);
				return;
			}
			const started = startTimer(
				cleared,
				now,
				request === undefined ? undefined : bindingFor(request)
			);
			const next = openRecord(
				cleared.session,
				started.session,
				request,
				now
			);
			commit({
				...started,
				mode: timer.mode,
				session: next
			}, () => {
				if (session.log !== undefined) {
					announceReset();
				}
				report(
					'start',
					cleared.session,
					next,
					now
				);
			});
		},
		/** Selects a mode without stopping or resetting anything. */
		selectMode(mode: TimerMode): void {
			commit({ ...store.timer, mode });
		},
		/** Sets the countdown's duration, in milliseconds. */
		setCountdownDuration(durationMs: number): void {
			commitChange(setCountdownDuration(store.timer, durationMs));
		},
		/** Starts or resumes the selected mode, starting a new session on `request`'s note. */
		start(request?: SessionStart): void {
			const before = store.timer;
			const now = environment.now();
			const started = startTimer(
				before,
				now,
				request === undefined ? undefined : bindingFor(request)
			);
			if (started === before) {
				return;
			}
			if (started.mode !== 'session') {
				commit(started);
				return;
			}
			const session = openRecord(
				before.session,
				started.session,
				request,
				now
			);
			commit({ ...started, session }, () => report(
				'start',
				before.session,
				session,
				now
			));
		},
		/** Calls `listener` after each change; returns a function that unsubscribes it. */
		subscribe(listener: () => void): () => void {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		/** Removes the session's record and returns the session as it stood, closed as of now. */
		takeRecord(): SessionRun | null {
			const timer = observed();
			if (timer.session.log === undefined) {
				return null;
			}
			const taken = pauseTimer({ ...timer, mode: 'session' }, environment.now()).session;
			commit({ ...timer, session: withoutRecord(timer.session) });
			return taken;
		}
	};
}