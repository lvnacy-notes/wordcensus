/**
 * @file Counts a note's region every way the include settings allow, for the
 * baselines a session keeps. Imports nothing from Obsidian.
 */
import { countNote, countsOf } from './note-count';
import { scanNote } from './scan';
import {
	INCLUDE_CHOICES,
	type CountOptions,
	type NoteSpan,
	type NoteText,
	type SessionBaselines,
	type WordCensusSettings
} from '../types';

/**
 * Names a choice of what to include, to key a session's baselines.
 *
 * @param options - The counting options.
 * @returns Five digits, for code blocks, footnotes, embeds, inline code and comments, each `1` when included, for example `01000`.
 */
export function choiceKey(options: CountOptions): string {
	return [
		options.includeCodeBlocks,
		options.includeFootnotes,
		options.includeEmbeds,
		options.includeInlineCode,
		options.includeComments
	].map((included) => included ? '1' : '0').join('');
}

/**
 * Counts a note's region for each choice of what to include. Only the include
 * settings vary: the region is the same for every choice, so it is missing for
 * all of them or none. Choices that differ only in something the note has none
 * of share one count.
 *
 * @param note - The note's text and heading override.
 * @param settings - The current settings, supplying the heading.
 * @returns The figures for each choice, keyed by `choiceKey`;
 * each is null when the region is missing.
 */
export function countChoices(note: NoteText, settings: WordCensusSettings): SessionBaselines {
	const baselines: SessionBaselines = {};
	const present = presentKinds(note.text);
	for (const choice of INCLUDE_CHOICES) {
		const counted = choiceKey({
			includeCodeBlocks: choice.includeCodeBlocks && present.includeCodeBlocks,
			includeComments: choice.includeComments && present.includeComments,
			includeEmbeds: choice.includeEmbeds && present.includeEmbeds,
			includeFootnotes: choice.includeFootnotes && present.includeFootnotes,
			includeInlineCode: choice.includeInlineCode && present.includeInlineCode
		});
		// The choice a key stands for comes before every choice that shares it.
		const shared = baselines[counted];
		baselines[choiceKey(choice)] = shared === undefined
			? countsOf(countNote(
				note.text,
				{ ...settings, ...choice },
				note.headingOverride
			))
			: shared;
	}
	return baselines;
}

/**
 * Tells whether any span, inside a comment or not, is of a kind.
 *
 * @param spans - The spans.
 * @param kind - The kind to look for.
 * @returns `true` when one is.
 */
function hasSpan(spans: readonly NoteSpan[], kind: NoteSpan['kind']): boolean {
	return spans.some((span) => span.kind === kind || hasSpan(span.children, kind));
}

/**
 * Tells which include choices can change a note's count. A choice may be
 * reported for a note it does not change, never the other way round.
 *
 * @param text - The note text.
 * @returns For each choice, whether the note has what it includes.
 */
function presentKinds(text: string): CountOptions {
	const source = text.replace(/\r\n?/g, '\n');
	const spans = scanNote(source);
	return {
		includeCodeBlocks: hasSpan(spans, 'fence'),
		includeComments: hasSpan(spans, 'comment'),
		includeEmbeds: source.includes('!['),
		includeFootnotes: source.includes('[^') || source.includes('^['),
		includeInlineCode: hasSpan(spans, 'code')
	};
}