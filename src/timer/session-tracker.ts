/**
 * @file Keeps the latest figures of the session's note in memory, counted with
 * the session's own settings, whether or not anything shows them. Note access
 * and change notices are passed in.
 */

import { snapshotOf } from '../counting/note-count';
import { createLastCounts } from './last-counts';
import type { SessionTracker, SessionTrackerDeps } from '../types';

/**
 * Creates the tracker. Call `begin` to start following changes, and `sync`
 * after every change to the timer.
 *
 * @param deps - Note access, the store holding the timer, and the note-change subscription.
 * @returns The tracker.
 */
export function createSessionTracker(deps: SessionTrackerDeps): SessionTracker {
	const counts = createLastCounts();
	let followed = '';
	let latest = 0;
	/** The counting settings of the figures held, or null when none may be used. */
	let countedAs: string | null = null;
	let release: (() => void) | null = null;

	/** Names what is being counted: the session's note and counting settings. */
	const target = (): string => {
		const { binding, counting } = deps.store.timer.session;
		return JSON.stringify([binding?.path ?? null, counting ?? null]);
	};

	/** Names the session's counting settings. */
	const countingKey = (): string => JSON.stringify(deps.store.timer.session.counting ?? null);

	/** Reads the session's note and remembers its figures; a read overtaken by a later one is dropped. */
	const refresh = async (): Promise<void> => {
		const { binding, counting } = deps.store.timer.session;
		followed = target();
		latest += 1;
		const token = latest;
		if (binding === null) {
			// Figures read for one session never serve the next.
			countedAs = null;
			return;
		}
		const key = countingKey();
		const note = await deps.read(binding.path, counting);
		if (note !== null && token === latest) {
			counts.remember(note.path, snapshotOf(note.count));
			countedAs = key;
		}
	};

	/** Runs `refresh`, logging any failure. */
	const refreshQuietly = (): void => {
		refresh().catch((error: unknown) => {
			console.error('Word Census: failed to read the session\'s note', error);
		});
	};

	return {
		/** Reads the session's note now and whenever notes change. */
		begin(): void {
			release?.();
			release = deps.watch(refreshQuietly);
			refreshQuietly();
		},
		/** Stops following changes. */
		end(): void {
			release?.();
			release = null;
		},
		/** Follows the note from `oldPath` to `newPath`. */
		move(oldPath, newPath): void {
			counts.move(oldPath, newPath);
		},
		/** The latest figures read for the note at `path`, counted as the session now counts. */
		snapshot: (path) => countedAs === countingKey() ? counts.recall(path) : null,
		/** Reads the note again when the session counts a different note, or counts it differently. */
		sync(): void {
			if (target() !== followed) {
				refreshQuietly();
			}
		}
	};
}
