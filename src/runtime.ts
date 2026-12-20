/** @file Wiring that registers the plugin's features with Obsidian. */

import {
	Notice,
	Platform,
	type Plugin
} from 'obsidian';
import { buildInvokeCommand as buildOpenPanelCommand } from './commands/open-panel';
import { buildEndCommand } from './commands/add-region-end';
import { buildStartCommand } from './commands/add-region-start';
import { buildInvokeCommand as buildToggleWhitespaceCommand } from './commands/toggle-whitespace';
import { buildEditorExtension } from './obsidian/editor-extension';
import { readBaselines, readNote } from './obsidian/note-source';
import { buildProcessor } from './obsidian/processor';
import { startSelectionTracking } from './obsidian/selection-source';
import { WordCensusSettingTab } from './obsidian/SettingsTab';
import { buildStatusBar } from './obsidian/status-bar';
import { WordCensusView } from './obsidian/View';
import { buildWatcherSources } from './obsidian/watcher-sources';
import { createPanelController } from './panel/panel-controller';
import { createSelectionState } from './selection/selection-state';
import { createStore } from './settings/store';
import { createSessionTracker } from './timer/session-tracker';
import { createTimerDriver } from './timer/timer-driver';
import {
	BLOCK_LANGUAGE,
	VIEW_TYPE,
	type DriverEnvironment,
	type NoteInfo,
	type NoteWatcher,
	type PanelController,
	type Runtime,
	type SessionBaselines,
	type SelectionState,
	type SessionTracker,
	type StatusBarController,
	type Store,
	type TimerDriver
} from './types';
import { createNoteWatcher } from './watcher/note-watcher';

/** Counts the note at a path, or the active note when omitted. */
type ReadNote = (path?: string) => Promise<NoteInfo | null>;

/** Counts the note at a path every way, as a session needs at its start. */
type ReadBaselines = (path: string) => Promise<SessionBaselines | null>;

/**
 * Lists the path of the session's note for a watcher.
 *
 * @param store - The settings and timer store.
 * @returns A one-item list, or an empty list when the session has no note.
 */
function boundPaths(store: Store): string[] {
	const { binding } = store.timer.session;
	return binding === null ? [] : [binding.path];
}

/**
 * Builds the sidebar panel controller.
 *
 * @param store - The settings and timer store.
 * @param driver - The timer driver.
 * @param watcher - The shared note watcher.
 * @param read - Counts the note at a path, or the active note when omitted.
 * @param baselines - Counts the note at a path every way, for a session starting on it.
 * @param selections - The active editor's selection.
 * @returns The panel controller.
 */
function buildController(
	store: Store,
	driver: TimerDriver,
	watcher: NoteWatcher,
	read: ReadNote,
	baselines: ReadBaselines,
	selections: SelectionState
): PanelController {
	return createPanelController({
		driver,
		now: Date.now,
		readBaselines: baselines,
		readNote: read,
		store,
		// Watches the active note, the session's note and the selection.
		watchNotes: (handler) => {
			const stopNotes = watcher.watch(handler, { active: true, paths: () => boundPaths(store) });
			const stopSelection = selections.subscribe(handler);
			return () => {
				stopNotes();
				stopSelection();
			};
		}
	});
}

/**
 * Builds the timer driver's environment from Obsidian and the browser.
 *
 * @param plugin - The plugin that owns the registered events and intervals.
 * @param tracker - Holds the session note's latest figures.
 * @returns The notice, clock, visibility, and scheduling hooks.
 */
function buildDriverEnvironment(plugin: Plugin, tracker: SessionTracker): DriverEnvironment {
	return {
		notify: (message) => {
			new Notice(message);
		},
		now: Date.now,
		onBackground: (handler) => {
			plugin.registerDomEvent(
				document,
				'visibilitychange',
				() => {
					if (document.visibilityState === 'hidden') {
						handler();
					}
				}
			);
		},
		onForeground: (handler) => {
			plugin.registerDomEvent(
				document,
				'visibilitychange',
				() => {
					if (document.visibilityState === 'visible') {
						handler();
					}
				}
			);
		},
		schedule: (handler, intervalMs) => {
			const id = window.setInterval(handler, intervalMs);
			plugin.registerInterval(id);
			return () => window.clearInterval(id);
		},
		snapshot: (path) => tracker.snapshot(path)
	};
}

