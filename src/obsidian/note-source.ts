/**
 * @file Reads notes from the vault: their text, properties, and counts.
 * Watching for changes is in `watcher-sources.ts`.
 */
import {
	MarkdownView,
	TFile,
	type App
} from 'obsidian';
import { findBlockHeading, findBlockSettings } from '../block/block-model';
import { countChoices } from '../counting/choices';
import { describeNote } from '../counting/note-count';
import type {
	NoteInfo,
	NoteSelection,
	NoteText,
	SessionBaselines,
	Store
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The frontmatter property that gives a note its own heading. */
const HEADING_PROPERTY = 'word-count-heading';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Counts the region of the note at `path` once for each choice of what to
 * include, as a session needs at its start.
 *
 * @param app - The Obsidian application instance.
 * @param store - The settings store supplying the heading.
 * @param path - The note's vault path.
 * @returns The figures for each choice, or `null` when there is no such Markdown note.
 */
export async function readBaselines(
	app: App,
	store: Store,
	path: string
): Promise<SessionBaselines | null> {
	const note = await readNoteText(app, path);
	return note === null
		? null
		: countChoices(note, store.settings);
}

/**
 * Reads a note's own heading from its `word-count-heading` property.
 *
 * @param app - The Obsidian application instance.
 * @param file - The note file.
 * @returns The heading, or `null` when the property is missing or not a string.
 */
export function readHeadingProperty(app: App, file: TFile): string | null {
	const value: unknown = app.metadataCache.getFileCache(file)?.frontmatter?.[HEADING_PROPERTY];
	return typeof value === 'string' ? value : null;
}

/**
 * Counts the region of the note at `path`, or of the active note when `path`
 * is omitted.
 *
 * @param app - The Obsidian application instance.
 * @param store - The settings store supplying the counting options.
 * @param path - The note's vault path; omit for the active note.
 * @param selection - The active editor's selection, counted when it is in the
 * note.
 * @returns The note's count, path, and title, or `null` when there is no such
 * Markdown note.
 */
export async function readNote(
	app: App,
	store: Store,
	path?: string,
	selection: NoteSelection | null = null
): Promise<NoteInfo | null> {
	const note = await readNoteText(app, path);
	return note === null
		? null
		: describeNote(
			note,
			store.settings,
			selection
		);
}

/**
 * Reads the text of the note at `path`, or of the active note when `path` is
 * omitted, along with the heading it should be counted under (a `wordcount`
 * block's heading, else the note's own heading property) and the settings its
 * blocks set.
 *
 * @param app - The Obsidian application instance.
 * @param path - The note's vault path; omit for the active note.
 * @returns The note's text, path, title, heading override and block settings, or `null` when there is no such Markdown note.
 */
export async function readNoteText(app: App, path?: string): Promise<NoteText | null> {
	const file = path === undefined
		? app.workspace.getActiveFile()
		: app.vault.getAbstractFileByPath(path);
	if (!(file instanceof TFile) || file.extension !== 'md') {
		return null;
	}
	const text = await readText(app, file);
	return {
		blockSettings: findBlockSettings(text),
		headingOverride: findBlockHeading(text) ?? readHeadingProperty(app, file),
		path: file.path,
		text,
		title: file.basename
	};
}

/**
 * Reads a note's text, including edits not yet saved when the note is open.
 *
 * @param app - The Obsidian application instance.
 * @param file - The note file.
 * @returns The open editor's text, otherwise the cached file text.
 */
async function readText(app: App, file: TFile): Promise<string> {
	for (const leaf of app.workspace.getLeavesOfType('markdown')) {
		if (leaf.view instanceof MarkdownView && leaf.view.file?.path === file.path) {
			return leaf.view.getViewData();
		}
	}
	return await app.vault.cachedRead(file);
}