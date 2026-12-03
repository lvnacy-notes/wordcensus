/** @file Judges the app state from the state of every window. Imports nothing from Obsidian. */
import type { AppState, WindowState } from '../types';

/**
 * Combines the windows into one app state.
 *
 * @param windows - The state of every open window.
 * @returns `active` when some visible window has focus, `background` when every window is hidden, and `unfocused` otherwise.
 */
export function combineAppState(windows: readonly WindowState[]): AppState {
	if (windows.some((window) => window.focused && !window.hidden)) {
		return 'active';
	}
	return windows.every((window) => window.hidden) ? 'background' : 'unfocused';
}