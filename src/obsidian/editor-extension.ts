/** @file Adapter that builds the editor extension from Obsidian and the store. */
import { editorInfoField, type App } from 'obsidian';
import type { Extension } from '@codemirror/state';
import { ViewPlugin } from '@codemirror/view';
import { readHeadingProperty } from './note-source';
import { WhitespaceHighlighter } from '../whitespace/WhitespaceHighlighter';
import type { Store, WhitespaceHighlighterDeps } from '../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Builds the CodeMirror extension that draws in the plugin's editors.
 *
 * @param app - The Obsidian application instance.
 * @param store - The settings store.
 * @returns The extension, for `registerEditorExtension`.
 */
export function buildEditorExtension(app: App, store: Store): Extension {
	const deps: WhitespaceHighlighterDeps = {
		headingProperty: (path) => {
			const file = app.vault.getFileByPath(path);
			return file === null ? null : readHeadingProperty(app, file);
		},
		path: (view) => view.state.field(editorInfoField, false)?.file?.path ?? null,
		settings: () => store.settings,
		watchProperties: (handler) => {
			const ref = app.metadataCache.on('changed', (file) => handler(file.path));
			return () => {
				app.metadataCache.offref(ref);
			};
		}
	};
	return ViewPlugin.define((view) => new WhitespaceHighlighter(view, deps), { decorations: (highlighter) => highlighter.decorations });
}