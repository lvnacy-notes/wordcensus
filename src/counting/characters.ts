/**
 * @file Counts the characters of a region in its plain form, with Markdown
 * syntax and HTML tags removed, and in its formatted form, with them kept.
 * Imports nothing from Obsidian.
 */
import {
	AUTOLINK,
	BLOCKQUOTE,
	BLOCK_ID,
	CALLOUT,
	EMBED_WIKILINK,
	FOOTNOTE_REFERENCE,
	HTML_COMMENT,
	HTML_TAG,
	INLINE_FOOTNOTE,
	LINK_REFERENCE_DEFINITION,
	OBSIDIAN_COMMENT,
	REFERENCE_LINK,
	WIKILINK
} from './markdown-patterns';
import {
	processFootnoteDefinitions,
	splitFences,
	stripFrontmatter
} from './segments';
import type {
	CharacterCounts,
	CountOptions,
	TextForm,
	TokenStore
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** A bare `http`, `ftp`, or `www` URL, without the punctuation that follows it. */
const BARE_URL = /\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>]*[^\s<>.,;:!?'")\]*_~=]/gi;

/** A blank line, which no emphasis crosses. Group 1 keeps it when splitting. */
const BLANK_LINE = /(\n[ \t]*\n)/;

/** The emphasis, strikethrough and highlight markers that come in twos, longest first. */
const DOUBLE_MARKERS = [
	'**',
	'__',
	'~~',
	'=='
];

/** An image embed (`![alt](url)`). Group 1 is the alt text. */
const EMBED_IMAGE = /!\[([^\]\n]*)\]\((?:<[^>\n]*>|(?:[^()\n]|\([^()\n]*\))*)\)/g;

/** A letter, number or underscore at the end of a text. */
const ENDS_IN_WORD = /[\p{L}\p{N}_]$/u;

/** A backslash escape of a Markdown punctuation character. Group 1 is the character. */
const ESCAPE = /\\([\\`*_{}[\]()<>#+\-.!|~=^$%])/g;

/** The first UTF-16 code unit that opens a surrogate pair. */
const FIRST_HIGH_SURROGATE = 0xd800;

/** The first UTF-16 code unit that closes a surrogate pair. */
const FIRST_LOW_SURROGATE = 0xdc00;

/** An ATX heading line. Group 1 is the heading text. */
const HEADING = /^[ \t]{0,3}#{1,6}(?:[ \t]+(.*?))??(?:[ \t]+#+)?[ \t]*$/gm;

/** A horizontal rule, or the underline of a setext heading. */
const HORIZONTAL_RULE = /^[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,}|=+[ \t]*)$/gm;

/** An HTML attribute that holds a URL. Group 1 is the name and `=`; group 2 is the quote. */
const HTML_URL_ATTRIBUTE = /(\b(?:href|src|srcset|action|poster)\s*=\s*)(["'])[^"'\n]*\2/gi;

/** An inline code span. Group 1 is the backtick run; group 2 is the code. */
const INLINE_CODE = /(`+)((?:[^`\n]|(?!\1(?!`))`)+?)\1(?!`)/g;

/**
 * An inline code span or a comment, whichever opens first, so that neither is
 * seen inside the other. Groups 1 and 2 are those of a code span.
 */
const INLINE_CODE_OR_COMMENT = new RegExp([
	INLINE_CODE.source,
	HTML_COMMENT.source,
	OBSIDIAN_COMMENT.source
].join('|'), 'g');

/** The last UTF-16 code unit that closes a surrogate pair. */
const LAST_LOW_SURROGATE = 0xdfff;

/** A leading bullet or number, with an optional task checkbox. */
const LIST_MARKER = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]+\[[^\]\n]\])?(?:[ \t]+|$)/gm;

/** An inline Markdown link (`[label](url)`). Group 1 is the label. */
const MARKDOWN_LINK = /\[([^\]\n]*)\]\((?:<[^>\n]*>|(?:[^()\n]|\([^()\n]*\))*)\)/g;

/** The code unit of a space. */
const SPACE = 32;

/** Emphasis by a single marker, which stays on one line. */
const SINGLE_EMPHASIS: readonly [RegExp, string][] = [[/\*(?![\s*])([^*\n]*[^\s*])\*/g, '$1'],[/(^|[^\p{L}\p{N}_])_(?![\s_])([^_\n]*[^\s_])_(?![\p{L}\p{N}_])/gu, '$1$2']];

/** A letter, number or underscore at the start of a text. */
const STARTS_WITH_WORD = /^[\p{L}\p{N}_]/u;

/** A table delimiter row, such as `| --- | :-: |`. */
const TABLE_DELIMITER = /^[ \t]*(?=[^\n]*\|)\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

/** A placeholder. Group 1 is its index. */
const TOKEN = /﷐(\d+)﷑/g;

