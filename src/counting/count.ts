/** @file Pure counting of a region's words and characters. */
import { countCharacters } from './characters';
import { renderRange, scanNote } from './scan';
import {
	createTokens,
	processFootnoteDefinitions,
	splitFences
} from './segments';
import {
	AUTOLINK,
	BLOCKQUOTE,
	BLOCK_ID,
	CALLOUT,
	DEFAULT_COUNT_OPTIONS,
	EMBED_WIKILINK,
	FOOTNOTE_REFERENCE,
	HTML_TAG,
	INLINE_FOOTNOTE,
	LINK_REFERENCE_DEFINITION,
	MARKDOWN_LINK,
	REFERENCE_LINK,
	WIKILINK,
	type CountOptions,
	type SourceRange,
	type TextCounts,
	type WordSegmenter
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** A single letter or number. */
const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;

/** Character-class body for scripts written without spaces between words; excludes Hangul. */
const NON_SPACED_SCRIPTS = [
	'\\p{Script=Han}',
	'\\p{Script=Hiragana}',
	'\\p{Script=Katakana}',
	'\\p{Script=Thai}',
	'\\p{Script=Lao}',
	'\\p{Script=Khmer}',
	'\\p{Script=Myanmar}'
].join('');

/** A single character from a non-spaced script. */
const NON_SPACED = new RegExp(`[${ NON_SPACED_SCRIPTS }]`, 'u');

/** Splits a chunk into single non-spaced characters and runs of everything else. */
const NON_SPACED_SPLIT = new RegExp(`[${ NON_SPACED_SCRIPTS }]|[^${ NON_SPACED_SCRIPTS }]+`, 'gu');

/** An image embed (`![alt](url)`). Group 1 is the alt text. */
const EMBED_IMAGE = /!\[([^\]\n]*)\]\((?:<[^>\n]*>|[^)\n]*)\)/g;

/** A bare `http`, `ftp`, or `www` URL. */
const BARE_URL = /\b(?:https?:\/\/|ftp:\/\/|www\.)\S+/gi;

/** A leading bullet or number, with an optional task checkbox. */
const LIST_MARKER = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[^\]\n]\][ \t]+)?/gm;

/** A table column pipe. */
const TABLE_PIPE = /\|/g;

/** The memoized platform segmenter; `null` when unavailable, `undefined` until first looked up. */
let cachedSegmenter: WordSegmenter | null | undefined;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Counts the words in one whitespace-delimited chunk.
 *
 * @param chunk - The chunk of non-whitespace text.
 * @param segmenter - The segmenter for non-spaced scripts, or `null` for the per-character fallback.
 * @returns The number of words in the chunk.
 */
function countChunk(chunk: string, segmenter: WordSegmenter | null): number {
	if (!LETTER_OR_NUMBER.test(chunk)) {
		return 0;
	}
	if (!NON_SPACED.test(chunk)) {
		return 1;
	}
	if (segmenter) {
		let words = 0;
		for (const segment of segmenter.segment(chunk)) {
			if (segment.isWordLike) {
				words++;
			}
		}
		return words;
	}
	// Fallback: one word per non-spaced character, and one per run of
	// anything else that contains a letter or number.
	let words = 0;
	for (const part of chunk.match(NON_SPACED_SPLIT) ?? []) {
		if (NON_SPACED.test(part) || LETTER_OR_NUMBER.test(part)) {
			words++;
		}
	}
	return words;
}

/**
 * Counts the words and characters of a region of a note. Comments, inline code
 * and fences are worked out from the whole note, so a comment or code span that
 * starts outside the region still holds what it covers inside it.
 *
 * @param source - The note text, with LF line endings.
 * @param ranges - The region's ranges in `source`, in order.
 * @param options - Counting options; unspecified options use `DEFAULT_COUNT_OPTIONS`.
 * @param segmenter - The word segmenter. Defaults to the platform's `Intl.Segmenter`; `null` forces the per-character fallback for non-spaced scripts.
 * @returns The words and the four character figures.
 */
