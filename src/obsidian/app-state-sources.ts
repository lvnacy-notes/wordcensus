/** @file Watches the focus and visibility of every Obsidian window, the main window and popouts. */

import type { Plugin } from 'obsidian';
import type { AppStateSources } from '../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Connects an app state monitor to the plugin's windows. Popout windows are
 * followed as they open and close.
 *
 * @param plugin - The plugin that owns the registered events.
 * @returns The sources for the monitor.
 */
export function buildAppStateSources(plugin: Plugin): AppStateSources {
	const { workspace } = plugin.app;
	const windows = new Set<Window>();
	let blurred: () => void = () => undefined;
	let changed: () => void = () => undefined;

	/** Starts listening to a window, once. */
	const follow = (win: Window): void => {
		if (windows.has(win)) {
			return;
		}
		windows.add(win);
		plugin.registerDomEvent(
			win,
			'blur',
			() => blurred()
		);
		plugin.registerDomEvent(
			win,
			'focus',
			() => changed()
		);
		plugin.registerDomEvent(
			win.document,
			'visibilitychange',
			() => changed()
		);
	};

	follow(window);
	plugin.registerEvent(workspace.on('window-open', (_container, win) => {
		follow(win);
		changed();
	}));
	plugin.registerEvent(workspace.on('window-close', (_container, win) => {
		windows.delete(win);
		changed();
	}));
	// Popouts already open when the plugin loads.
	workspace.onLayoutReady(() => {
		workspace.iterateAllLeaves((leaf) => follow(leaf.getContainer().win));
		changed();
	});

	return {
		defer: (handler, delayMs) => {
			const id = window.setTimeout(handler, delayMs);
			return () => window.clearTimeout(id);
		},
		onBlur: (handler) => {
			blurred = handler;
		},
		onChange: (handler) => {
			changed = handler;
		},
		read: () => [...windows].map((win) => ({ focused: win.document.hasFocus(), hidden: win.document.visibilityState === 'hidden' }))
	};
}