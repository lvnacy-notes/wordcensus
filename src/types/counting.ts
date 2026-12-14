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
	includeEmbeds: false
});

/** Every choice of include code blocks, footnotes and embeds: eight in all. */
export const INCLUDE_CHOICES: readonly CountOptions[] = Object.freeze(Array.from({ length: 8 }, (_, bits): CountOptions => ({
	includeCodeBlocks: (bits & 4) !== 0,
	includeEmbeds: (bits & 1) !== 0,
	includeFootnotes: (bits & 2) !== 0
})));

/******************************************************************************
 * Types
 *****************************************************************************/

/** The figures of a region, each null when they cannot be read. */
export type NoteFigures = { [Figure in keyof TextCounts]: TextCounts[Figure] | null };

/** What a page is measured in. */
export type PageUnit = 'words' | 'characters';

/** Which rule produced a region. */
export type RegionMode = 'heading' | 'note' | 'sentinel';

/** A region's mode, text and source ranges, with mode-specific details. */
export type RegionResult =
	| {
		mode: 'note';
		text: string;
		ranges: SourceRange[]
	} | {
		mode: 'sentinel';
		text: string;
		ranges: SourceRange[];
		pairs: number
	} | {
		mode: 'heading';
		text: string;
		ranges: SourceRange[];
		heading: string;
		found: boolean
	};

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
	/** Count footnote definitions (and inline footnotes). */
	includeFootnotes: boolean;
	/**
	 * Count the text of embeds (`![[...]]` and `![alt](url)`). This only
	 * counts the embed's own text (target or alias, or alt text); it does
	 * not resolve and count the embedded note's contents.
	 */
	includeEmbeds: boolean;
}

export interface HeadingRegion {
	/** The heading exactly as written in the note, without its `#` markers. */
	heading: string;
	/** Where the section lies in the note's text, with LF line endings. */
	ranges: SourceRange[];
	text: string;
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
export interface NoteInfo {
	count: NoteCount;
	path: string;
	/** The values in effect for the note: the saved settings, with those its blocks set. */
	settings: WordCensusSettings;
	title: string;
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
	hold(value: string): string;
	/** Puts every stored value back in place of its placeholder. */
	restore(text: string): string;
}

/** The slice of `Intl.Segmenter` that this module needs. */
export interface WordSegmenter {
	segment(input: string): Iterable<{ isWordLike?: boolean }>;
}
