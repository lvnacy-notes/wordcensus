/**
 * @file Controller that keeps the status bar item showing the active note's
 * count.
 */
import { buildStatusContent } from './status-bar-model';
import type { StatusBarController, StatusBarControllerDeps } from '../types';

/**
 * Creates a status bar controller, stopped until `start` is called.
 *
 * @param deps - The display, settings store, note access, and note-change subscription.
 * @returns A controller with `start` and `stop`.
 */
export function createStatusBarController(deps: StatusBarControllerDeps): StatusBarController {
	let generation = 0;
	let release: (() => void) | null = null;

	/**
	 * Shows the active note's count, or hides the item, dropping the result if stopped meanwhile.
	 *
	 * @returns A promise that resolves when the item is up to date.
	 */
	const refresh = async (): Promise<void> => {
		const token = generation;
		const note = await deps.readNote();
		if (token !== generation) {
			return;
		}
		// A block can turn the item on or off for its note, so the note is read first.
		const content = note?.settings.showStatusBar === true
			? buildStatusContent(
				note.count,
				note.settings,
				note.selection
			)
			: null;
		if (content === null) {
			deps.display.hide();
			return;
		}
		deps.display.show(content.text, content.tooltip);
	};

	/** Runs `refresh`, logging any failure. */
	const refreshQuietly = (): void => {
		refresh().catch((error: unknown) => {
			console.error('Word Census: failed to read the note', error);
		});
	};

	/** Releases the note watch and hides the item. */
	const stop = (): void => {
		generation += 1;
		release?.();
		release = null;
		deps.display.hide();
	};

	/** Starts watching notes and refreshes, restarting if already started. */
	const start = (): void => {
		stop();
		// The watcher also reports setting changes, which can show or hide the item.
		release = deps.watchNotes(refreshQuietly);
		refreshQuietly();
	};

	return { start, stop };
}