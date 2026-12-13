/** @file Exported types, interfaces, and constants shared across the plugin's modules. */

/******************************************************************************
 * Declared Variables
 *****************************************************************************/

/** The counting options used for any option not passed to `countWords`. */
export const DEFAULT_COUNT_OPTIONS: Readonly<CountOptions> = Object.freeze({
	includeCodeBlocks: false,
	includeFootnotes: true,
	includeEmbeds: false
});

/** Milliseconds in a minute. */
export const MINUTE_MS = 60_000;

/** The countdown length of a new timer, in milliseconds. */
export const DEFAULT_COUNTDOWN_MS = 25 * MINUTE_MS;

/** The settings used for any value that is missing or invalid. */
export const DEFAULT_SETTINGS: Readonly<WordCensusSettings> = Object.freeze({
	...DEFAULT_COUNT_OPTIONS,
	charactersPerPage: 1500,
	defaultCountdownMinutes: DEFAULT_COUNTDOWN_MS / MINUTE_MS,
	heading: '',
	includeFormattingInCharacterCount: false,
	includeSpacesInCharacterCount: false,
	keepTimerState: false,
	pageUnit: 'words',
	showCharacters: false,
	showPages: false,
	showStatusBar: true,
	wordsPerPage: 250
});

/** Every choice of include code blocks, footnotes and embeds: eight in all. */
export const INCLUDE_CHOICES: readonly CountOptions[] = Object.freeze(Array.from({ length: 8 }, (_, bits): CountOptions => ({
	includeCodeBlocks: (bits & 4) !== 0,
	includeEmbeds: (bits & 1) !== 0,
	includeFootnotes: (bits & 2) !== 0
})));

/** The longest allowed countdown, in milliseconds. */
export const MAX_COUNTDOWN_MS = 24 * 60 * MINUTE_MS;

/** The longest allowed default countdown, in minutes. */
export const MAX_COUNTDOWN_MINUTES = MAX_COUNTDOWN_MS / MINUTE_MS;

/** The shortest allowed default countdown, in minutes. */
export const MIN_COUNTDOWN_MINUTES = 1;

/** The shortest allowed countdown, in milliseconds. */
export const MIN_COUNTDOWN_MS = 1000;

/** Every timer mode, in display order. */
export const TIMER_MODES: readonly TimerMode[] = [
	'stopwatch',
	'countdown',
	'session'
];

/** The view type registered for the panel. */
export const VIEW_TYPE = 'wordcensus-panel';

/******************************************************************************
 * Types
 *****************************************************************************/

/** The figures of a region, each null when they cannot be read. */
export type NoteFigures = { [Figure in keyof TextCounts]: TextCounts[Figure] | null };

/** What a page is measured in. */
export type PageUnit = 'words' | 'characters';

/** Which rule produced a region. */
export type RegionMode = 'heading' | 'note' | 'sentinel';

/** A region's mode, text and source ranges, with mode-specific details. */
export type RegionResult =
	| {
		mode: 'note';
		text: string;
		ranges: SourceRange[]
	} | {
		mode: 'sentinel';
		text: string;
		ranges: SourceRange[];
		pairs: number
	} | {
		mode: 'heading';
		text: string;
		ranges: SourceRange[];
		heading: string;
		found: boolean
	};

/** The kind of a text segment: prose, fenced code, or a `wordcount` block. */
export type SegmentKind = 'prose' | 'code' | 'wordcount';

/**
 * A session note's region counted every way at the start of the session: one
 * entry for each choice of include code blocks, footnotes and embeds, keyed as
 * `choiceKey` gives it. An entry is null when the region was missing.
 */
export type SessionBaselines = Record<string, TextCounts | null>;

/** Whether characters are counted with Markdown syntax removed or kept. */
export type TextForm = 'plain' | 'formatted';

export type TimerMode = 'stopwatch' | 'countdown' | 'session';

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

/** The four character figures of a region. */
export interface CharacterCounts {
	/** Characters with Markdown syntax removed, spaces included. */
	characters: number;
	/** Characters with Markdown syntax kept, spaces included. */
	charactersFormatted: number;
	/** Characters with Markdown syntax kept, without whitespace. */
	charactersFormattedNoSpaces: number;
	/** Characters with Markdown syntax removed, without whitespace. */
	charactersNoSpaces: number;
}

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

export interface CountdownRun extends Run {
	durationMs: number;
}

export interface CountOptions {
	/** Count the contents of fenced code blocks. */
	includeCodeBlocks: boolean;
	/** Count footnote definitions (and inline footnotes). */
	includeFootnotes: boolean;
	/**
	 * Count the text of embeds (`![[...]]` and `![alt](url)`). This only
	 * counts the embed's own text (target or alias, or alt text); it does
	 * not resolve and count the embedded note's contents.
	 */
	includeEmbeds: boolean;
}

/** One label and value shown below the clock. */
export interface DataRow {
	label: string;
	value: string;
}

/** A function whose calls are delayed and merged into one, and that can be cancelled. */
export interface Debounced {
	(): void;
	cancel(): void;
}

