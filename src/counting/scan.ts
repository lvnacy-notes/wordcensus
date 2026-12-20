/**
 * @file Finds the frontmatter, fences, inline code, comments and sentinel
 * markers of a whole note, and writes out a region of it with what is not
 * counted left out. Imports nothing from Obsidian.
 */
import {
	FENCE_OPEN,
	FRONTMATTER,
	INLINE_CODE,
	SENTINEL,
	type NoteSpan,
	type NoteSpanKind,
	type RenderOptions,
	type SourceRange
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The opening and closing markers of the two kinds of comment. */
const COMMENT_MARKERS = [['<!--', '-->'], ['%%', '%%']] as const;

/** The characters a backslash keeps from opening a span. */
const ESCAPABLE = '\\`%<';

/** The code points that mark placeholders, which are never part of a text. */
const PLACEHOLDER_MARKS = /[\uFDD0\uFDD1]/g;

/** A sentinel marker at `lastIndex` only. */
const SENTINEL_HERE = new RegExp(SENTINEL.source, 'iy');

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Builds a span.
 *
 * @param kind - What the span is.
 * @param from - Its first offset.
 * @param to - The offset just past it.
 * @param open - The length of its opening delimiter.
 * @param close - The length of its closing delimiter.
 * @returns The span, with no children.
 */
function buildSpan(
	kind: NoteSpanKind,
	from: number,
	to: number,
	open = 0,
	close = 0
): NoteSpan {
	return {
		children: [],
		contentFrom: from + open,
		contentTo: to - close,
		from,
		kind,
		to
	};
}

/**
 * Reads the comment that opens at a position. An unterminated one runs to the
 * end of the text.
 *
 * @param source - The note text.
 * @param at - Where to look.
 * @returns The comment with the spans inside it, or `null` when none opens there.
 */
function readComment(source: string, at: number): NoteSpan | null {
	const markers = COMMENT_MARKERS.find(([open]) => source.startsWith(open, at));
	if (markers === undefined) {
		return null;
	}
	const [open, close] = markers;
	const found = source.indexOf(close, at + open.length);
	const comment = found < 0
		? buildSpan(
			'comment',
			at,
			source.length,
			open.length
		)
		: buildSpan(
			'comment',
			at,
			found + close.length,
			open.length,
			close.length
		);
	comment.children = scanStretch(
		source,
		comment.contentFrom,
		comment.contentTo,
		true
	);
	return comment;
}

/**
 * Reads the fenced block that opens on the line starting at a position. It
 * closes on a line of the same character at least as long as the opening one.
 *
 * @param source - The note text.
 * @param at - The start of a line.
 * @param end - Where the stretch being read ends.
 * @returns The block, or `null` when the line opens none.
 */
function readFence(
	source: string,
	at: number,
	end: number
): NoteSpan | null {
	let lineEnd = lineEndFrom(
		source,
		at,
		end
	);
	const open = FENCE_OPEN.exec(source.slice(at, lineEnd));
	const fence = open?.[1];
	if (fence === undefined || (fence.startsWith('`') && (open?.[2] ?? '').includes('`'))) {
		return null;
	}
	while (lineEnd < end) {
		const start = lineEnd + 1;
		lineEnd = lineEndFrom(
			source,
			start,
			end
		);
		const line = source.slice(start, lineEnd).trim();
		if (line.length >= fence.length && line === fence.charAt(0).repeat(line.length)) {
			break;
		}
	}
	return buildSpan(
		'fence',
		at,
		lineEnd
	);
}

/**
 * Reads the inline code span or sentinel marker that starts at a position.
 *
 * @param source - The note text.
 * @param at - Where to look.
 * @param end - Where the stretch being read ends.
 * @returns The span, or `null` when neither starts there.
 */
function readInline(
	source: string,
	at: number,
	end: number
): NoteSpan | null {
	INLINE_CODE.lastIndex = at;
	const code = INLINE_CODE.exec(source);
	if (code !== null && at + code[0].length <= end) {
		const ticks = (code[1] ?? '').length;
		return buildSpan(
			'code',
			at,
			at + code[0].length,
			ticks,
			ticks
		);
	}
	SENTINEL_HERE.lastIndex = at;
	const marker = SENTINEL_HERE.exec(source);
	return marker === null || at + marker[0].length > end
		? null
		: buildSpan(
			'marker',
			at,
			at + marker[0].length
		);
}

/**
 * Finds where the line holding a position ends.
 *
 * @param source - The note text.
 * @param at - A position on the line.
 * @param end - Where the stretch being read ends.
 * @returns The offset of the newline, or `end` when the line runs past it.
 */
function lineEndFrom(
	source: string,
	at: number,
	end: number
): number {
	const newline = source.indexOf('\n', at);
	return newline < 0 || newline > end ? end : newline;
}

/**
 * Writes out one stretch of a note for a counter: comments and inline code that
 * are not included, sentinel markers and frontmatter are left out, and included
 * inline code is set aside from the counter's cleaning rules.
 *
 * @param source - The note text, with LF line endings.
 * @param spans - The note's spans, as `scanNote` gives them.
 * @param range - The stretch to write.
 * @param options - What to include and how to write it.
 * @returns The text to count.
 */
export function renderRange(
	source: string,
	spans: readonly NoteSpan[],
	range: SourceRange,
	options: RenderOptions
): string {
	const {
		gap,
		hold,
		includeComments,
		includeInlineCode,
		keepBackticks,
		keepMarkers
	} = options;
	/** Gets the part of a stretch of the note that lies in the range. */
	const slice = (from: number, to: number): string => {
		const start = Math.max(from, range.from);
		const end = Math.min(to, range.to);
		return end > start ? source.slice(start, end).replace(PLACEHOLDER_MARKS, '') : '';
	};
	/** Writes a comment marker, kept or left out. */
	const delimiter = (from: number, to: number): string => {
		const text = slice(from, to);
		if (text === '') {
			return '';
		}
		return keepMarkers ? hold(text) : gap;
	};
	/** Writes one span. */
	const write = (span: NoteSpan): string => {
		switch (span.kind) {
			case 'code':
				return includeInlineCode
					? hold(keepBackticks ? slice(span.from, span.to) : slice(span.contentFrom, span.contentTo))
					: gap;
			case 'comment':
				return includeComments
					? delimiter(span.from, span.contentFrom)
						+ renderRange(
							source,
							span.children,
							{ from: Math.max(range.from, span.contentFrom), to: Math.min(range.to, span.contentTo) },
							options
						)
						+ delimiter(span.contentTo, span.to)
					: gap;
			case 'fence':
				return writeFence(
					source,
					span,
					range,
					slice(span.from, span.to)
				);
			case 'frontmatter':
				return '';
			case 'marker':
				return gap;
		}
	};

	let text = '';
	let cursor = range.from;
	for (const span of spans) {
		if (span.to <= range.from || span.from >= range.to) {
			continue;
		}
		text += slice(cursor, span.from) + write(span);
		cursor = span.to;
	}
	return text + slice(cursor, range.to);
}

/**
 * Finds the spans of a whole note. Of a comment, a fence and an inline code
 * span, whichever opens first holds the others: a comment marker inside code is
 * code, and a fence or a backtick inside a comment is part of the comment.
 *
 * @param source - The note text, with LF line endings.
 * @returns The spans in order, those inside a comment as its children.
 */
export function scanNote(source: string): NoteSpan[] {
	const frontmatter = FRONTMATTER.exec(source)?.[0].length ?? 0;
	const spans = scanStretch(
		source,
		frontmatter,
		source.length,
		false
	);
	return frontmatter === 0
		? spans
		: [buildSpan(
			'frontmatter',
			0,
			frontmatter
		), ...spans];
}

/**
 * Finds the spans of one stretch of a note.
 *
 * @param source - The note text.
 * @param from - Where the stretch starts.
 * @param end - Where it ends.
 * @param inComment - Whether the stretch is the inside of a comment, where no other comment opens.
 * @returns The spans in order.
 */
function scanStretch(
	source: string,
	from: number,
	end: number,
	inComment: boolean
): NoteSpan[] {
	const spans: NoteSpan[] = [];
	let at = from;
	while (at < end) {
		const character = source.charAt(at);
		if (character === '\\' && at + 1 < end && ESCAPABLE.includes(source.charAt(at + 1))) {
			at += 2;
			continue;
		}
		const span = (at === 0 || source.charAt(at - 1) === '\n'
			? readFence(
				source,
				at,
				end
			)
			: null)
			?? (character === '`' || character === '<'
				? readInline(
					source,
					at,
					end
				)
				: null)
			?? (!inComment && (character === '<' || character === '%')
				? readComment(source, at)
				: null);
		if (span === null) {
			at += 1;
			continue;
		}
		spans.push(span);
		at = span.to;
	}
	return spans;
}

/**
 * Writes the part of a fence that lies in a range. A range that starts inside
 * the fence gets its opening line back, and one that ends inside it gets a
 * closing line, so that what is left is still read as code.
 *
 * @param source - The note text, with LF line endings.
 * @param span - The fence.
 * @param range - The stretch being written.
 * @param text - The part of the fence that lies in the range.
 * @returns The text to count.
 */
function writeFence(
	source: string,
	span: NoteSpan,
	range: SourceRange,
	text: string
): string {
	const cutStart = range.from > span.from;
	const cutEnd = range.to < span.to;
	if (!cutStart && !cutEnd) {
		return text;
	}
	const opening = source.slice(span.from, lineEndFrom(
		source,
		span.from,
		span.to
	));
	const closing = FENCE_OPEN.exec(opening)?.[1] ?? '';
	return `${ cutStart ? `${ opening }\n` : '' }${ text }${ cutEnd ? `\n${ closing }` : '' }`;
}