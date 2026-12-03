/**
 * Exported types and interfaces shared across the plugin's modules.
 */

import type { Database, SqlJsStatic } from 'sql.js';

/******************************************************************************
 * Declared Variables
******************************************************************************/

/** The counting options used for any option not passed to `countWords`. */
export const DEFAULT_COUNT_OPTIONS: Readonly<CountOptions> = Object.freeze({
	includeCodeBlocks: false,
	includeFootnotes: true,
	includeEmbeds: false
});

/** The view type registered for the panel. */
export const VIEW_TYPE = 'wordcensus-panel';

/******************************************************************************
 * Types
******************************************************************************/

/**
 * Where the user is, judged across every Obsidian window: some window visible
 * and focused, every window hidden, or anything else.
 */
export type AppState = 'active' | 'background' | 'unfocused';

/** The answer to the Clear history confirmation. */
export type ClearChoice = 'all' | 'cancel' | 'keep-running';

/** A period history can be kept for: days or calendar months. */
export type HistoryRetention = '30d' | '60d' | '90d' | '6m' | '9m' | '12m';

/** One step of the history schema, from one version to the next. */
export type Migration = (database: Database) => void;

/** The figures of a region, each null when they cannot be read. */
export type NoteFigures = { [Figure in keyof TextCounts]: TextCounts[Figure] | null };

/** Which rule produced a region. */
export type RegionMode = 'heading' | 'note' | 'sentinel';

export type RegionResult =
	| { mode: 'note'; text: string }
	| {
		mode: 'sentinel';
		text: string;
		pairs: number
	} | {
		mode: 'heading';
		text: string;
		heading: string;
		found: boolean
	};

/** What to do with a running session when recording is turned on. */
export type RunningChoice = 'next' | 'restart';

/** The kind of a text segment: prose, fenced code, or a `wordcount` block. */
export type SegmentKind = 'prose' | 'code' | 'wordcount';

/** What happened to a session. */
export type SessionEventKind = 'checkpoint' | 'deleted' | 'pause' | 'reset' | 'start' | 'state';

/** The part of the loaded SQLite engine the plugin uses. */
export type SqlEngine = Pick<SqlJsStatic, 'Database'>;

/** A value held in a database column. */
export type SqlValue = number | string | Uint8Array | null;

/** One row of a query's result, keyed by column name. */
export type QueryRow = Record<string, SqlValue>;

/** Whether characters are counted with Markdown syntax removed or kept. */
export type TextForm = 'plain' | 'formatted';

export type TimerMode = 'stopwatch' | 'countdown' | 'session';

/******************************************************************************
 * Interfaces
******************************************************************************/

/** Version 1 of the query API. */
export interface ApiV1 {
	/** Runs one `SELECT` or `WITH` statement and gets its rows. */
	query(sql: string, params?: SqlValue[]): Promise<QueryRow[]>;
	/** Gets sessions as `v1_sessions` rows, oldest first. */
	sessions(filter?: SessionFilter): Promise<QueryRow[]>;
}

/** Watches the app's windows and reports changes of app state. */
export interface AppStateMonitor {
	/** The app state at the last change. */
	current(): AppState;
	/** Stops waiting and drops every handler. */
	dispose(): void;
	/** Calls `handler` as soon as any window loses focus. */
	onBlur(handler: () => void): void;
	/** Calls `handler` each time the app state changes. */
	onChange(handler: (state: AppState) => void): void;
}

