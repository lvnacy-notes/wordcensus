/** @file Adapter that builds the `wordcount` code block processor. */
import type { App, MarkdownPostProcessorContext } from 'obsidian';
import { readNoteText } from './note-source';
import { openNote } from './open-note';
import { WordCountBlock } from './WordCountBlock';
import { createBlockController } from '../block/block-controller';
import {
	parseBlockSource,
	usesSession,
	watchedPaths
} from '../block/block-model';
import type {
	NoteWatcher,
	SelectionState,
	Store,
	TimerDriver
} from '../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Builds the callback that renders each `wordcount` code block.
 *
 * @param app - The Obsidian application instance.
 * @param store - The settings store supplying the counting options.
 * @param watcher - The shared note watcher.
 * @param driver - The timer driver, for blocks that show the session.
 * @param selections - The active editor's selection, for blocks that show it.
 * @returns The Markdown code block processor.
 */
export function buildProcessor(
	app: App,
	store: Store,
	watcher: NoteWatcher,
	driver: TimerDriver,
	selections: SelectionState
): (
	source: string,
	el: HTMLElement,
	ctx: MarkdownPostProcessorContext
) => void {
	return (
		source,
		el,
		ctx
	) => {
		const options = parseBlockSource(source);
		const session = usesSession(options.display);
		const controller = createBlockController({
			now: Date.now,
			openNote: (path) => {
				openNote(app, path).catch((error: unknown) => {
					console.error('Word Census: failed to open the session\'s note', error);
				});
			},
			options,
			readSelection: () => selections.current(),
			readSessionText: (path) => readNoteText(app, path),
			readText: () => readNoteText(app, ctx.sourcePath),
			store,
			subscribeSelection: (handler) => selections.subscribe(handler),
			subscribeTimer: (handler) => driver.subscribe(handler),
			// Watches the note the block sits in, and the session's note when the block shows it.
			watchNotes: (handler) => watcher.watch(handler, { paths: () => watchedPaths(
				ctx.sourcePath,
				session,
				store.timer.session.binding
			) })
		});
		ctx.addChild(new WordCountBlock(el, controller));
	};
}