/**
 * Starts the plugin: loads saved data, starts the timer, and registers the
 * panel view, `wordcount` block processor, editor extension, commands, status
 * bar item, and settings tab.
 *
 * @param plugin - The plugin to register features with.
 * @returns The running plugin, which `stop` shuts down and saves.
 */
export async function startRuntime(plugin: Plugin): Promise<Runtime> {
	const store = createStore({ load: () => plugin.loadData(), save: (data) => plugin.saveData(data) }, Date.now);
	await store.load();

	// One watcher serves the panel, the status bar, every block, and the session.
	const watcher = createNoteWatcher(buildWatcherSources(plugin.app, store));
	// The selection of the active editor serves the panel, the status bar, and every block.
	const selections = createSelectionState();
	startSelectionTracking(plugin, selections);
	/**
	 * Counts a note.
	 *
	 * @param path - The note's path; omit for the active note.
	 * @returns The note, or `null` when there is none.
	 */
	const read: ReadNote = (path) => readNote(
		plugin.app,
		store,
		path,
		// Only the active note has a selection.
		path === undefined ? selections.current() : null
	);
	/**
	 * Counts a note every way, as a session needs at its start.
	 *
	 * @param path - The note's path.
	 * @returns The figures, or `null` when there is no such note.
	 */
	const baselines: ReadBaselines = (path) => readBaselines(
		plugin.app,
		store,
		path
	);
	const tracker = createSessionTracker({
		read,
		store,
		watch: (handler) => watcher.watch(handler, { paths: () => boundPaths(store) })
	});
	const driver = createTimerDriver(store, buildDriverEnvironment(plugin, tracker));
	driver.begin();
	driver.subscribe(() => tracker.sync());
	watcher.onMove((oldPath, newPath) => {
		tracker.move(oldPath, newPath);
		driver.rebind(oldPath, newPath);
	});
	watcher.onDelete((path) => driver.endSession(path));
	// Notes cannot be read until the vault is loaded.
	plugin.app.workspace.onLayoutReady(() => tracker.begin());

	plugin.registerView(VIEW_TYPE, (leaf) => new WordCensusView(leaf, buildController(
		store,
		driver,
		watcher,
		read,
		baselines,
		selections
	)));
	plugin.registerMarkdownCodeBlockProcessor(BLOCK_LANGUAGE, buildProcessor(
		plugin.app,
		store,
		watcher,
		driver,
		selections
	));
	plugin.registerEditorExtension(buildEditorExtension(plugin.app, store));
	// Redraws open editors by the new settings.
	plugin.register(store.subscribe(() => plugin.app.workspace.updateOptions()));
	plugin.addCommand(buildOpenPanelCommand(plugin.app));
	plugin.addCommand(buildToggleWhitespaceCommand(store));
	plugin.addCommand(buildStartCommand());
	plugin.addCommand(buildEndCommand());
	const statusBar = startStatusBar(
		plugin,
		store,
		watcher,
		() => read(),
		selections
	);
	plugin.addSettingTab(new WordCensusSettingTab(
		plugin.app,
		plugin,
		store
	));

	return {stop: () => {
		tracker.end();
		driver.end();
		statusBar?.stop();
		watcher.dispose();
		return store.save();
	} };
}

/**
 * Adds the status bar item on desktop; mobile has no status bar.
 *
 * @param plugin - The plugin that owns the item.
 * @param store - The settings and timer store.
 * @param watcher - The shared note watcher.
 * @param readActiveNote - Counts the active note.
 * @param selections - The active editor's selection.
 * @returns The started controller, or `null` on mobile.
 */
function startStatusBar(
	plugin: Plugin,
	store: Store,
	watcher: NoteWatcher,
	readActiveNote: () => Promise<NoteInfo | null>,
	selections: SelectionState
): StatusBarController | null {
	if (Platform.isMobile) {
		return null;
	}
	const statusBar = buildStatusBar(
		plugin,
		store,
		watcher,
		readActiveNote,
		selections
	);
	statusBar.start();
	return statusBar;
}