/** Marks the start of a placeholder; a code point that is never part of a text. */
const TOKEN_OPEN = '﷐';

/** Marks the end of a placeholder. */
const TOKEN_CLOSE = '﷑';

/** A character that is not whitespace. */
const VISIBLE = /\S/;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Cleans one prose segment into the text a form counts.
 *
 * @param prose - The prose, with LF line endings.
 * @param options - The counting options.
 * @param form - Whether syntax is removed or kept.
 * @returns The text to count.
 */
function cleanProse(
	prose: string,
	options: CountOptions,
	form: TextForm
): string {
	const { includeEmbeds, includeFootnotes } = options;
	const plain = form === 'plain';
	const tokens = createTokens();
	/** Keeps what the form counts out of reach of the later rules. */
	const keep = (plainText: string, formattedText: string): string => tokens.hold(plain ? plainText : formattedText);

	let text = prose
		.replace(INLINE_CODE_OR_COMMENT, (
			match: string,
			ticks: string | undefined,
			code: string
		) => ticks === undefined ? '' : keep(code, match));
	text = processFootnoteDefinitions(
		text,
		includeFootnotes,
		!plain
	)
		.replace(LINK_REFERENCE_DEFINITION, '')
		.replace(EMBED_WIKILINK, (_match, inner: string) => includeEmbeds
			? keep(displayText(inner), `![[${ withoutTarget(inner) }]]`)
			: '')
		.replace(WIKILINK, (_match, inner: string) => keep(displayText(inner), `[[${ withoutTarget(inner) }]]`))
		.replace(ESCAPE, (escape: string, character: string) => keep(character, escape));

	text = text
		.replace(INLINE_FOOTNOTE, (footnote: string, inner: string) => {
			if (!includeFootnotes) {
				return '';
			}
			return plain ? inner : footnote;
		})
		.replace(FOOTNOTE_REFERENCE, (reference: string) => includeFootnotes ? keep('', reference) : '')
		.replace(EMBED_IMAGE, (_match, alt: string) => {
			if (!includeEmbeds) {
				return '';
			}
			return plain ? alt : tokens.hold(`![${ alt }]()`);
		})
		.replace(MARKDOWN_LINK, (_match, label: string) => plain ? label : `[${ label }]()`)
		.replace(REFERENCE_LINK, (_match, label: string) => plain ? label : `[${ label }][]`)
		.replace(AUTOLINK, () => keep('', '<>'))
		.replace(HTML_TAG, (tag: string) => keep('', tag.replace(HTML_URL_ATTRIBUTE, '$1$2$2')))
		.replace(BARE_URL, '');

	return tokens.restore(plain ? stripSyntax(text) : text);
}

/**
 * Counts the characters of a region in both forms.
 *
 * @param text - The region text.
 * @param options - The counting options.
 * @returns The four character figures.
 */
export function countCharacters(text: string, options: CountOptions): CharacterCounts {
	const normalized = stripFrontmatter(text.replace(/\r\n?/g, '\n').replace(/[﷐﷑]/g, ''));
	const plain: string[] = [];
	const formatted: string[] = [];
	for (const segment of splitFences(normalized)) {
		if (segment.kind === 'prose') {
			plain.push(cleanProse(
				segment.text,
				options,
				'plain'
			));
			formatted.push(cleanProse(
				segment.text,
				options,
				'formatted'
			));
		} else if (segment.kind === 'code' && options.includeCodeBlocks) {
			plain.push(segment.text);
			const [open, close] = segment.fences;
			formatted.push([
				open,
				segment.text,
				close ?? ''
			].join('\n'));
		}
		// `wordcount` blocks are never counted.
	}
	const [characters, charactersNoSpaces] = measure(plain.join('\n'));
	const [charactersFormatted, charactersFormattedNoSpaces] = measure(formatted.join('\n'));
	return {
		characters,
		charactersFormatted,
		charactersFormattedNoSpaces,
		charactersNoSpaces
	};
}

/**
 * Creates a store of text set aside behind placeholders.
 *
 * @returns The store.
 */
function createTokens(): TokenStore {
	const held: string[] = [];
	const restore = (text: string): string => text.replace(TOKEN, (_match, index: string) => restore(held[Number(index)] ?? ''));
	const hold = (value: string): string => `${ TOKEN_OPEN }${ held.push(value) - 1 }${ TOKEN_CLOSE }`;
	return { hold, restore };
}

/**
 * Gets the text a wikilink displays: its alias if it has one, otherwise its
 * target as written.
 *
 * @param inner - The text between the wikilink brackets.
 * @returns The displayed text.
 */
function displayText(inner: string): string {
	const pipe = inner.indexOf('|');
	return pipe >= 0 ? inner.slice(pipe + 1) : inner;
}

/**
 * Tells whether a UTF-16 code unit is the first half of a surrogate pair.
 *
 * @param code - The code unit.
 * @returns `true` for a high surrogate.
 */
