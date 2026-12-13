/** @file Exported constants and interfaces of the `wordcount` code block. */

import type { NoteText } from './counting';
import type { Store } from './settings';

/******************************************************************************
 * Declared Variables
 *****************************************************************************/

/** The language of the plugin's code block. */
export const BLOCK_LANGUAGE = 'wordcount';

/******************************************************************************
 * Interfaces
 *****************************************************************************/

/** Shows a `wordcount` code block's count in a host element and keeps it current. */
export interface BlockController {
	/** Releases the note subscription and removes the count. Safe to call when not open. */
	close(): void;
	/** Renders the count into `host`, replacing any count already open. */
	open(host: HTMLElement): void;
}

/** What a block controller needs from the rest of the plugin. */
export interface BlockControllerDeps {
	options: BlockOptions;
	/** The text of the note the block sits in, or null when it cannot be read. */
	readText(): Promise<NoteText | null>;
	store: Store;
	/** Calls `handler` whenever the note, its text or a setting changes. Returns the stop function. */
	watchNotes(handler: () => void): () => void;
}

/** The parameters in a `wordcount` code block's body. */
export interface BlockOptions {
	/** The heading this block counts under, or null to count the note's own region. */
	heading: string | null;
}
