/** @file Exported constants and interfaces of the `wordcount` code block. */
import type {
	CountWithSettings,
	NoteText,
	SessionCount,
	TextCounts
} from './counting';
import type { NoteSelection, SelectionHandler } from './selection';
import type { Store, WordCensusSettings } from './settings';
import type { TimerState } from './timer';

/******************************************************************************
 * Declared Variables
 *****************************************************************************/

/** The language of the plugin's code block. */
export const BLOCK_LANGUAGE = 'wordcount';

/** Every option a block's `display` list accepts. */
export const BLOCK_DISPLAY_OPTIONS = [
	'word-count',
	'char-count',
	'char-count-with-spaces',
	'page-count',
	'session-time',
	'session-words',
	'session-wpm',
	'session-characters'
] as const;

/******************************************************************************
 * Types
 *****************************************************************************/

/** A figure a block can list. */
export type BlockDisplayOption = typeof BLOCK_DISPLAY_OPTIONS[number];

/** The names of the settings a block can set. */
type BlockSettingName =
	| 'charactersPerPage'
	| 'includeCodeBlocks'
	| 'includeComments'
	| 'includeEmbeds'
	| 'includeFootnotes'
	| 'includeFormattingInCharacterCount'
	| 'includeInlineCode'
	| 'includeSpacesInCharacterCount'
	| 'pageUnit'
	| 'revealWhitespace'
	| 'showCharacters'
	| 'showPages'
	| 'showStatusBar'
	| 'whitespaceRevealScope'
	| 'wordsPerPage';

/** The settings a block sets for its note. A setting it does not set is absent. */
export type BlockSettings = Partial<Pick<WordCensusSettings, BlockSettingName>>;

/******************************************************************************
 * Interfaces
 *****************************************************************************/

/** A count, with the settings it was made with. */
export interface BlockCount extends CountWithSettings {
	/** The figures of the active editor's selection inside the block's region. */
	selection: TextCounts | null;
}

/** Shows a `wordcount` code block's count in a host element and keeps it current. */
export interface BlockController {
	/** Releases the note subscription and removes the count. Safe to call when not open. */
	close(): void;
	/** Renders the count into `host`, replacing any count already open. */
	open(host: HTMLElement): void;
}

/** What a block controller needs from the rest of the plugin. */
export interface BlockControllerDeps {
	now(): number;
	/** Activates the note at `path` if it is open, or opens it in a new tab. */
	openNote(path: string): void;
	options: BlockOptions;
	/** The active editor's selection, or null. */
	readSelection(): NoteSelection | null;
	/** The text of the note at `path`, for a session bound to it, or null when it cannot be read. */
	readSessionText(path: string): Promise<NoteText | null>;
	/** The text of the note the block sits in, or null when it cannot be read. */
	readText(): Promise<NoteText | null>;
	store: Store;
	/** Calls `handler` whenever the selection changes. Returns the stop function. */
	subscribeSelection(handler: SelectionHandler): () => void;
	/** Calls `handler` after every timer tick and change. Returns the stop function. */
	subscribeTimer(handler: () => void): () => void;
	/** Calls `handler` whenever the note, its text or a setting changes. Returns the stop function. */
	watchNotes(handler: () => void): () => void;
}

/** One line of a rendered block. */
export interface BlockLine {
	/** Muted text shown beside `text`; blank for none. */
	detail: string;
	/** The path of the note the line links to, or null for a line that is not a link. */
	link: string | null;
	/** Whether `text` is set in bold, as the word count is. */
	strong: boolean;
	text: string;
}

/** What the lines of a block are built from. */
export interface BlockLinesInput {
	/** The block's own count. */
	block: BlockCount;
	/** The figures the block lists, in order; empty for the word count alone. */
	display: readonly BlockDisplayOption[];
	/** The running session, or null for a block that lists no session figure. */
	session: BlockSession | null;
}

/** The parameters in a `wordcount` code block's body. */
export interface BlockOptions {
	/** The figures to show, in order, each once; empty for the word count alone. */
	display: BlockDisplayOption[];
	/** The heading this block counts under, or null to count the note's own region. */
	heading: string | null;
	settings: BlockSettings;
}

/** The session as one block sees it. */
export interface BlockSession extends SessionCount {
	/** The path of the note the block sits in. */
	notePath: string;
	now: number;
	timer: TimerState;
}

/** A rendered block. */
export interface BlockView {
	/** Removes the block from the page. */
	destroy(): void;
	/** Shows `lines`, reusing the elements already there. */
	update(lines: readonly BlockLine[]): void;
}