/** @file The command that turns whitespace reveal on and off. */
import type { Command } from 'obsidian';
import type { Store } from '../types';

/**
 * Builds the command that flips the saved whitespace reveal setting.
 *
 * @param store - The settings store.
 * @returns The `toggle-whitespace-reveal` command definition.
 */
export function buildToggleWhitespaceCommand(store: Store): Command {
	return {
		callback: () => {
			void store.updateSettings({ revealWhitespace: !store.settings.revealWhitespace });
		},
		id: 'toggle-whitespace-reveal',
		name: 'Toggle whitespace reveal'
	};
}