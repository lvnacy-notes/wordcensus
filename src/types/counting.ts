/** @file Exported constants, types and interfaces of counting and regions. */
import type { BlockSettings } from './block';
import type { WordCensusSettings } from './settings';

/******************************************************************************
 * Declared Variables
 *****************************************************************************/

/** The counting options used for any option not passed to `countWords`. */
export const DEFAULT_COUNT_OPTIONS: Readonly<CountOptions> = Object.freeze({
	includeCodeBlocks: false,
	includeFootnotes: true,
	includeEmbeds: false,
	includeInlineCode: false,
	includeComments: false
});

/** Every choice of what to include, on or off for each of the five: 32 in all. */
export const INCLUDE_CHOICES: readonly CountOptions[] = Object.freeze(Array.from({ length: 32 }, (_, bits): CountOptions => ({
	includeCodeBlocks: (bits & 16) !== 0,
	includeComments: (bits & 1) !== 0,
	includeEmbeds: (bits & 4) !== 0,
	includeFootnotes: (bits & 8) !== 0,
	includeInlineCode: (bits & 2) !== 0
})));

/******************************************************************************
 * Types
 *****************************************************************************/

/** The figures of a region, each null when they cannot be read. */
export type NoteFigures = { [Figure in keyof TextCounts]: TextCounts[Figure] | null };

/** What a span of a note is: something that is counted, or not, as a whole. */
export type NoteSpanKind = 'code' | 'comment' | 'fence' | 'frontmatter' | 'marker';

/** What a page is measured in. */
export type PageUnit = 'words' | 'characters';

/** Which rule produced a region. */
export type RegionMode = 'heading' | 'note' | 'sentinel';

/** A region's mode, text and source ranges, with mode-specific details. */
export type RegionResult = RegionResultNote | RegionResultSentinel | RegionResultHeading;

/** The kind of a text segment: prose, fenced code, or a `wordcount` block. */
export type SegmentKind = 'prose' | 'code' | 'wordcount';

/** Whether characters are counted with Markdown syntax removed or kept. */
export type TextForm = 'plain' | 'formatted';

/******************************************************************************
 * Interfaces
 *****************************************************************************/

/** The four character figures of a region. */
export interface CharacterCounts {
	/** Characters with Markdown syntax removed, spaces included. */
	characters: number;
	/** Characters with Markdown syntax kept, spaces included. */
	charactersFormatted: number;
	/** Characters with Markdown syntax kept, without whitespace. */
	charactersFormattedNoSpaces: number;
	/** Characters with Markdown syntax removed, without whitespace. */
	charactersNoSpaces: number;
}

export interface CountOptions {
	/** Count the contents of fenced code blocks. */
	includeCodeBlocks: boolean;
	/** Count the text of HTML and `%%` comments. Sentinel markers are never counted. */
	includeComments: boolean;
	/**
	 * Count the text of embeds (`![[...]]` and `![alt](url)`). This only
	 * counts the embed's own text (target or alias, or alt text); it does
	 * not resolve and count the embedded note's contents.
	 */
	includeEmbeds: boolean;
	/** Count footnote definitions (and inline footnotes). */
	includeFootnotes: boolean;
	/** Count the code in inline code spans. */
	includeInlineCode: boolean;
}

export interface CountWithSettings {
	count: NoteCount;
	settings: WordCensusSettings;
}

export interface HeadingRegion extends RegionText {
	/** The heading exactly as written in the note, without its `#` markers. */
	heading: string;
}

/**
 * The result of counting one note's region. Every figure is null when the
 * region is missing.
 */
export interface NoteCount extends NoteFigures {
	/** The heading counted under, or null outside heading mode. */
	heading: string | null;
	/** False when a configured heading matched nothing. Always true outside heading mode. */
	headingFound: boolean;
	/** The markers that bound the region. */
	markers: RegionMarkers;
	/** Which rule produced the region. */
	mode: RegionMode;
	/** Number of start and end marker pairs, or zero outside sentinel mode. */
	pairs: number;
}

