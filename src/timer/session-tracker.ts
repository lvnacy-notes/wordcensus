/**
 * @file Keeps the latest figures of the session's note in memory, whether or not
 * anything shows them. Note access and change notices are passed in.
 */
import { createLastCounts } from './last-counts';
import { snapshotOf } from '../counting/note-count';
import type { SessionTracker, SessionTrackerDeps } from '../types';

/**
 * Creates the tracker. Call `begin` to start following changes, and `sync`
 * after every change to the timer.
 *
 * @param deps - Note access, the store holding the timer, and the note-change
 * subscription.
 * @returns The tracker.
 */
export function createSessionTracker(deps: SessionTrackerDeps): SessionTracker {
	const counts = createLastCounts();
	let followed: string | null = null;
	let latest = 0;
	/**
	 * False until the session's note has been read, so figures read for one
	 * session never serve the next.
	 */
	let held = false;
	let release: (() => void) | null = null;

	/**
	 * Gets the path of the session's note.
	 *
	 * @returns The path, or `null`.
	 */
	const target = (): string | null => deps.store.timer.session.binding?.path ?? null;

	/**
	 * Reads the session's note and remembers its figures; a read overtaken by
	 * a later one is dropped.
	 */
	const refresh = async (): Promise<void> => {
		followed = target();
		latest += 1;
		const token = latest;
		if (followed === null) {
			held = false;
			return;
		}
		const note = await deps.read(followed);
		if (note !== null && token === latest) {
			counts.remember(note.path, snapshotOf(note.count, note.settings));
			held = true;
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

		/**
		 * Follows the note.
		 *
		 * @param oldPath - The path before the move.
		 * @param newPath - The path after the move.
		 */
		move(oldPath, newPath): void {
			counts.move(oldPath, newPath);
		},

		/** The latest figures read for the note at `path`. */
		snapshot: (path) => held ? counts.recall(path) : null,
		/** Reads the note again when the session counts a different one. */
		sync(): void {
			if (target() !== followed) {
				refreshQuietly();
			}
		}
	};
}