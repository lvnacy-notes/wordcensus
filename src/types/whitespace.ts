/** @file Exported constants and interfaces of whitespace reveal. */
import type { EditorView } from '@codemirror/view';
import type { WordCensusSettings } from './settings';

/******************************************************************************
 * Declared Variables
 *****************************************************************************/

/** The attribute that carries the glyph drawn over a whitespace character. */
export const GLYPH_ATTRIBUTE = 'data-wordcensus-glyph';

/** Drawn at a line break. */
export const LINE_BREAK_GLYPH = '¶';

/** Drawn over every whitespace character that is not a tab or a line break. */
export const SPACE_GLYPH = '·';

/** Drawn over a tab. */
export const TAB_GLYPH = '→';

/******************************************************************************
 * Interfaces
 *****************************************************************************/

/** What a whitespace highlighter needs from the rest of the plugin. */
export interface WhitespaceHighlighterDeps {
	/** The `word-count-heading` property of the note at `path`, or null. */
	headingProperty(path: string): string | null;
	/** The path of the note an editor shows, or null when it shows none. */
	path(view: EditorView): string | null;
	/** The saved settings. A new object after every change. */
	settings(): WordCensusSettings;
	/** Calls `handler` with the path of a note whose properties changed. Returns the stop function. */
	watchProperties(handler: (path: string) => void): () => void;
}

/** One whitespace character to draw a glyph for. */
export interface WhitespaceMark {
	/** Offset of the character. */
	from: number;
	glyph: string;
}
