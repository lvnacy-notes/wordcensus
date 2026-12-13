/** @file Adapter that builds the `wordcount` code block processor. */
import type { App, MarkdownPostProcessorContext } from 'obsidian';
import { readNoteText } from './note-source';
import { WordCountBlock } from './WordCountBlock';
import { createBlockController } from '../block/block-controller';
import { parseBlockSource } from '../block/block-model';
import type { NoteWatcher, Store } from '../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Builds the callback that renders each `wordcount` code block.
 *
 * @param app - The Obsidian application instance.
 * @param store - The settings store supplying the counting options.
 * @param watcher - The shared note watcher.
 * @returns The Markdown code block processor.
 */
export function buildProcessor(
	app: App,
	store: Store,
	watcher: NoteWatcher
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
		const controller = createBlockController({
			options: parseBlockSource(source),
			readText: () => readNoteText(app, ctx.sourcePath),
			store,
			// Watches only the note the block sits in.
			watchNotes: (handler) => watcher.watch(handler, { paths: () => [ctx.sourcePath] })
		});
		ctx.addChild(new WordCountBlock(el, controller));
	};
}