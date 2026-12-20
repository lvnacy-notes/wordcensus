/** @file Exported constants, types and interfaces of the timer and sessions. */

import type {
	NoteInfo,
	RegionSnapshot,
	TextCounts
} from './counting';
import type { Store } from './settings';

/******************************************************************************
 * Declared Variables
 *****************************************************************************/

/** Milliseconds in a minute. */
export const MINUTE_MS = 60_000;

/** The countdown length of a new timer, in milliseconds. */
export const DEFAULT_COUNTDOWN_MS = 25 * MINUTE_MS;

/** The longest allowed countdown, in milliseconds. */
export const MAX_COUNTDOWN_MS = 24 * 60 * MINUTE_MS;

/** The shortest allowed countdown, in milliseconds. */
export const MIN_COUNTDOWN_MS = 1000;

/** Every timer mode, in display order. */
export const TIMER_MODES: readonly TimerMode[] = [
	'stopwatch',
	'countdown',
	'session'
];

/******************************************************************************
 * Types
 *****************************************************************************/

/**
 * A session note's region counted every way at the start of the session: one
 * entry for each choice of include code blocks, footnotes and embeds, keyed as
 * `choiceKey` gives it. An entry is null when the region was missing.
 */
export type SessionBaselines = Record<string, TextCounts | null>;

export type TimerMode = 'stopwatch' | 'countdown' | 'session';

/******************************************************************************
 * Interfaces
 *****************************************************************************/

export interface CountdownRun extends Run {
	durationMs: number;
}

export interface DriverEnvironment {
	notify(message: string): void;
	now(this: void): number;
	/** Calls `handler` each time the app goes to the background. */
	onBackground(handler: () => void): void;
	/** Calls `handler` each time the app returns to the foreground. */
	onForeground(handler: () => void): void;
	/** Calls `handler` every `intervalMs` until the returned function is called. */
	schedule(handler: () => void, intervalMs: number): () => void;
	/** The latest figures of the session's note at `path`, or null when they have not been read. */
	snapshot(path: string): RegionSnapshot | null;
}

/** The latest figures read for the session's note. */
export interface LastCounts {
	/** Follows the remembered note when it, or a folder holding it, is moved or renamed. */
	move(oldPath: string, newPath: string): void;
	/** The figures remembered for the note at `path`, or null if none are. */
	recall(path: string): RegionSnapshot | null;
	/** Remembers the figures of the note at `path`, replacing any held before. */
	remember(path: string, snapshot: RegionSnapshot): void;
}

/** The time-keeping core shared by every mode. */
export interface Run {
	/** Milliseconds accumulated before the current stretch began. */
	accumulatedMs: number;
	/** When the current stretch began, or null when paused or idle. */
	startedAt: number | null;
}

/** The note a session measures its words against. */
export interface SessionBinding {
	/**
	 * The region's figures when the session started, for every choice of what
	 * to include. Absent in a session saved by 1.0.x.
	 */
	baselines?: SessionBaselines;
	/**
	 * The region's word count when a session saved by 1.0.x started, or null
	 * when the region was missing. Used whatever the choices, and only when
	 * `baselines` is absent.
	 */
	baselineWords?: number | null;
	path: string;
}

/** What a session reported when its note was deleted and it ended. */
export interface SessionResult {
	/** The note the session was bound to. */
	path: string;
	/** Words per minute at the end, or null when the last count was unknown. */
	wordsPerMinute: number | null;
	/** Net words at the end, or null when the last count was unknown. */
	wordsWritten: number | null;
}

export interface SessionRun extends Run {
	binding: SessionBinding | null;
	/** Set when the session ended because its note was deleted. Cleared by reset. */
	result: SessionResult | null;
}

/** The note a session is asked to start on. */
export interface SessionStart extends SessionBinding {
	/** The note's region counted every way, now. */
	baselines: SessionBaselines;
}

export interface SessionStats {
	elapsedMs: number;
	/** Net words since the session started (negative if text was removed), or null for an unbound session. */
	wordsWritten: number | null;
	/** Words per minute of running time, or null for an unbound session. */
	wordsPerMinute: number | null;
}

/** Keeps the latest figures of the session's note in memory. */
export interface SessionTracker {
	/** Reads the session's note now and whenever notes change. */
	begin(): void;
	/** Stops following changes. */
	end(): void;
	/** Follows the note when it, or a folder holding it, is moved or renamed. */
	move(oldPath: string, newPath: string): void;
	/** The latest figures read for the note at `path`, or null if none were. */
	snapshot(path: string): RegionSnapshot | null;
	/** Reads the note again if the session has moved to a different one. */
	sync(): void;
}

/** What a session tracker needs from the rest of the plugin. */
export interface SessionTrackerDeps {
	/** Counts the note at `path` with the current settings. Null when there is no such note. */
	read(path: string): Promise<NoteInfo | null>;
	store: Store;
	/** Calls `handler` whenever the session's note, its text or a setting changes. Returns the stop function. */
	watch(handler: () => void): () => void;
}

export interface TimerDriver {
	/** Checks the timer now and starts watching for the app returning to the foreground. */
	begin(): void;
	/** Stops ticking and drops every subscriber. */
	end(): void;
	/**
	 * Ends the session if its note is at `path` or inside that folder, because
	 * it was deleted: pauses it, unbinds it and keeps its final figures.
	 */
	endSession(path: string): void;
	pause(): void;
	/** Follows the session's note when it, or a folder holding it, is moved or renamed. */
	rebind(oldPath: string, newPath: string): void;
	reset(): void;
	selectMode(mode: TimerMode): void;
	setCountdownDuration(durationMs: number): void;
	/** Starts or resumes the selected mode. A session starts on `request`'s note the first time. */
	start(request?: SessionStart): void;
	/** Calls `listener` after every tick and every state change. Returns the unsubscribe function. */
	subscribe(this: void, listener: () => void): () => void;
}

export interface TimerState {
	mode: TimerMode;
	stopwatch: Run;
	countdown: CountdownRun;
	session: SessionRun;
}