/** The settings that change how figures are shown, never what is counted. */
export interface DisplayOptions {
	/** Characters on a page, when a page is measured in characters. Whole, at least 1. */
	charactersPerPage: number;
	/** Show and measure characters with Markdown syntax kept. */
	includeFormattingInCharacterCount: boolean;
	/** Show and measure characters with spaces included. */
	includeSpacesInCharacterCount: boolean;
	/** What a page is measured in. */
	pageUnit: PageUnit;
	/** Show the character count in the status bar and sidebar panel. */
	showCharacters: boolean;
	/** Show the page count in the status bar and sidebar panel. */
	showPages: boolean;
	/** Words on a page, when a page is measured in words. Whole, at least 1. */
	wordsPerPage: number;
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

/** Hand rotations in degrees clockwise from twelve o'clock. */
export interface HandAngles {
	hour: number;
	minute: number;
	second: number;
}

export interface HeadingRegion {
	/** The heading exactly as written in the note, without its `#` markers. */
	heading: string;
	/** Where the section lies in the note's text, with LF line endings. */
	ranges: SourceRange[];
	text: string;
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

/**
 * The result of counting one note's region. Every figure is null when the
 * region is missing.
 */
export interface NoteCount extends NoteFigures {
	/** The heading counted under, or null outside heading mode. */
	heading: string | null;
	/** False when a configured heading matched nothing. Always true outside heading mode. */
	headingFound: boolean;
	/** The markers that bound the region. */
	markers: RegionMarkers;
	/** Which rule produced the region. */
	mode: RegionMode;
	/** Number of start and end marker pairs, or zero outside sentinel mode. */
	pairs: number;
}

/** A note, with the count of its region. */
export interface NoteInfo {
	count: NoteCount;
	path: string;
	title: string;
}

/** A note's text, with what is needed to count it. */
export interface NoteText {
	/** The note's own `word-count-heading` property, or null. */
	headingOverride: string | null;
	path: string;
	text: string;
	title: string;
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

export interface PanelSummary {
	detail: string;
	headline: string;
}

/** Where saved data lives. In the plugin this is `loadData` and `saveData`. */
export interface Persistence {
	load(): Promise<unknown>;
	save(data: unknown): Promise<void>;
}

export interface RegionConfig {
	/** The configured heading to count under, if any. Blank means none. */
	heading?: string | null;
}

/** How many sentinel markers are in effect. */
export interface RegionMarkers {
	/** End markers that close a region. */
	ends: number;
	/** Start markers that open a region. */
	starts: number;
}

/** The figures of a region as they stood at one moment. */
export interface RegionSnapshot {
	/** Null when the region is missing. */
	counts: TextCounts | null;
	/** The heading counted under, or null outside heading mode. */
	heading: string | null;
	markers: RegionMarkers;
	mode: RegionMode;
}

/** The time-keeping core shared by every mode. */
export interface Run {
	/** Milliseconds accumulated before the current stretch began. */
	accumulatedMs: number;
	/** When the current stretch began, or null when paused or idle. */
	startedAt: number | null;
}

/** The running plugin, as `main.ts` sees it. */
export interface Runtime {
	/** Stops the timer and saves state. Everything registered with Obsidian is released by Obsidian itself. */
	stop(): Promise<void>;
}

/** What gets written to `data.json`. */
export interface SavedData extends WordCensusSettings {
	/** Present only when `keepTimerState` is on. */
	timer?: TimerState;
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
export interface SessionStart {
	/** The note's region counted every way, now. */
	baselines: SessionBaselines;
	path: string;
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

/** A stretch of a note's text, as offsets into it. */
export interface SourceRange {
	/** Offset of the first character in the range. */
	from: number;
	/** Offset just past the last character in the range. */
	to: number;
}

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

export interface Store {
	readonly settings: WordCensusSettings;
	readonly timer: TimerState;
	/** Replaces the current timer state. */
	replaceTimer(timer: TimerState): void;
	/** Reads saved data. Malformed data never throws; it falls back to defaults. */
	load(): Promise<void>;
	/** Writes the current settings, and the timer if the user is keeping it. */
	save(): Promise<void>;
	/** Calls `listener` after every settings change. Returns the unsubscribe function. */
	subscribe(listener: () => void): () => void;
	/** Applies a change to the settings, normalized, then saves. */
	updateSettings(change: Partial<WordCensusSettings>): Promise<void>;
}

/** Everything counted in a region. */
export interface TextCounts extends CharacterCounts {
	words: number;
}

/** A run of text of one kind. */
export interface TextSegment {
	/** The opening and closing fence lines of a code segment; empty for prose. */
	fences: string[];
	kind: SegmentKind;
	text: string;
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

/** Text set aside behind placeholders while it is cleaned. */
export interface TokenStore {
	/** Stores `value` and returns the placeholder that stands for it. */
	hold(value: string): string;
	/** Puts every stored value back in place of its placeholder. */
	restore(text: string): string;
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

export interface WordCensusSettings extends CountOptions, DisplayOptions {
	/** Length of a new countdown, in minutes. */
	defaultCountdownMinutes: number;
	/** Count under this heading when a note has no sentinels. Blank means none. */
	heading: string;
	/** Keep the timer's state across restarts. */
	keepTimerState: boolean;
	/** Show the word count in the status bar. Desktop only. */
	showStatusBar: boolean;
}

/** The slice of `Intl.Segmenter` that this module needs. */
export interface WordSegmenter {
	segment(input: string): Iterable<{ isWordLike?: boolean }>;
}