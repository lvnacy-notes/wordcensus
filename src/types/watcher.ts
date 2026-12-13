/** @file Exported interfaces of the note watcher. */

/******************************************************************************
 * Interfaces
 *****************************************************************************/

/** A function whose calls are delayed and merged into one, and that can be cancelled. */
export interface Debounced {
	(): void;
	cancel(): void;
}

/**
 * One shared watcher over the vault, so the panel, the status bar and every
 * `wordcount` block listen through a single set of Obsidian listeners.
 */
export interface NoteWatcher {
	/** Stops listening to Obsidian and drops every subscriber. */
	dispose(): void;
	/** Calls `handler` with the path of a note or folder just deleted. Returns the stop function. */
	onDelete(handler: (path: string) => void): () => void;
	/** Calls `handler` with the old and new path of a note or folder just moved or renamed. Returns the stop function. */
	onMove(handler: (oldPath: string, newPath: string) => void): () => void;
	/**
	 * Calls `handler` when the active note changes, while a note is being
	 * edited (debounced), when a setting changes, when anything is moved or
	 * deleted and, as `options` allows, when a note's properties change.
	 * Returns the stop function.
	 */
	watch(handler: () => void, options?: WatchOptions): () => void;
}

/** The Obsidian events a note watcher listens to. Each returns the function that stops listening. */
export interface WatcherSources {
	/** The path of the active note, or null when none is open. */
	activePath(): string | null;
	debounce(handler: () => void, delayMs: number): Debounced;
	/** The active note changed. */
	onActive(handler: () => void): () => void;
	/** A note or folder was deleted. */
	onDelete(handler: (path: string) => void): () => void;
	/** Text was edited. Fires on every keystroke. */
	onEdit(handler: () => void): () => void;
	/** The properties of the note at the given path changed. Fires for any note in the vault. */
	onMetadata(handler: (path: string) => void): () => void;
	/** A note or folder was moved or renamed. */
	onMove(handler: (oldPath: string, newPath: string) => void): () => void;
	/** A setting changed. */
	onSettings(handler: () => void): () => void;
}

/** Which notes' property changes a watcher cares about. */
export interface WatchOptions {
	/** Also tell the watcher when the active note's properties change. */
	active?: boolean;
	/** Also tell the watcher when these notes' properties change. Read again for every event. */
	paths?: () => readonly string[];
}
