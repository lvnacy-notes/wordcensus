/**
 * @file Splits a region into the parts the word and character counters share,
 * fenced code and footnote definitions, and sets text aside from their cleaning
 * rules. Imports nothing from Obsidian.
 */
import {
	FENCE_OPEN,
	type TextSegment,
	type TokenStore
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** A line indented by four spaces or a tab, continuing a footnote definition. */
const FOOTNOTE_CONTINUATION = /^(?: {4}|\t)\S/;

/** The first line of a footnote definition. Group 1 is its marker; group 2 is its text. */
const FOOTNOTE_DEFINITION = /^([ \t]{0,3}\[\^[^\]\s]+\]:[ \t]*)(.*)$/;

/** A placeholder. Group 1 is its index. */
const TOKEN = /\uFDD0(\d+)\uFDD1/g;

/** Marks the end of a placeholder. */
const TOKEN_CLOSE = '\uFDD1';

/** Marks the start of a placeholder; a code point that is never part of a text. */
const TOKEN_OPEN = '\uFDD0';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Creates a store of text set aside behind placeholders.
 *
 * @returns The store.
 */
export function createTokens(): TokenStore {
	const held: string[] = [];
	const restore = (text: string): string => text.replace(TOKEN, (_match, index: string) => restore(held[Number(index)] ?? ''));
	const hold = (value: string): string => `${ TOKEN_OPEN }${ held.push(value) - 1 }${ TOKEN_CLOSE }`;
	return { hold, restore };
}

/**
 * Tells whether a line continues a footnote definition: it is indented, or it
 * is blank and the next non-blank line is indented.
 *
 * @param lines - The lines of the text.
 * @param index - The index of the line to test.
 * @returns `true` if the line continues the footnote.
 */
function isFootnoteContinuation(lines: string[], index: number): boolean {
	if (FOOTNOTE_CONTINUATION.test(lines[index])) {
		return true;
	}
	if (lines[index].trim() !== '') {
		return false;
	}
	let next = index + 1;
	while (next < lines.length && lines[next].trim() === '') {
		next++;
	}
	return next < lines.length && FOOTNOTE_CONTINUATION.test(lines[next]);
}

/**
 * Removes footnote definitions and their indented continuation lines, or keeps
 * their text.
 *
 * @param text - The prose text.
 * @param includeFootnotes - Whether to keep footnote text.
 * @param keepMarker - Whether kept footnotes keep their `[^id]:` marker.
 * @returns The text with footnote definitions processed.
 */
export function processFootnoteDefinitions(
	text: string,
	includeFootnotes: boolean,
	keepMarker = false
): string {
	const lines = text.split('\n');
	const kept: string[] = [];
	let i = 0;
	while (i < lines.length) {
		const match = FOOTNOTE_DEFINITION.exec(lines[i]);
		if (!match) {
			kept.push(lines[i]);
			i++;
			continue;
		}
		const block = [keepMarker ? lines[i] : match[2]];
		i++;
		while (i < lines.length && isFootnoteContinuation(lines, i)) {
			block.push(lines[i]);
			i++;
		}
		if (includeFootnotes) {
			kept.push(...block);
		}
	}
	return kept.join('\n');
}

/**
 * Splits text into prose and fenced-code segments. A fence closes on a line of
 * the same character at least as long as the opening one; an unclosed fence
 * runs to the end of the text. A code segment holds its body, with the fence
 * lines kept apart, and fences may be indented at any depth. A fence whose
 * language is `wordcount` yields a `wordcount` segment.
 *
 * @param text - The text, with LF line endings.
 * @returns The segments in order.
 */
export function splitFences(text: string): TextSegment[] {
	const lines = text.split('\n');
	const segments: TextSegment[] = [];
	let prose: string[] = [];
	let i = 0;

	const flushProse = (): void => {
		if (prose.length > 0) {
			segments.push({
				fences: [],
				kind: 'prose',
				text: prose.join('\n')
			});
			prose = [];
		}
	};

	while (i < lines.length) {
		const line = lines[i];
		const open = FENCE_OPEN.exec(line);
		const fence = open?.[1];
		const info = open?.[2] ?? '';
		const isFence = fence !== undefined && !(fence.startsWith('`') && info.includes('`'));

		if (!isFence) {
			prose.push(line);
			i++;
			continue;
		}

		flushProse();
		const fenceChar = fence.charAt(0);
		const language = info.trim().split(/\s+/)[0].toLowerCase();
		const body: string[] = [];
		const fences = [line];
		i++;
		while (i < lines.length) {
			const trimmed = lines[i].trim();
			const closes = trimmed.length >= fence.length && trimmed === fenceChar.repeat(trimmed.length);
			if (closes) {
				fences.push(lines[i]);
				i++;
				break;
			}
			body.push(lines[i]);
			i++;
		}
		segments.push({
			fences,
			kind: language === 'wordcount' ? 'wordcount' : 'code',
			text: body.join('\n')
		});
	}
	flushProse();
	return segments;
}