function isHighSurrogate(code: number): boolean {
	return code >= FIRST_HIGH_SURROGATE && code < FIRST_LOW_SURROGATE;
}

/**
 * Counts the characters of a text as code points, with each run of whitespace
 * as one space and none at either end.
 *
 * @param text - The cleaned text.
 * @returns The count with those spaces, and the count without any whitespace.
 */
function measure(text: string): [number, number] {
	const collapsed = text.replace(/\s+/g, ' ').trim();
	let spaces = 0;
	let trailingSurrogates = 0;
	for (let i = 0; i < collapsed.length; i++) {
		const code = collapsed.charCodeAt(i);
		if (code === SPACE) {
			spaces++;
		} else if (code >= FIRST_LOW_SURROGATE && code <= LAST_LOW_SURROGATE && isHighSurrogate(collapsed.charCodeAt(i - 1))) {
			trailingSurrogates++;
		}
	}
	const characters = collapsed.length - trailingSurrogates;
	return [characters, characters - spaces];
}

/**
 * Removes the Markdown syntax that is left once links and tags are dealt with.
 * Nothing is added in its place.
 *
 * @param prose - The prose.
 * @returns The prose without syntax.
 */
function stripSyntax(prose: string): string {
	let text = stripTables(prose.replace(BLOCKQUOTE, ''))
		.replace(CALLOUT, '')
		.replace(HORIZONTAL_RULE, '')
		.replace(HEADING, (_match, title: string | undefined) => title ?? '')
		.replace(LIST_MARKER, '')
		.replace(BLOCK_ID, '');
	let previous = '';
	while (text !== previous) {
		previous = text;
		for (const marker of DOUBLE_MARKERS) {
			text = text
				.split(BLANK_LINE)
				.map((paragraph) => unwrapPairs(paragraph, marker))
				.join('');
		}
		for (const [pattern, replacement] of SINGLE_EMPHASIS) {
			text = text.replace(pattern, replacement);
		}
	}
	return text;
}

/**
 * Removes the pipes and delimiter row of every table.
 *
 * @param text - The prose.
 * @returns The text with tables reduced to their cells.
 */
function stripTables(text: string): string {
	const lines = text.split('\n');
	const result = [...lines];
	for (let i = 1; i < lines.length; i++) {
		if (!TABLE_DELIMITER.test(lines[i]) || !lines[i - 1].includes('|')) {
			continue;
		}
		result[i - 1] = lines[i - 1].replace(/\|/g, '');
		result[i] = '';
		for (let row = i + 1; row < lines.length && lines[row].includes('|'); row++) {
			result[row] = lines[row].replace(/\|/g, '');
		}
	}
	return result.join('\n');
}

/**
 * Removes a double marker from around the text it encloses: from an opening
 * marker with text straight after it to the first closing marker with text
 * straight before it. Underscores must also stand outside words. The paragraph
 * is read once, however many markers have no partner.
 *
 * @param paragraph - Prose with no blank line in it.
 * @param marker - The marker.
 * @returns The paragraph without the paired markers.
 */
function unwrapPairs(paragraph: string, marker: string): string {
	const { length } = marker;
	const outsideWords = marker === '__';
	const opens = (at: number): boolean => VISIBLE.test(paragraph.charAt(at + length))
		&& !(outsideWords && ENDS_IN_WORD.test(paragraph.slice(Math.max(0, at - 2), at)));
	const closes = (at: number): boolean => VISIBLE.test(paragraph.charAt(at - 1))
		&& !(outsideWords && STARTS_WITH_WORD.test(paragraph.slice(at + length, at + length + 2)));
	const parts: string[] = [];
	let kept = 0;
	let open = paragraph.indexOf(marker);
	while (open >= 0) {
		if (!opens(open)) {
			open = paragraph.indexOf(marker, open + 1);
			continue;
		}
		let close = paragraph.indexOf(marker, open + length + 1);
		while (close >= 0 && !closes(close)) {
			close = paragraph.indexOf(marker, close + 1);
		}
		// A later opening marker would find no closing one either.
		if (close < 0) {
			break;
		}
		parts.push(paragraph.slice(kept, open), paragraph.slice(open + length, close));
		kept = close + length;
		open = paragraph.indexOf(marker, kept);
	}
	parts.push(paragraph.slice(kept));
	return parts.join('');
}

/**
 * Gets a wikilink's inner text as the formatted form counts it: a link with an
 * alias keeps the separator and the alias, and drops the target.
 *
 * @param inner - The text between the wikilink brackets.
 * @returns The inner text without a replaced target.
 */
function withoutTarget(inner: string): string {
	const pipe = inner.indexOf('|');
	if (pipe < 0) {
		return inner;
	}
	const separator = inner.charAt(pipe - 1) === '\\' ? '\\|' : '|';
	return `${ separator }${ inner.slice(pipe + 1) }`;
}