/** @file Pure logic for a `wordcount` code block: parsing its source and counting notes for it. */
import {
	countHeading,
	countNote,
	headingRanges,
	regionRanges
} from '../counting/note-count';
import { splitFences } from '../counting/segments';
import { countSelection } from '../selection/selection-model';
import {
	BLOCK_DISPLAY_OPTIONS,
	FRONTMATTER,
	type BlockCount,
	type BlockDisplayOption,
	type BlockOptions,
	type BlockSettings,
	type NoteCount,
	type NoteSelection,
	type NoteText,
	type SessionBinding,
	type WordCensusSettings
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** Matches a `display:` line with nothing after the colon. */
const DISPLAY_LINE = /^\s*display\s*:\s*$/i;

/** Matches an item of a `display` list and captures its raw value. */
const LIST_ITEM = /^\s*-(.*)$/;

/** Matches a `name: value` line and captures both parts. */
const PROPERTY_LINE = /^\s*([a-z][a-z-]*)\s*:(.*)$/i;

/** Reads each setting a block can set, from its lower-cased value. Gives `null` for an invalid value. */
const SETTING_READERS: ReadonlyMap<string, (value: string) => BlockSettings | null> = new Map([
	['characters-per-page', (value) => readSize('charactersPerPage', value)],
	['include-code-blocks', (value) => readToggle('includeCodeBlocks', value)],
	['include-comments', (value) => readToggle('includeComments', value)],
	['include-embeds', (value) => readToggle('includeEmbeds', value)],
	['include-footnotes', (value) => readToggle('includeFootnotes', value)],
	['include-formatting', (value) => readToggle('includeFormattingInCharacterCount', value)],
	['include-inline-code', (value) => readToggle('includeInlineCode', value)],
	['include-spaces', (value) => readToggle('includeSpacesInCharacterCount', value)],
	['page-unit', (value) => value === 'words' || value === 'characters' ? { pageUnit: value } : null],
	['reveal-whitespace', (value) => readToggle('revealWhitespace', value)],
	['show-characters', (value) => readToggle('showCharacters', value)],
	['show-pages', (value) => readToggle('showPages', value)],
	['show-status-bar', (value) => readToggle('showStatusBar', value)],
	['whitespace-reveal-scope', (value) => value === 'region' || value === 'note' ? { whitespaceRevealScope: value } : null],
	['words-per-page', (value) => readSize('wordsPerPage', value)]
]);

/** Matches a value wrapped in a matching pair of single or double quotes. */
const SURROUNDING_QUOTES = /^(["'])(.*)\1$/;

/******************************************************************************
 * Interfaces and Types
******************************************************************************/

/** The settings a block turns on or off. */
type ToggleSetting = { [Key in keyof BlockSettings]-?: BlockSettings[Key] extends boolean | undefined ? Key : never }[keyof BlockSettings];

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Finds the body of every `wordcount` block in a note, in order. Blocks inside
 * other fences or frontmatter are not blocks.
 *
 * @param text - The note text.
 * @returns The block bodies.
 */
function blockSources(text: string): string[] {
	const body = text.replace(/\r\n?/g, '\n').replace(FRONTMATTER, '');
	return splitFences(body)
		.filter((segment) => segment.kind === 'wordcount')
		.map((segment) => segment.text);
}

/**
 * Counts the note for a block, with the values in effect for the note and the
 * block's own settings over them. A block with a `heading` counts under that
 * heading; any other block counts the note's own region, like the panel.
 *
 * @param note - The note text, heading override and block settings.
 * @param options - The block's parsed options.
 * @param saved - The saved settings.
 * @param selection - The active editor's selection, counted when it is in this note.
 * @returns The count for the block, with its selection count and the settings it was made with.
 */
export function countBlock(
	note: NoteText,
	options: BlockOptions,
	saved: WordCensusSettings,
	selection: NoteSelection | null = null
): BlockCount {
	const settings = {
		...saved,
		...note.blockSettings,
		...options.settings
	};
	const count = options.heading === null
		? countNote(
			note.text,
			settings,
			note.headingOverride
		)
		: countHeading(
			note.text,
			settings,
			options.heading
		);
	return {
		count,
		selection: selection?.path === note.path
			? countSelection(
				selection,
				note.text,
				options.heading === null
					? regionRanges(
						note.text,
						settings,
						note.headingOverride
					)
					: headingRanges(note.text, options.heading),
				settings
			)
			: null,
		settings
	};
}

/**
 * Counts the session's bound note for a block: the note's own region, with the
 * values in effect for that note and the block's own settings over them. The
 * block's heading does not apply.
 *
 * @param bound - The bound note, or `null` when there is none or it cannot be read.
 * @param options - The block's parsed options.
 * @param saved - The saved settings.
 * @returns The bound note's count, `null` without a note, with the settings.
 */
export function countSessionNote(
	bound: NoteText | null,
	options: BlockOptions,
	saved: WordCensusSettings
): { count: NoteCount | null; settings: WordCensusSettings } {
	const settings = {
		...saved,
		...bound?.blockSettings,
		...options.settings
	};
	const count = bound === null
		? null
		: countNote(
			bound.text,
			settings,
			bound.headingOverride
		);
	return { count, settings };
}

/**
 * Finds the heading a note's `wordcount` blocks ask to track. The first block
 * with a heading wins.
 *
 * @param text - The note text.
 * @returns The heading, or `null` when no block names one.
 */
export function findBlockHeading(text: string): string | null {
	for (const source of blockSources(text)) {
		const { heading } = parseBlockSource(source);
		if (heading !== null) {
			return heading;
		}
	}
	return null;
}

/**
 * Finds the settings a note's `wordcount` blocks set. For each setting, the
 * first block that sets it wins.
 *
 * @param text - The note text.
 * @returns The settings set, empty when no block sets any.
 */
export function findBlockSettings(text: string): BlockSettings {
	return blockSources(text).reduce<BlockSettings>((found, source) => ({ ...parseBlockSource(source).settings, ...found }), {});
}

/**
 * Parses a block body: a `heading:` line, a `display:` list, and setting lines.
 * Names, and every value but the heading, are matched ignoring case. Values are
 * trimmed and may be wrapped in quotes. A `display` list is the `-` lines that
 * follow `display:`, blank lines skipped. Where a heading or setting is given
 * twice, the first valid line wins. Anything else is ignored.
 *
 * @param source - The raw block body.
 * @returns The parsed options.
 */
export function parseBlockSource(source: string): BlockOptions {
	const display = new Set<BlockDisplayOption>();
	let heading: string | null = null;
	let listing = false;
	let settings: BlockSettings = {};

	for (const line of source.split(/\r\n|\r|\n/)) {
		if (listing) {
			if (line.trim() === '') {
				continue;
			}
			const item = LIST_ITEM.exec(line);
			if (item !== null) {
				const value = unquote(item[1] ?? '').toLowerCase();
				const option = BLOCK_DISPLAY_OPTIONS.find((candidate) => candidate === value);
				if (option !== undefined) {
					display.add(option);
				}
				continue;
			}
			listing = false;
		}
		if (DISPLAY_LINE.test(line)) {
			listing = true;
			continue;
		}
		const property = PROPERTY_LINE.exec(line);
		if (property === null) {
			continue;
		}
		const name = (property[1] ?? '').toLowerCase();
		const value = unquote(property[2] ?? '');
		if (name === 'heading') {
			heading ??= value === '' ? null : value;
			continue;
		}
		settings = { ...SETTING_READERS.get(name)?.(value.toLowerCase()), ...settings };
	}
	return {
		display: [...display],
		heading,
		settings
	};
}

/**
 * Reads a page size.
 *
 * @param key - The setting the value is for.
 * @param value - The value as written.
 * @returns The setting, or `null` unless the value is a whole number of at least 1.
 */
function readSize(key: 'charactersPerPage' | 'wordsPerPage', value: string): BlockSettings | null {
	const size = /^\d+$/.test(value) ? Number(value) : 0;
	return Number.isFinite(size) && size >= 1 ? { [key]: size } : null;
}

/**
 * Reads a `true` or `false` value.
 *
 * @param key - The setting the value is for.
 * @param value - The lower-cased value.
 * @returns The setting, or `null` for any other value.
 */
function readToggle(key: ToggleSetting, value: string): BlockSettings | null {
	return value === 'true' || value === 'false' ? { [key]: value === 'true' } : null;
}

/**
 * Trims a value and removes quotes wrapped around it.
 *
 * @param raw - The value as written.
 * @returns The bare value.
 */
function unquote(raw: string): string {
	return raw.trim().replace(SURROUNDING_QUOTES, '$2').trim();
}

/**
 * Says whether a `display` list asks for a session figure.
 *
 * @param display - The list.
 * @returns `true` when the block needs the timer.
 */
export function usesSession(display: readonly BlockDisplayOption[]): boolean {
	return display.some((option) => option.startsWith('session-'));
}

/**
 * Gets the notes a block follows: the note it sits in, and the session's note
 * when the block shows the session.
 *
 * @param sourcePath - The path of the note the block sits in.
 * @param showsSession - Whether the block lists a session figure.
 * @param binding - The session's note binding, or `null` for none.
 * @returns The paths whose changes redraw the block.
 */
export function watchedPaths(
	sourcePath: string,
	showsSession: boolean,
	binding: SessionBinding | null
): string[] {
	return showsSession && binding !== null ? [sourcePath, binding.path] : [sourcePath];
}