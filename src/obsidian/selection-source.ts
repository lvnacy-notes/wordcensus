/** @file Adapter that publishes the active editor's selection to the selection state. */
import {
	debounce,
	editorInfoField,
	MarkdownView,
	type Plugin
} from 'obsidian';
import { EditorView } from '@codemirror/view';
import { findHostEditor } from './editor-extension';
import { buildSelection } from '../selection/selection-model';
import type { NoteSelection, SelectionState } from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The longest a selection waits to be published while it changes, in milliseconds. */
const PUBLISH_DELAY_MS = 150;

/** The pause that lets the events of one change of tab or view mode arrive together, in milliseconds. */
const REREAD_DELAY_MS = 50;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Gets the selection of one editor. The editor of a table cell has the cell's
 * text for its document, so the note is its host editor's.
 *
 * @param view - The editor.
 * @returns The selection, or `null` when nothing is selected or the editor shows no note.
 */
function selectionOfView(view: EditorView): NoteSelection | null {
	const host = findHostEditor(view);
	const path = (host ?? view).state.field(editorInfoField, false)?.file?.path ?? null;
	if (path === null) {
		return null;
	}
	return buildSelection(
		path,
		view.state.selection.ranges,
		host === null
			? null
			: { position: host.posAtDOM(view.dom), text: view.state.doc.toString() }
	);
}

/**
 * Starts publishing the selection of the editor that has focus, and reads it
 * again when the active note, the tab or the view mode changes, since an editor
 * that is not focused does not report. Reading view has no selection to count.
 *
 * @param plugin - The plugin that owns the editor extension and the events.
 * @param selections - Where the selection is published.
 */
export function startSelectionTracking(plugin: Plugin, selections: SelectionState): void {
	const { workspace } = plugin.app;
	let pending: EditorView | null = null;

	/** Publishes the selection of the editor that last changed, if it still has focus. */
	const publishPending = debounce(() => {
		const view = pending;
		pending = null;
		if (view !== null && view.dom.isConnected && view.hasFocus) {
			selections.publish(selectionOfView(view));
		}
	}, PUBLISH_DELAY_MS);

	/** Publishes the selection of the note in the most recent tab of the main window, or none in Reading view. */
	const reread = debounce(() => {
		const view = workspace.getMostRecentLeaf()?.view;
		if (!(view instanceof MarkdownView) || view.file === null || view.getMode() !== 'source') {
			selections.publish(null);
			return;
		}
		// The editor of a table cell has focus and reports for itself.
		if (view.containerEl.querySelector('.cm-editor .cm-editor.cm-focused') !== null) {
			return;
		}
		const { editor } = view;
		selections.publish(buildSelection(
			view.file.path,
			editor.listSelections().map(({ anchor, head }) => {
				const first = editor.posToOffset(anchor);
				const last = editor.posToOffset(head);
				return { from: Math.min(first, last), to: Math.max(first, last) };
			}),
			null
		));
	}, REREAD_DELAY_MS);

	plugin.registerEditorExtension(EditorView.updateListener.of((update) => {
		if ((update.selectionSet || update.docChanged || update.focusChanged) && update.view.hasFocus) {
			pending = update.view;
			publishPending();
		}
	}));
	plugin.registerEvent(workspace.on('active-leaf-change', reread));
	plugin.registerEvent(workspace.on('file-open', reread));
	plugin.registerEvent(workspace.on('layout-change', reread));
	plugin.register(() => {
		publishPending.cancel();
		reread.cancel();
	});
}
