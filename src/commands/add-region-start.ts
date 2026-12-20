/** @file The commands that insert a region's start marker. */
import type { Command } from 'obsidian';
import { SENTINEL_START } from '../types';

/**
 * Builds the command that inserts the marker that starts a counted region at
 * the cursor, replacing any selection.
 *
 * @returns The `add-region-start` command definition.
 */
export function buildStartCommand(): Command {
	return {
		editorCallback: (editor) => {
			editor.replaceSelection(SENTINEL_START);
		},
		id: 'add-region-start',
		name: 'Add word count region start'
	};
}