/** A note, with the count of its region. */
export interface NoteInfo extends CountWithSettings {
	path: string;
	/** The figures of the active editor's selection inside the region, or null when there is none. */
	selection: TextCounts | null;
	title: string;
}

/**
 * A stretch of a note's text that is frontmatter, a fenced block, an inline
 * code span, a comment or a sentinel marker, as offsets into it.
 */
export interface NoteSpan extends SourceRange {
	/** The spans inside a comment; empty for any other kind. */
	children: NoteSpan[];
	/** Offset of the first character inside the delimiters. */
	contentFrom: number;
	/** Offset just past the last character inside the delimiters. */
	contentTo: number;
	kind: NoteSpanKind;
}

/** A note's text, with what is needed to count it. */
export interface NoteText {
	/** The settings the note's `wordcount` blocks set. */
	blockSettings: BlockSettings;
	/** The note's own `word-count-heading` property, or null. */
	headingOverride: string | null;
	path: string;
	text: string;
	title: string;
}

export interface PanelSummary {
	detail: string;
	headline: string;
}

export interface RegionConfig {
	/** The configured heading to count under, if any. Blank means none. */
	heading?: string | null;
}

/** How many sentinel markers are in effect. */
export interface RegionMarkers {
	/** End markers that close a region. */
	ends: number;
	/** Start markers that open a region. */
	starts: number;
}

/** How the spans of a note are written into the text a counter reads. */
export interface RenderOptions extends CountOptions {
	/** Stands in the place of anything left out. */
	gap: string;
	/** Sets text aside from the counter's cleaning rules. */
	hold(this: void, value: string): string;
	/** Keep the backticks of included inline code. */
	keepBackticks: boolean;
	/** Keep the markers of included comments. */
	keepMarkers: boolean;
}

/** The figures of a region as they stood at one moment. */
export interface RegionSnapshot {
	/** Null when the region is missing. */
	counts: TextCounts | null;
	/** The heading counted under, or null outside heading mode. */
	heading: string | null;
	/** The choice of what to include that `counts` was made with. */
	include: CountOptions;
	markers: RegionMarkers;
	mode: RegionMode;
}

/**
 * A region's mode, text and source ranges, with mode-specific details.
 * For use with RegionResult, which is a union of these three interfaces.
*/
interface RegionResultNote extends RegionText {
	mode: 'note';
}

interface RegionResultSentinel extends RegionText {
	mode: 'sentinel';
	pairs: number;
}

interface RegionResultHeading extends HeadingRegion {
	mode: 'heading';
	found: boolean;
}

export interface RegionText {
	text: string;
	ranges: SourceRange[];
}

export interface SessionCount {
	/**
	 * The bound note's count, or null when the session has no note or it
	 * cannot be read.
	 */
	count: NoteCount | null;
	/** The settings the bound note is counted and shown with. */
	settings: WordCensusSettings;
}

/** A stretch of a note's text, as offsets into it. */
export interface SourceRange {
	/** Offset of the first character in the range. */
	from: number;
	/** Offset just past the last character in the range. */
	to: number;
}

/** Everything counted in a region. */
export interface TextCounts extends CharacterCounts {
	words: number;
}

/** A run of text of one kind. */
export interface TextSegment {
	/** The opening and closing fence lines of a code segment; empty for prose. */
	fences: string[];
	kind: SegmentKind;
	text: string;
}

/** Text set aside behind placeholders while it is cleaned. */
export interface TokenStore {
	/** Stores `value` and returns the placeholder that stands for it. */
	hold(this: void, value: string): string;
	/** Puts every stored value back in place of its placeholder. */
	restore(this: void, text: string): string;
}

/** The slice of `Intl.Segmenter` that this module needs. */
export interface WordSegmenter {
	segment(input: string): Iterable<{ isWordLike?: boolean }>;
}