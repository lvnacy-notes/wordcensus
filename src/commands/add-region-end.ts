/** @file The commands that insert a region's end marker. */
import type { Command } from 'obsidian';
import { SENTINEL_END } from '../types';

/**
 * Builds the command that inserts the marker that ends a counted region at the
 * cursor, replacing any selection.
 *
 * @returns The `add-region-end` command definition.
 */
export function buildEndCommand(): Command {
	return {
		editorCallback: (editor) => {
			editor.replaceSelection(SENTINEL_END);
		},
		id: 'add-region-end',
		name: 'Add word count region end'
	};
}