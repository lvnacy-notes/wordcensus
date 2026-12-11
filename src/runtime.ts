/** Wires the plugin's features together. `main.ts` only starts and stops it. */

import {
	Notice,
	Platform,
	type Plugin
} from 'obsidian';
import { buildInvokeCommand as buildOpenPanelCommand } from './commands/open-panel';
import { createAppStateMonitor } from './app-state/app-state-monitor';
import { createApi } from './history/api/api';
import { createExportController } from './history/export-controller';
import { createRecorder } from './history/recorder';
import { retentionCutoff } from './history/retention';
import { createSqliteRepository } from './history/sqlite-repository';
import { buildAppStateSources } from './obsidian/app-state-sources';
import {
	buildJournalStorage,
	randomId,
	readDeviceId
} from './obsidian/device-store';
import { ExportModal } from './obsidian/ExportModal';
import { buildExportVault } from './obsidian/export-vault';
import { askClear, askRunning } from './obsidian/history-dialogs';
import { buildHistoryFiles } from './obsidian/history-files';
import { readNote } from './obsidian/note-source';
import { previousWrite, rememberWrite } from './obsidian/previous-instance';
import { BLOCK_LANGUAGE, buildProcessor } from './obsidian/processor';
import { WordCensusSettingTab } from './obsidian/SettingsTab';
import { loadEngine } from './obsidian/sql-engine';
import { buildStatusBar } from './obsidian/status-bar';
import { WordCensusView } from './obsidian/View';
import { buildWatcherSources } from './obsidian/watcher-sources';
import { createPanelController } from './panel/panel-controller';
import { createStore } from './settings/store';
import { createSessionTracker } from './timer/session-tracker';
import { createTimerDriver } from './timer/timer-driver';
import {
	VIEW_TYPE,
	type AppStateMonitor,
	type DriverEnvironment,
	type HistoryActions,
	type NoteInfo,
	type NoteWatcher,
	type PanelController,
	type Recorder,
	type Runtime,
	type SessionCounting,
	type SessionRepository,
	type SessionTracker,
	type StatusBarController,
	type Store,
	type TimerDriver
} from './types';
import { createNoteWatcher } from './watcher/note-watcher';

/** Counts the note at a path, or the active note when omitted. */
type ReadNote = (path?: string, counting?: SessionCounting) => Promise<NoteInfo | null>;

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
 * @param read - Counts a note.
 * @returns The panel controller.
 */
function buildController(
	store: Store,
	driver: TimerDriver,
	watcher: NoteWatcher,
	read: ReadNote
): PanelController {
	return createPanelController({
		driver,
		now: Date.now,
		readNote: read,
		store,
		// Watches the active note and the session's note.
		watchNotes: (handler) => watcher.watch(handler, { active: true, paths: () => boundPaths(store) })
	});
}

/**
 * Builds the timer driver's environment from Obsidian and the browser.
 *
 * @param plugin - The plugin that owns the registered intervals.
 * @param monitor - Reports the app state.
 * @param tracker - Holds the session note's latest figures.
 * @param newLog - Gives the seed of a new session record.
 * @returns The notice, clock, app state, record, figure and scheduling hooks.
 */
function buildDriverEnvironment(
	plugin: Plugin,
	monitor: AppStateMonitor,
	tracker: SessionTracker,
	newLog: DriverEnvironment['newLog']
): DriverEnvironment {
	return {
		appState: () => monitor.current(),
		newLog,
		notify,
		now: Date.now,
		onAppState: (handler) => monitor.onChange(handler),
		schedule: (handler, intervalMs) => {
			const id = window.setInterval(handler, intervalMs);
			plugin.registerInterval(id);
			return () => window.clearInterval(id);
		},
		snapshot: (path) => tracker.snapshot(path)
	};
}

/**
 * Builds the history file store over the plugin's folder.
 *
 * @param plugin - The plugin whose folder holds the files.
 * @param store - The settings store giving the retention period.
 * @param deviceId - This device's id.
 * @returns The repository.
 */
function buildRepository(
	plugin: Plugin,
	store: Store,
	deviceId: string
): SessionRepository {
	const previous = previousWrite(plugin.app);
	return createSqliteRepository({
		cutoff: () => retentionCutoff(Date.now(), store.settings.historyRetention),
		deviceId,
		files: buildHistoryFiles(plugin),
		loadEngine,
		notify,
		now: Date.now,
		// A reload must not open the file while the instance before is writing it.
		ready: () => previous,
		schedule: (handler, delayMs) => {
			const id = window.setTimeout(handler, delayMs);
			return () => window.clearTimeout(id);
		}
	});
}

/**
 * Builds what the settings tab's history rows do.
 *
 * @param plugin - The plugin that owns the dialogs.
 * @param store - The settings store.
 * @param repository - The history to export.
 * @param recorder - Clears the history.
 * @returns The actions.
 */
