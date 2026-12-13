/** @file Exported interfaces of the status bar item. */

import type { NoteInfo } from './counting';
import type { Store } from './settings';

/******************************************************************************
 * Interfaces
 *****************************************************************************/

/** The text and tooltip the status bar item shows. */
export interface StatusBarContent {
	text: string;
	tooltip: string;
}

/** The status bar controller's lifetime. */
export interface StatusBarController {
	/** Shows the active note's count and keeps it current. Starting again restarts it. */
	start(): void;
	/** Stops watching and hides the item. Safe to call when not started. */
	stop(): void;
}

/** What a status bar controller needs from the rest of the plugin. */
export interface StatusBarControllerDeps {
	display: StatusBarDisplay;
	/** The active note and its count, or null when no Markdown note is open. */
	readNote(): Promise<NoteInfo | null>;
	store: Store;
	/** Calls `handler` whenever the note, its text or a setting changes. Returns the stop function. */
	watchNotes(handler: () => void): () => void;
}

/** The status bar item, reduced to what the controller does with it. */
export interface StatusBarDisplay {
	hide(): void;
	show(text: string, tooltip: string): void;
}
