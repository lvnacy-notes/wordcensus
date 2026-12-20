/** @file Adapter that builds the editor extension from Obsidian and the store. */
import { editorInfoField, type App } from 'obsidian';
import type { Extension } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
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

/**
 * Finds the editor that holds another, as a note's editor holds the editor of a
 * table cell.
 *
 * @param view - The editor to look around.
 * @returns The host editor, or `null` when `view` is not inside one.
 */
export function findHostEditor(view: EditorView): EditorView | null {
	const element = view.dom.parentElement?.closest<HTMLElement>('.cm-editor') ?? null;
	return element === null ? null : EditorView.findFromDOM(element);
}