function buildHistoryActions(
	plugin: Plugin,
	store: Store,
	repository: SessionRepository,
	recorder: Recorder
): HistoryActions {
	const exporter = createExportController({
		notify,
		now: Date.now,
		repository,
		store,
		vault: buildExportVault(plugin.app)
	});
	return {clear: () => {
		recorder.clearHistory().catch((error: unknown) => {
			console.error('Word Census: failed to clear the session history', error);
		});
	}, openExport: (done) => {
		exporter.defaults()
			.then((initial) => new ExportModal(
				plugin.app,
				exporter,
				initial,
				done
			).open())
			.catch((error: unknown) => {
				console.error('Word Census: failed to open the export dialog', error);
			});
	}};
}

/**
 * Shows a notice.
 *
 * @param message - What to say.
 */
function notify(message: string): void {
	new Notice(message);
}

/**
 * Starts the plugin: loads saved data, recovers and records sessions, starts
 * the timer, and registers the panel view, `wordcount` block processor,
 * command, status bar item, and settings tab.
 *
 * @param plugin - The plugin to register features with.
 * @returns The running plugin, which `stop` shuts down and saves.
 */
export async function startRuntime(plugin: Plugin): Promise<Runtime> {
	let beforeSave = (): void => undefined;
	// Set once the recorder exists; it needs the driver, which needs this.
	let newLog: DriverEnvironment['newLog'] = () => null;
	const store = createStore({load: () => plugin.loadData(), save: (data) => {
		// The session journal is saved before the plugin's data.
		beforeSave();
		return plugin.saveData(data);
	}}, Date.now);
	await store.load();

	// One watcher serves the panel, the status bar, every block and the session.
	const watcher = createNoteWatcher(buildWatcherSources(plugin.app, store));
	const read: ReadNote = (path, counting) => readNote(
		plugin.app,
		store,
		path,
		counting
	);
	const tracker = createSessionTracker({
		read,
		store,
		watch: (handler) => watcher.watch(handler, { paths: () => boundPaths(store) })
	});
	const monitor = createAppStateMonitor(buildAppStateSources(plugin));
	const driver: TimerDriver = createTimerDriver(store, buildDriverEnvironment(
		plugin,
		monitor,
		tracker,
		() => newLog()
	));
	beforeSave = () => driver.checkpoint();

	const deviceId = readDeviceId(plugin.app);
	const repository = buildRepository(
		plugin,
		store,
		deviceId
	);
	const recorder = createRecorder({
		askClear: (offerRunning) => askClear(plugin.app, offerRunning),
		askRunning: () => askRunning(plugin.app),
		deviceId,
		driver,
		journal: buildJournalStorage(plugin.app),
		newId: randomId,
		notify,
		now: Date.now,
		readNote: read,
		repository,
		store
	});

	newLog = () => recorder.newLog();

	// The recorder restores its session before the timer starts.
	recorder.begin();
	driver.begin();
	driver.subscribe(() => tracker.sync());
	// Registered after the driver's handler, so that a change is recorded before the history is written.
	monitor.onChange((state) => recorder.appStateChanged(state));
	monitor.onBlur(() => driver.checkpoint());
	plugin.registerEvent(plugin.app.workspace.on('quit', (tasks) => tasks.addPromise(recorder.shutdown())));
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
		read
	)));
	plugin.registerMarkdownCodeBlockProcessor(BLOCK_LANGUAGE, buildProcessor(
		plugin.app,
		store,
		watcher
	));
	plugin.addCommand(buildOpenPanelCommand(plugin.app));
	const statusBar = startStatusBar(
		plugin,
		store,
		watcher,
		() => read()
	);
	plugin.addSettingTab(new WordCensusSettingTab(
		plugin.app,
		plugin,
		store,
		buildHistoryActions(
			plugin,
			store,
			repository,
			recorder
		)
	));

	return {api: createApi(repository), stop: async () => {
		const written = recorder.shutdown();
		rememberWrite(plugin.app, written);
		tracker.end();
		monitor.dispose();
		driver.end();
		statusBar?.stop();
		watcher.dispose();
		await Promise.all([written, store.save()]);
	}};
}

/**
 * Adds the status bar item on desktop; mobile has no status bar.
 *
 * @param plugin - The plugin that owns the item.
 * @param store - The settings and timer store.
 * @param watcher - The shared note watcher.
 * @param readActiveNote - Counts the active note.
 * @returns The started controller, or `null` on mobile.
 */
function startStatusBar(
	plugin: Plugin,
	store: Store,
	watcher: NoteWatcher,
	readActiveNote: () => Promise<NoteInfo | null>
): StatusBarController | null {
	if (Platform.isMobile) {
		return null;
	}
	const statusBar = buildStatusBar(
		plugin,
		store,
		watcher,
		readActiveNote
	);
	statusBar.start();
	return statusBar;
}