/** What an app state monitor needs from the windows it watches. */
export interface AppStateSources {
	/** Calls `handler` once after `delayMs`. Returns a function that cancels it. */
	defer(handler: () => void, delayMs: number): () => void;
	/** Calls `handler` when any window loses focus. */
	onBlur(handler: () => void): void;
	/** Calls `handler` when any window gains focus, changes visibility, opens or closes. */
	onChange(handler: () => void): void;
	/** The state of every open window. */
	read(): WindowState[];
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

/** A question answered by pressing one of a few buttons. */
export interface ChoiceQuestion<T> {
	choices: readonly {
		label: string;
		/** A class for the button, such as `mod-warning`. */
		style?: string;
		value: T;
	}[];
	/** The answer when the dialog is closed without a choice. */
	dismissed: T;
	message: string;
	title: string;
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

/** A function whose calls are delayed and merged into one, and that can be cancelled. */
export interface Debounced {
	(): void;
	cancel(): void;
}

/** One label and value shown below the clock. */
export interface DataRow {
	label: string;
	value: string;
}

export interface DriverEnvironment {
	/** The current app state. */
	appState(): AppState;
	/** What a new session record starts from, or null when sessions are not being recorded. */
	newLog(): SessionLogSeed | null;
	notify(message: string): void;
	now(this: void): number;
	/** Calls `handler` each time the app state changes. */
	onAppState(handler: (state: AppState) => void): void;
	/** Calls `handler` every `intervalMs` until the returned function is called. */
	schedule(handler: () => void, intervalMs: number): () => void;
	/** The latest figures of the session's note at `path`, or null when they have not been read. */
	snapshot(path: string): RegionSnapshot | null;
}

/** Runs an export for the dialog that asks for it. */
export interface ExportController {
	defaults(): Promise<ExportRequest>;
	/** The folders that can be chosen, the vault root first, as blank. */
	folders(): string[];
	/**
	 * Exports. Resolves with why the request was refused, to be shown in the
	 * dialog, or null once the export has run; a notice then says how it went.
	 */
	submit(request: ExportRequest): Promise<string | null>;
}

/** What an export controller needs from the rest of the plugin. */
export interface ExportControllerDeps {
	notify(message: string): void;
	now(): number;
	repository: SessionRepository;
	store: Store;
	vault: ExportVault;
}

/** What an export writes from. */
export interface ExportData {
	/** A SQLite database holding the history of every readable file. */
	database: Uint8Array;
	segments: ViewData;
	sessions: ViewData;
}

/** Which history files an export writes. */
export interface ExportFiles {
	segments: boolean;
	sessions: boolean;
	sqlite: boolean;
}

/** What the user asked to export. */
export interface ExportRequest {
	files: ExportFiles;
	/** Blank is the vault root. */
	folder: string;
	/** The base name, without an ending. */
	name: string;
}

/** The vault as an export writes to it. Paths are from the vault root. */
export interface ExportVault {
	createFolder(path: string): Promise<void>;
	/** Whether a file or folder has this path. */
	exists(path: string): Promise<boolean>;
	folders(): string[];
	/** Writes a new file. */
	write(path: string, data: string | Uint8Array): Promise<void>;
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
	text: string;
}

/** What the settings tab's history rows do. */
export interface HistoryActions {
	/** Asks, then clears the history. */
	clear(): void;
	/** Opens the export dialog, calling `done` after an export has run. */
	openExport(done: () => void): void;
}

/** The history files, each named without its folder. */
export interface HistoryFiles {
	exists(name: string): Promise<boolean>;
	/** The names of the files in the folder. */
	list(): Promise<string[]>;
	read(name: string): Promise<Uint8Array>;
	remove(name: string): Promise<void>;
	/** Renames a file onto a name that no file has. */
	rename(from: string, to: string): Promise<void>;
	/** A value that changes whenever the file's contents may have. */
	stamp(name: string): Promise<string>;
	write(name: string, data: Uint8Array): Promise<void>;
}

/** A recorded session held in the journal. */
export interface JournalEntry {
	/** The device that recorded it. */
	deviceId: string;
	/** When it ended, or null while it can resume. */
	endedAt: number | null;
	session: SessionRun & { log: SessionLog };
}

/** What launch recovery decides. */
export interface JournalRecovery {
	/** The journal as it now stands. */
	entries: JournalEntry[];
	/** The entry to restore as the active session, or null. */
	restored: JournalEntry | null;
}

/** Where the session journal is kept: storage local to this device. */
export interface JournalStorage {
	load(): unknown;
	save(journal: unknown): void;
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
	/** The counting settings the count was made with. */
	counting: SessionCounting;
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
	 * omitted, with `counting` in place of the current settings when given.
	 * Null when there is no such note.
	 */
	readNote(path?: string, counting?: SessionCounting): Promise<NoteInfo | null>;
	store: Store;
	/** Calls `handler` whenever the active note, its text or a setting changes. Returns the stop function. */
	watchNotes(handler: () => void): () => void;
}

/** The inputs that determine a panel model. */
export interface PanelInput {
	active: NoteInfo | null;
	/** The note the session is bound to, with its current count, or null when unbound. */
	bound: NoteInfo | null;
	now: number;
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

/** The plugin's public API. */
export interface PluginApi {
	v1: ApiV1;
	/** The names of the exposed versions. */
	versions: readonly string[];
}

/** Keeps the journal and the history in step with the timer. */
export interface Recorder {
	/** Flushes the history when the app goes to the background, and journals every change of state. */
	appStateChanged(state: AppState): void;
	/** Recovers the journal, restores the session it holds, and starts recording. Call before the driver begins. */
	begin(): void;
	/** Asks for confirmation, then deletes the history. */
	clearHistory(): Promise<void>;
	/** What a new session record starts from, or null when sessions are not being recorded. */
	newLog(): SessionLogSeed | null;
	/** Writes the active session for the last time, when quitting or unloading. Later calls return the same result. */
	shutdown(): Promise<void>;
}

/** What a recorder needs from the rest of the plugin. */
export interface RecorderDeps {
	/** Asks whether to clear the history. `offerRunning` adds the choice to keep a running session. */
	askClear(offerRunning: boolean): Promise<ClearChoice>;
	/** Asks what to do with a session that started before recording was on. */
	askRunning(): Promise<RunningChoice>;
	deviceId: string;
	driver: TimerDriver;
	journal: JournalStorage;
	/** A new random session id. */
	newId(): string;
	notify(message: string): void;
	now(): number;
	/** Counts the note at `path` with the current settings, or null when there is no such note. */
	readNote(path: string): Promise<NoteInfo | null>;
	repository: SessionRepository;
	store: Store;
}

/** How many sentinel markers are in effect. */
export interface RegionMarkers {
	/** End markers that close a region. */
	ends: number;
	/** Start markers that open a region. */
	starts: number;
}

export interface RegionConfig {
	/** The configured heading to count under, if any. Blank means none. */
	heading?: string | null;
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

/** What the history repository needs from the rest of the plugin. */
export interface RepositoryDeps {
	/** The oldest end time a session may have and be kept. */
	cutoff(): number;
	deviceId: string;
	files: HistoryFiles;
	loadEngine(): Promise<SqlEngine>;
	/** The schema migrations. Defaults to the plugin's own. */
	migrations?: readonly Migration[];
	notify(message: string): void;
	now(): number;
	/** Resolves once this device's file may be opened. Defaults to at once. */
	ready?(): Promise<unknown>;
	/** Calls `handler` once after `delayMs`. Returns a function that cancels it. */
	schedule(handler: () => void, delayMs: number): () => void;
}

/** The length of a retention period. */
export interface RetentionPeriod {
	amount: number;
	/** The period as the settings tab names it. */
	label: string;
	unit: 'day' | 'month';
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
	/** The query API. */
	api: PluginApi;
	/** Stops the timer and saves state. Everything registered with Obsidian is released by Obsidian itself. */
	stop(): Promise<void>;
}

/** What gets written to `data.json`. */
export interface SavedData extends WordCensusSettings {
	/** Present only when `keepTimerState` is on. */
	timer?: TimerState;
}

/** One stretch of a session's running time in one app state. */
export interface Segment {
	appState: AppState;
	/** The counts when the stretch ended, or null while open or when they could not be read. */
	endCounts: TextCounts | null;
	/** Null while the stretch is open. */
	endedAt: number | null;
	/** The counts when the stretch started, or null when they could not be read. */
	startCounts: TextCounts | null;
	startedAt: number;
}

/** One segment as it is stored: the columns of `v1_segments`. */
export interface SegmentRow {
	app_state: AppState;
	end_characters: number | null;
	end_characters_formatted: number | null;
	end_characters_formatted_no_spaces: number | null;
	end_characters_no_spaces: number | null;
	end_words: number | null;
	ended_at: number;
	running_ms: number;
	/** 1 for the first segment of a session. */
	seq: number;
	session_id: string;
	start_characters: number | null;
	start_characters_formatted: number | null;
	start_characters_formatted_no_spaces: number | null;
	start_characters_no_spaces: number | null;
	start_words: number | null;
	started_at: number;
}

/** The note a session measures its words against. */
export interface SessionBinding {
	/** The note's character figures when the session started. Absent when they were not read. */
	baselineCharacters?: CharacterCounts;
	path: string;
	/** The note's region word count when the session started, or null when the region was missing. */
	baselineWords: number | null;
}

/** The counting settings a session keeps from its start. */
export interface SessionCounting extends CountOptions {
	/** The heading in effect at the start. Blank means none. */
	heading: string;
}

/** One thing that happened to a session, with the session on both sides of it. */
export interface SessionEvent {
	after: SessionRun;
	/** When it happened, in milliseconds. */
	at: number;
	/** The session just before, with its note's latest figures stored. */
	before: SessionRun;
	kind: SessionEventKind;
}

/** Which sessions to get. Every field is optional. */
export interface SessionFilter {
	/** The earliest end, or last active, time to include. */
	from?: number;
	/** The note the sessions were bound to. */
	path?: string;
	/** The latest end, or last active, time to include. */
	to?: number;
}

/** Whether a session's markers have been added or removed since it started. */
export interface SessionFlags {
	markersAdded: boolean;
	markersRemoved: boolean;
}

/** What is recorded of a session beyond its timer. Saved in the journal only. */
export interface SessionLog {
	/** The figures when the session started, or null when none were read. */
	baseline: RegionSnapshot | null;
	flags: SessionFlags;
	id: string;
	/** The latest time the session is known to have been running. */
	lastActiveAt: number;
	/** The latest figures stored, or null when none were read. */
	latest: RegionSnapshot | null;
	segments: Segment[];
	/** When the session first started. */
	startedAt: number;
	/** The markers in effect at the start, or null when none were read. */
	startMarkers: RegionMarkers | null;
	/** The words per page in effect when the session started. */
	wordsPerPage: number;
}

/** What a new session record starts from. */
export interface SessionLogSeed {
	id: string;
	wordsPerPage: number;
}

/** A session and its segments as they are stored. */
export interface SessionRecord {
	segments: SegmentRow[];
	session: SessionRow;
}

/**
 * The recorded history. This device's file is the only one changed; reading
 * covers every device's file.
 */
export interface SessionRepository {
	/** Deletes this device's sessions, except the one with id `exceptId`, and writes. */
	clear(exceptId?: string): Promise<void>;
	/** Ends, at its last active time, every session of this device that has no end, except `exceptId`. */
	endOpenSessions(exceptId: string | null): Promise<void>;
	/** Writes anything pending, then gets everything an export needs. */
	exportData(): Promise<ExportData>;
	/** Writes anything pending now. Resolves once the attempt is over. */
	flush(): Promise<void>;
	/** Opens this device's file if there is one. Rejects, naming the cause, when it cannot be used. */
	prepare(): Promise<void>;
	/** Deletes this device's sessions that ended before the cutoff. Resolves with the number deleted. */
	prune(): Promise<number>;
	/** Runs one read-only statement over the history. */
	query(sql: string, params?: SqlValue[]): Promise<QueryRow[]>;
	/** Gets sessions as `v1_sessions` rows, oldest first. */
	sessions(filter: SessionFilter): Promise<QueryRow[]>;
	/** Makes the last write. Nothing is written afterwards. */
	shutdown(): Promise<void>;
	/** Adds or replaces sessions; a session that has ended is left as it is. Resolves once a write holding them succeeds. */
	upsert(records: readonly SessionRecord[]): Promise<void>;
	/** False once this device's file has been refused. */
	usable(): boolean;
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

/** One session as it is stored: the columns of `v1_sessions`. Null where a figure could not be determined. */
export interface SessionRow {
	background_ms: number;
	baseline_characters: number | null;
	baseline_characters_formatted: number | null;
	baseline_characters_formatted_no_spaces: number | null;
	baseline_characters_no_spaces: number | null;
	baseline_words: number | null;
	device_id: string;
	/** Null while the session can still resume. */
	ended_at: number | null;
	final_characters: number | null;
	final_characters_formatted: number | null;
	final_characters_formatted_no_spaces: number | null;
	final_characters_no_spaces: number | null;
	final_words: number | null;
	flag_reason: string | null;
	heading: string | null;
	id: string;
	include_code_blocks: number | null;
	include_embeds: number | null;
	include_footnotes: number | null;
	last_active_at: number;
	net_characters: number | null;
	net_characters_formatted: number | null;
	net_characters_formatted_no_spaces: number | null;
	net_characters_no_spaces: number | null;
	net_words: number | null;
	note_path: string | null;
	note_title: string | null;
	pages: number | null;
	region_mode: RegionMode | null;
	running_ms: number;
	started_at: number;
	unfocused_ms: number;
	words_per_minute: number | null;
	words_per_page: number;
}

export interface SessionRun extends Run {
	binding: SessionBinding | null;
	/** The counting settings kept from the start. Absent means the current settings apply. */
	counting?: SessionCounting;
	/** The session's record. Absent when the session is not being recorded. */
	log?: SessionLog;
	/** Set when the session ended because its note was deleted. Cleared by reset. */
	result: SessionResult | null;
}

/** The note a session is asked to start on. */
export interface SessionStart {
	counting: SessionCounting;
	path: string;
	snapshot: RegionSnapshot;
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
	/** Counts the note at `path` with the session's counting settings, or the current ones. Null when there is no such note. */
	read(path: string, counting?: SessionCounting): Promise<NoteInfo | null>;
	store: Store;
	/** Calls `handler` whenever the session's note, its text or a setting changes. Returns the stop function. */
	watch(handler: () => void): () => void;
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
	/** Checks the timer now and starts watching the app state. */
	begin(): void;
	/** Stores the session note's latest figures in its record and reports a checkpoint. Does nothing for an unrecorded session. */
	checkpoint(): void;
	/** Stops ticking and drops every subscriber. */
	end(): void;
	/**
	 * Ends the session if its note is at `path` or inside that folder, because
	 * it was deleted: pauses it, unbinds it and keeps its final figures.
	 */
	endSession(path: string): void;
	/** The session with the session note's latest figures stored in its record, for ending it. */
	latestSession(): SessionRun;
	/** Calls `listener` after each thing that happens to the session. Returns the unsubscribe function. */
	onSession(listener: (event: SessionEvent) => void): () => void;
	pause(): void;
	/** Follows the session's note when it, or a folder holding it, is moved or renamed. */
	rebind(oldPath: string, newPath: string): void;
	reset(): void;
	/** Resets the session, whatever mode is selected, and starts it again on `request`'s note if it was running. */
	restartSession(request?: SessionStart): void;
	selectMode(mode: TimerMode): void;
	setCountdownDuration(durationMs: number): void;
	/** Starts or resumes the selected mode. A session starts on `request`'s note the first time. */
	start(request?: SessionStart): void;
	/** Calls `listener` after every tick and every state change. Returns the unsubscribe function. */
	subscribe(this: void, listener: () => void): () => void;
	/**
	 * Stops recording the current session, which carries on. Returns the session
	 * with its record closed as of now, or null when it was not being recorded.
	 */
	takeRecord(): SessionRun | null;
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

/** The columns and rows read from a view. */
export interface ViewData {
	columns: string[];
	rows: SqlValue[][];
}

/** Which notes' property changes a watcher cares about. */
export interface WatchOptions {
	/** Also tell the watcher when the active note's properties change. */
	active?: boolean;
	/** Also tell the watcher when these notes' properties change. Read again for every event. */
	paths?: () => readonly string[];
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

/** One window as the app state is judged. */
export interface WindowState {
	focused: boolean;
	hidden: boolean;
}

export interface WordCensusSettings extends CountOptions {
	/** Length of a new countdown, in minutes. */
	defaultCountdownMinutes: number;
	/** Count under this heading when a note has no sentinels. Blank means none. */
	heading: string;
	/** How long recorded sessions are kept. */
	historyRetention: HistoryRetention;
	/** Keep the timer's state across restarts. */
	keepTimerState: boolean;
	/** When history was last exported, or null. Saved state. */
	lastExportedAt: number | null;
	/** The files chosen at the last export. Saved state. */
	lastExportFiles: ExportFiles;
	/** The folder of the last export; blank is the vault root. Saved state. */
	lastExportFolder: string;
	/** Record Session-mode runs in the history. */
	recordSessionHistory: boolean;
	/** Show the word count in the status bar. Desktop only. */
	showStatusBar: boolean;
	/** Words on one page, for the page estimate. */
	wordsPerPage: number;
}

/** The slice of `Intl.Segmenter` that this module needs. */
export interface WordSegmenter {
	segment(input: string): Iterable<{ isWordLike?: boolean }>;
}