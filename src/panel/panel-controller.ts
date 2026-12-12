/**
 * Runs the sidebar panel while it is open: keeps its model current from the
 * timer and the active note, turns the user's actions into timer calls, and
 * releases every subscription when it closes. Everything it needs from
 * Obsidian arrives through `PanelControllerDeps`.
 */

import { createPanel } from '../panel/panel';
import { buildPanelModel } from '../panel/panel-model';
import { isRunning, selectedRun } from '../timer/timer';
import {
	MINUTE_MS,
	type NoteInfo,
	type Panel,
	type PanelController,
	type PanelControllerDeps
} from '../types';

/**
 * Creates a controller for the sidebar panel. It starts closed; opening again
 * without closing replaces the earlier panel.
 *
 * @param deps - The timer driver, settings store, clock, note access, and note-change subscription.
 * @returns A controller with `open` and `close`.
 */
export function createPanelController(deps: PanelControllerDeps): PanelController {
	const { driver, store } = deps;
	let active: NoteInfo | null = null;
	let bound: NoteInfo | null = null;
	let generation = 0;
	let panel: Panel | null = null;
	let release: (() => void) | null = null;

	/** Pushes a freshly built model to the panel. */
	const render = (): void => {
		panel?.update(buildPanelModel({
			active,
			bound,
			now: deps.now(),
			options: store.settings,
			timer: store.timer
		}));
	};

	/** Reads the active and bound notes and renders; drops the result if closed or reopened meanwhile. */
	const refresh = async (): Promise<void> => {
		const token = generation;
		const nextActive = await deps.readNote();
		const { binding } = store.timer.session;
		let nextBound: NoteInfo | null = null;
		if (binding !== null) {
			nextBound = nextActive !== null && nextActive.path === binding.path
				? nextActive
				: await deps.readNote(binding.path);
		}
		if (token !== generation) {
			return;
		}
		active = nextActive;
		bound = nextBound;
		render();
	};

	/** Runs `refresh`, logging any failure. */
	const refreshQuietly = (): void => {
		refresh().catch((error: unknown) => {
			console.error('Word Census: failed to read the note', error);
		});
	};

	/** Pauses a running timer; otherwise refreshes the notes and starts it against the active note. */
	const toggle = async (): Promise<void> => {
		if (isRunning(selectedRun(store.timer))) {
			driver.pause();
			return;
		}
		await refresh();
		const baselines = active === null ? null : await deps.readBaselines(active.path);
		driver.start(active === null || baselines === null
			? undefined
			: { baselines, path: active.path });
		await refresh();
	};

	/** Releases the subscriptions, destroys the panel, and clears the notes. */
	const close = (): void => {
		generation += 1;
		release?.();
		release = null;
		panel?.destroy();
		panel = null;
		active = null;
		bound = null;
	};

	/** Builds the panel into `host`, subscribes to the timer and note changes, and renders. */
	const open = (host: HTMLElement): void => {
		close();
		panel = createPanel(host, {
			onDuration: (minutes) => driver.setCountdownDuration(minutes * MINUTE_MS),
			onMode: (mode) => driver.selectMode(mode),
			onReset: () => {
				driver.reset();
				refreshQuietly();
			},
			onToggle: () => {
				toggle().catch((error: unknown) => {
					console.error('Word Census: failed to start the timer', error);
				});
			}
		});
		const unsubscribe = driver.subscribe(render);
		const stopWatching = deps.watchNotes(refreshQuietly);
		release = () => {
			unsubscribe();
			stopWatching();
		};
		render();
		refreshQuietly();
	};

	return { close, open };
}