export function countRanges(
	source: string,
	ranges: readonly SourceRange[],
	options: Partial<CountOptions> = {},
	segmenter: WordSegmenter | null = getDefaultSegmenter()
): TextCounts {
	const resolved: CountOptions = { ...DEFAULT_COUNT_OPTIONS, ...options };
	const spans = scanNote(source);
	const tokens = createTokens();
	const region = ranges.map((range) => renderRange(
		source,
		spans,
		range,
		{
			...resolved,
			gap: ' ',
			hold: tokens.hold,
			// A backtick is never a word, and it can end one.
			keepBackticks: true,
			keepMarkers: false
		}
	)).join('\n');

	const parts: string[] = [];
	for (const segment of splitFences(region)) {
		if (segment.kind === 'prose') {
			parts.push(stripProse(segment.text, resolved));
		} else if (segment.kind === 'code' && resolved.includeCodeBlocks) {
			parts.push(segment.text);
		}
		// `wordcount` blocks are never counted.
	}

	let words = 0;
	for (const chunk of tokens.restore(parts.join('\n')).split(/\s+/)) {
		if (chunk !== '') {
			words += countChunk(chunk, segmenter);
		}
	}
	const characters = countCharacters(
		source,
		resolved,
		ranges,
		spans
	);
	return { words, ...characters };
}

/**
 * Counts the words and characters of `text` in one call.
 *
 * @param text - The text to count, as a whole note.
 * @param options - Counting options; unspecified options use `DEFAULT_COUNT_OPTIONS`.
 * @param segmenter - The word segmenter. Defaults to the platform's `Intl.Segmenter`; `null` forces the per-character fallback for non-spaced scripts.
 * @returns The words and the four character figures.
 */
export function countText(
	text: string,
	options: Partial<CountOptions> = {},
	segmenter: WordSegmenter | null = getDefaultSegmenter()
): TextCounts {
	const source = text.replace(/\r\n?/g, '\n');
	return countRanges(
		source,
		[{ from: 0, to: source.length }],
		options,
		segmenter
	);
}

/**
 * Counts the words in `text`.
 *
 * @param text - The region text to count.
 * @param options - Counting options; unspecified options use `DEFAULT_COUNT_OPTIONS`.
 * @param segmenter - The word segmenter. Defaults to the platform's `Intl.Segmenter`; `null` forces the per-character fallback for non-spaced scripts.
 * @returns The number of words.
 */
export function countWords(
	text: string,
	options: Partial<CountOptions> = {},
	segmenter: WordSegmenter | null = getDefaultSegmenter()
): number {
	return countText(
		text,
		options,
		segmenter
	).words;
}

/**
 * Gets the platform's word segmenter, memoized.
 *
 * @returns The segmenter, or `null` where `Intl.Segmenter` is unavailable.
 */
function getDefaultSegmenter(): WordSegmenter | null {
	if (cachedSegmenter === undefined) {
		cachedSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
			? new Intl.Segmenter(undefined, { granularity: 'word' })
			: null;
	}
	return cachedSegmenter;
}

/**
 * Removes Markdown machinery from a prose segment, leaving words.
 *
 * @param text - The prose text.
 * @param options - The resolved counting options.
 * @returns The text with Markdown syntax removed or unwrapped.
 */
function stripProse(text: string, options: CountOptions): string {
	const { includeFootnotes, includeEmbeds } = options;

	let result = processFootnoteDefinitions(text, includeFootnotes)
		.replace(LINK_REFERENCE_DEFINITION, ' ')
		.replace(INLINE_FOOTNOTE, (_match, inner: string) => includeFootnotes ? ` ${ inner } ` : ' ')
		.replace(FOOTNOTE_REFERENCE, ' ');

	// Embeds are stripped before links are unwrapped.
	result = result
		.replace(EMBED_WIKILINK, (_match, inner: string) => includeEmbeds ? ` ${ wikilinkText(inner) } ` : ' ')
		.replace(EMBED_IMAGE, (_match, alt: string) => includeEmbeds ? ` ${ alt } ` : ' ')
		.replace(WIKILINK, (_match, inner: string) => ` ${ wikilinkText(inner) } `)
		.replace(MARKDOWN_LINK, (_match, label: string) => ` ${ label } `)
		.replace(REFERENCE_LINK, (_match, label: string) => ` ${ label } `)
		.replace(AUTOLINK, ' ')
		.replace(BARE_URL, ' ')
		.replace(HTML_TAG, ' ');

	return result
		.replace(BLOCKQUOTE, '')
		.replace(CALLOUT, '')
		.replace(LIST_MARKER, '')
		.replace(BLOCK_ID, '')
		.replace(TABLE_PIPE, ' ');
}

/**
 * Gets the text a wikilink displays: its alias if it has one, otherwise its
 * target, with heading and block separators treated as word breaks.
 *
 * @param inner - The text between the wikilink brackets.
 * @returns The displayed text.
 */
function wikilinkText(inner: string): string {
	const pipe = inner.indexOf('|');
	if (pipe >= 0) {
		return inner.slice(pipe + 1);
	}
	return inner.replace(/[#^]/g, ' ');
}