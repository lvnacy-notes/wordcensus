/**
 * @file Watches the windows and reports changes of app state. A loss of focus
 * is judged a moment later, so that focus moving between windows is not a
 * change. Everything about the windows is passed in.
 */
import { combineAppState } from './app-state';
import type {
	AppState,
	AppStateMonitor,
	AppStateSources
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** How long after a loss of focus the app state is judged, in milliseconds. */
export const BLUR_DELAY_MS = 100;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Creates a monitor, which starts watching at once.
 *
 * @param sources - Reads the windows, reports their events and defers work.
 * @returns The monitor.
 */
export function createAppStateMonitor(sources: AppStateSources): AppStateMonitor {
	const blurHandlers = new Set<() => void>();
	const changeHandlers = new Set<(state: AppState) => void>();
	let current = combineAppState(sources.read());
	let cancel: (() => void) | null = null;

	/** Drops a judgement that is still waiting. */
	const stopWaiting = (): void => {
		cancel?.();
		cancel = null;
	};

	/** Reads the windows and reports the state if it has changed. */
	const judge = (): void => {
		stopWaiting();
		const next = combineAppState(sources.read());
		if (next === current) {
			return;
		}
		current = next;
		for (const handler of [...changeHandlers]) {
			handler(next);
		}
	};

	sources.onBlur(() => {
		for (const handler of [...blurHandlers]) {
			handler();
		}
		stopWaiting();
		cancel = sources.defer(judge, BLUR_DELAY_MS);
	});
	sources.onChange(judge);

	return {
		/** The state at the last change. */
		current: () => current,
		/** Stops waiting and drops every handler. */
		dispose(): void {
			stopWaiting();
			blurHandlers.clear();
			changeHandlers.clear();
		},
		/** Calls `handler` on every loss of focus. */
		onBlur(handler): void {
			blurHandlers.add(handler);
		},
		/** Calls `handler` on every change of state. */
		onChange(handler): void {
			changeHandlers.add(handler);
		}
	};
}
