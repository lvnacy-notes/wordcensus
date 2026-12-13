/** @file Pure extraction of the region of a note that is counted, set by sentinel comments or a heading. */

import {
	FENCE_OPEN,
	FRONTMATTER,
	HTML_COMMENT,
	OBSIDIAN_COMMENT
} from './markdown-patterns';
import type {
	HeadingRegion,
	RegionConfig,
	RegionMarkers,
	RegionResult,
	SourceRange
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/**
 * An ATX heading line with up to three spaces of indent. Group 1 is the
 * hashes; group 2 is the heading text.
 */
const ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;

/** An inline code span: a run of backticks closed by an equal run. */
const INLINE_CODE = /(`+)[^`\n]+\1/g;

/** A word count sentinel comment. Group 1 is `start` or `end`. */
const SENTINEL = /<!--\s*word\s+count\s+(start|end)\s*-->/gi;

/******************************************************************************
 * Interfaces and Types
******************************************************************************/

/** An ATX heading line located in a note. */
interface HeadingLine {
	/** Heading level, 1 to 6. */
	level: number;
	/** Heading text as written, closing sequence removed. */
	text: string;
	/** Offset of the first character of the heading line. */
	lineStart: number;
	/** Offset of the newline ending the heading line (or the text length). */
	lineEnd: number;
}

/** Where one sentinel region lies in a note. */
interface SentinelSpan {
	/** Offset of the closing marker, or `null` when the region is not closed. */
	end: number | null;
	/** Offset just past the opening marker. */
	start: number;
}

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Replaces every character except newlines with a space, keeping offsets.
 *
 * @param text - The text to blank.
 * @returns Text of the same length with only newlines and spaces.
 */
function blank(text: string): string {
	return text.replace(/[^\n]/g, ' ');
}

/**
 * Strips an ATX closing sequence (`## Title ##` becomes `Title`).
 *
 * @param raw - The heading text as written.
 * @returns The trimmed heading text without a closing sequence.
 */
function cleanHeadingText(raw: string): string {
	const trimmed = raw.trim();
	if (/^#+$/.test(trimmed)) {
		return '';
	}
	return trimmed.replace(/[ \t]+#+$/, '');
}

/**
 * Counts the sentinel markers that bound a region, leaving out a stray end
 * marker and a start inside an open region.
 *
 * @param text - The note text.
 * @returns The start markers that open a region and the end markers that close one.
 */
export function countSentinelMarkers(text: string): RegionMarkers {
	const spans = findSentinelSpans(normalizeNewlines(text));
	return { ends: spans.filter((span) => span.end !== null).length, starts: spans.length };
}

/**
 * Extracts the section under the first heading that matches, ignoring case and
 * extra whitespace, up to the next heading of the same or a higher level.
 *
 * @param text - The note text.
 * @param heading - The heading to find.
 * @returns The heading as written, its section without the heading line, and
 * the section's range in the text with LF line endings, or `null` when there
 * is no such heading.
 */
export function extractHeadingRegion(text: string, heading: string): HeadingRegion | null {
	const wanted = normalizeHeading(heading);
	if (wanted === '') {
		return null;
	}

	const source = normalizeNewlines(text);
	const headings = findHeadings(source);
	const index = headings.findIndex((candidate) => normalizeHeading(candidate.text) === wanted);
	if (index < 0) {
		return null;
	}

	const selected = headings[index];
	const boundary = headings
		.slice(index + 1)
		.find((candidate) => candidate.level <= selected.level);
	const range = toRange(
		source,
		selected.lineEnd,
		boundary ? boundary.lineStart : source.length
	);

	return {
		heading: selected.text,
		ranges: [range],
		text: toRegionText(source, range)
	};
}

/**
 * Picks the region to count: the sentinel regions, else the section under the
 * configured heading, else the whole note.
 *
 * @param text - The note text.
 * @param config - The region configuration, including the configured heading.
 * @returns The region's mode, text and ranges in the text with LF line
 * endings, with mode-specific details; a configured heading that is not found
 * gives no text, no ranges and `found: false`.
 */
export function extractRegion(text: string, config: RegionConfig = {}): RegionResult {
	const source = normalizeNewlines(text);

	const sentinelRanges = findSentinelRanges(source);
	if (sentinelRanges.length > 0) {
		return {
			mode: 'sentinel',
			text: sentinelRanges.map((range) => toRegionText(source, range)).join(''),
			ranges: sentinelRanges,
			pairs: sentinelRanges.length
		};
	}

	const configured = config.heading?.trim() ?? '';
	if (configured !== '') {
		const region = extractHeadingRegion(source, configured);
		return region
			? {
				mode: 'heading',
				text: region.text,
				ranges: region.ranges,
				heading: region.heading,
				found: true
			}
			: {
				mode: 'heading',
				text: '',
				ranges: [],
				heading: configured,
				found: false
			};
	}

	return {
		mode: 'note',
		text: source,
		ranges: [{ from: 0, to: source.length }]
	};
}

/**
 * Extracts the text of every sentinel region in the note, in order, where a
 * start with no end runs to the end of the text and markers match ignoring
 * case and extra whitespace.
 *
 * @param text - The note text.
 * @returns The region texts, empty when the note has no sentinels.
 */
export function extractSentinelRegions(text: string): string[] {
	const source = normalizeNewlines(text);
	return findSentinelRanges(source).map((range) => toRegionText(source, range));
}

/**
 * Finds all ATX headings (not setext headings) outside frontmatter, code, and
 * comments, in order.
 *
 * @param text - The note text, with LF line endings.
 * @returns The headings with their levels, text, and line offsets.
 */
function findHeadings(text: string): HeadingLine[] {
	const masked = maskCode(text)
		.replace(HTML_COMMENT, (comment) => blank(comment))
		.replace(OBSIDIAN_COMMENT, (comment) => blank(comment));

	const headings: HeadingLine[] = [];
	let offset = 0;
	for (const maskedLine of masked.split('\n')) {
		const lineStart = offset;
		const lineEnd = offset + maskedLine.length;
		offset = lineEnd + 1;

		if (!ATX_HEADING.test(maskedLine)) {
			continue;
		}
		// Heading text comes from the original line, so inline code and
		// comments are kept.
		const original = ATX_HEADING.exec(text.slice(lineStart, lineEnd));
		if (!original) {
			continue;
		}
		headings.push({
			level: original[1].length,
			text: cleanHeadingText(original[2] ?? ''),
			lineStart,
			lineEnd
		});
	}
	return headings;
}

/**
 * Finds the range of text inside each sentinel region.
 *
 * @param source - The note text, with LF line endings.
 * @returns The ranges in order, the last running to the end of the text when its region is not closed.
 */
function findSentinelRanges(source: string): SourceRange[] {
	return findSentinelSpans(source).map((span) => toRange(
		source,
		span.start,
		span.end ?? source.length
	));
}

/**
 * Finds where each sentinel region starts and ends.
 *
 * @param source - The note text, with LF line endings.
 * @returns The regions in order, with a `null` end for one that is not closed.
 */
function findSentinelSpans(source: string): SentinelSpan[] {
	const spans: SentinelSpan[] = [];
	let openAt = -1;

	for (const match of maskCode(source).matchAll(SENTINEL)) {
		const index = match.index ?? 0;
		if (match[1].toLowerCase() === 'start') {
			if (openAt < 0) {
				openAt = index + match[0].length;
			}
		} else if (openAt >= 0) {
			spans.push({ end: index, start: openAt });
			openAt = -1;
		}
	}
	if (openAt >= 0) {
		spans.push({ end: null, start: openAt });
	}
	return spans;
}

/**
 * Blanks out frontmatter, fenced code, and inline code without changing the
 * length of the text, so offsets found in the result index the original.
 *
 * @param text - The note text, with LF line endings.
 * @returns The masked text.
 */
function maskCode(text: string): string {
	const frontmatter = FRONTMATTER.exec(text);
	const head = frontmatter ? blank(frontmatter[0]) : '';
	const rest = frontmatter ? text.slice(frontmatter[0].length) : text;

	const masked: string[] = [];
	let fenceChar = '';
	let fenceLength = 0;

	for (const line of rest.split('\n')) {
		if (fenceLength > 0) {
			const trimmed = line.trim();
			if (trimmed.length >= fenceLength && trimmed === fenceChar.repeat(trimmed.length)) {
				fenceLength = 0;
			}
			masked.push(blank(line));
			continue;
		}

		const open = FENCE_OPEN.exec(line);
		const fence = open?.[1];
		const info = open?.[2] ?? '';
		if (fence !== undefined && !(fence.startsWith('`') && info.includes('`'))) {
			fenceChar = fence.charAt(0);
			fenceLength = fence.length;
			masked.push(blank(line));
			continue;
		}

		masked.push(line.replace(INLINE_CODE, (span) => blank(span)));
	}
	return head + masked.join('\n');
}

/**
 * Normalizes a heading for comparison: trimmed, whitespace collapsed,
 * case-folded.
 *
 * @param heading - The heading text.
 * @returns The normalized heading.
 */
function normalizeHeading(heading: string): string {
	return heading.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Converts CRLF and CR line endings to LF.
 *
 * @param text - The text to normalize.
 * @returns The text with LF line endings.
 */
function normalizeNewlines(text: string): string {
	return text.replace(/\r\n?/g, '\n');
}

/**
 * Builds the range of a region, leaving out a newline that ends the line the
 * region follows.
 *
 * @param source - The note text, with LF line endings.
 * @param start - Offset just past the marker or heading line.
 * @param end - Offset where the region ends.
 * @returns The region's range.
 */
function toRange(
	source: string,
	start: number,
	end: number
): SourceRange {
	return { from: source[start] === '\n' ? start + 1 : start, to: end };
}

/**
 * Reads the text of a region, which always begins with a newline.
 *
 * @param source - The note text, with LF line endings.
 * @param range - The region's range.
 * @returns A newline followed by the text in the range.
 */
function toRegionText(source: string, range: SourceRange): string {
	return `\n${ source.slice(range.from, range.to) }`;
}
