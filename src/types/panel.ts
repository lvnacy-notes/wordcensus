/** @file Exported constants and interfaces of the sidebar panel. */

import type {
	CountOptions,
	NoteInfo,
	PanelSummary
} from './counting';
import type { DisplayOptions, Store } from './settings';
import type {
	SessionBaselines,
	TimerDriver,
	TimerMode,
	TimerState
} from './timer';

/******************************************************************************
 * Declared Variables
 *****************************************************************************/

/** The view type registered for the panel. */
export const VIEW_TYPE = 'wordcensus-panel';

/******************************************************************************
 * Interfaces
 *****************************************************************************/

/** An analog clock face that can be redrawn. */
export interface ClockFace {
	update(model: ClockModel): void;
}

/** What the clock face draws. */
export interface ClockModel {
	/** Milliseconds shown by the hands: elapsed time, or time remaining for a countdown. */
	ms: number;
	/** Fraction of a countdown still remaining, from 0 to 1, or null for modes without a wedge. */
	wedge: number | null;
}

/** One label and value shown below the clock. */
export interface DataRow {
	label: string;
	value: string;
}

/** Hand rotations in degrees clockwise from twelve o'clock. */
export interface HandAngles {
	hour: number;
	minute: number;
	second: number;
}

/** A rendered sidebar panel. */
export interface Panel {
	/** Removes the panel from the page. */
	destroy(): void;
	update(model: PanelModel): void;
}

/** The callbacks a panel invokes when the user acts. */
export interface PanelActions {
	onDuration(minutes: number): void;
	onMode(mode: TimerMode): void;
	onReset(): void;
	onToggle(): void;
}

/** Opens and closes the sidebar panel's content in a host element. */
export interface PanelController {
	/** Releases every subscription and removes the panel. Safe to call when not open. */
	close(): void;
	/** Renders the panel into `host`, replacing any panel already open. */
	open(host: HTMLElement): void;
}

/** What a panel controller needs from the rest of the plugin. */
export interface PanelControllerDeps {
	driver: TimerDriver;
	now(): number;
	/**
	 * Counts a note's region: the note at `path`, or the active note when
	 * omitted. Null when there is no such note.
	 */
	readNote(path?: string): Promise<NoteInfo | null>;
	/** Counts the note at `path` every way, for a session starting on it. Null when there is no such note. */
	readBaselines(path: string): Promise<SessionBaselines | null>;
	store: Store;
	/** Calls `handler` whenever the active note, its text or a setting changes. Returns the stop function. */
	watchNotes(handler: () => void): () => void;
}

/** The inputs that determine a panel model. */
export interface PanelInput {
	active: NoteInfo | null;
	/** The note the session is bound to, with its current count, or null when unbound. */
	bound: NoteInfo | null;
	/** The settings the figures are shown with. */
	display: DisplayOptions;
	now: number;
	/** The counting options the notes are counted with. */
	options: CountOptions;
	timer: TimerState;
}

/** Everything the panel shows, ready to render. */
export interface PanelModel {
	clock: ClockModel;
	/** The countdown length in whole minutes, or null when the countdown is not the selected mode. */
	durationMinutes: number | null;
	durationEditable: boolean;
	mode: TimerMode;
	/** True when the selected run is running. */
	running: boolean;
	/** True when the selected mode is a countdown that has run out and awaits reset. */
	startDisabled: boolean;
	rows: DataRow[];
	summary: PanelSummary;
}
