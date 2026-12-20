/** @file Tests the labelled lines built for a `wordcount` block. */
import {
	describe,
	expect,
	it
} from 'vitest';
import { buildBlockLines } from './block-lines';
import {
	createTimer,
	endSession,
	startTimer
} from '../timer/timer';
import {
	buildBaselines,
	buildCounts,
	buildNoteCount,
	buildSettings
} from '../test/fakes';
import type {
	BlockCount,
	BlockDisplayOption,
	BlockLine,
	BlockLinesInput,
	BlockSession,
	NoteCount,
	SessionBinding,
	TimerState
} from '../types';

const MINUTE = 60_000;
const T0 = 1_000_000;

/** A session bound to the block's note, 100 words at its start: 400 to 700 characters by form. */
const BOUND: SessionBinding = { baselines: buildBaselines(100), path: 'novel.md' };

/**
 * Builds a count of 412 words.
 *
 * @param overrides - Fields to change.
 * @returns The count.
 */
function buildCount(overrides: Partial<NoteCount> = {}): NoteCount {
	return buildNoteCount({
		characters: 2400,
		charactersFormatted: 2600,
		charactersFormattedNoSpaces: 2200,
		charactersNoSpaces: 2000,
		words: 412,
		...overrides
	});
}

/** A missing region. */
const MISSING = buildCount({
	characters: null,
	charactersFormatted: null,
	charactersFormattedNoSpaces: null,
	charactersNoSpaces: null,
	heading: 'Nowhere',
	headingFound: false,
	mode: 'heading',
	words: null
});

/**
 * Builds a block's count of 412 words with default settings.
 *
 * @param overrides - Fields to change.
 * @returns The block's count and settings.
 */
function buildBlock(overrides: Partial<BlockCount> = {}): BlockCount {
	return {
		count: buildCount(),
		selection: null,
		settings: buildSettings(),
		...overrides
	};
}

/**
 * Builds the input for a block that lists nothing and has no session.
 *
 * @param overrides - Fields to change.
 * @returns The input.
 */
function buildInput(overrides: Partial<BlockLinesInput> = {}): BlockLinesInput {
	return {
		block: buildBlock(),
		display: [],
		session: null,
		...overrides
	};
}

/**
 * Builds a session that has run for two minutes on a note now holding 412 words.
 *
 * @param overrides - Fields to change.
 * @returns The session as the block sees it.
 */
function buildSession(overrides: Partial<BlockSession> = {}): BlockSession {
	return {
		count: buildCount(),
		notePath: 'novel.md',
		now: T0 + 2 * MINUTE,
		settings: buildSettings(),
		timer: running(),
		...overrides
	};
}

/**
 * A timer whose session started at `T0`.
 *
 * @param binding - The session's note, or `undefined` for none.
 * @returns The timer.
 */
function running(binding: SessionBinding | undefined = BOUND): TimerState {
	return startTimer(
		{ ...createTimer(), mode: 'session' },
		T0,
		binding
	);
}

/**
 * The same session, paused after two minutes.
 *
 * @returns The timer.
 */
function paused(): TimerState {
	const timer = running();
	return { ...timer, session: {
		...timer.session,
		accumulatedMs: 2 * MINUTE,
		startedAt: null
	} };
}

/**
 * Gets the text of each line.
 *
 * @param lines - The lines.
 * @returns Their text.
 */
function texts(lines: BlockLine[]): string[] {
	return lines.map((line) => line.text);
}

describe('buildBlockLines', () => {
	describe('with nothing listed', () => {
		it('shows words and the region only, whatever the toggles say', () => {
			const input = buildInput({ block: buildBlock({ settings: buildSettings({ showCharacters: true, showPages: true }) }) });

			const lines = buildBlockLines(input);

			expect(lines).toEqual([{
				detail: 'Whole note',
				link: null,
				strong: true,
				text: '412 words'
			}]);
		});

		it('keeps the detail that names a missing heading', () => {
			const lines = buildBlockLines(buildInput({ block: buildBlock({ count: MISSING }) }));

			expect(lines).toEqual([{
				detail: 'No heading “Nowhere” in this note',
				link: null,
				strong: true,
				text: 'Region not found'
			}]);
		});
	});

	describe('weight', () => {
		it('puts only the word count in bold, wherever it is listed', () => {
			const display: BlockDisplayOption[] = [
				'char-count',
				'word-count',
				'page-count',
				'session-time'
			];
			const session = buildSession({ notePath: 'other.md' });

			const lines = buildBlockLines(buildInput({ display, session }));

			expect(lines.filter((line) => line.strong).map((line) => line.text)).toEqual(['412 words']);
		});

		it('keeps the messages that stand in for listed figures regular', () => {
			const lines = buildBlockLines(buildInput({
				block: buildBlock({ count: MISSING }),
				display: ['word-count', 'session-time'],
				session: buildSession({ timer: createTimer() })
			}));

			expect(lines.map((line) => line.strong)).toEqual([false, false]);
		});
	});

	describe('region figures', () => {
		it('shows each figure on its own line, in the order listed, with the region beside the words', () => {
			const lines = buildBlockLines(buildInput({ display: ['page-count', 'word-count'] }));

			expect(lines.map(({ detail, text }) => [text, detail])).toEqual([['2 pages', ''], ['412 words', 'Whole note']]);
		});

		it.each([[{ mode: 'sentinel' as const, pairs: 1 }, 'Between markers (1 region)'],[{ heading: 'Chapter 3', mode: 'heading' as const }, 'Under “Chapter 3”']])('names the region %o', (count, phrase) => {
			const lines = buildBlockLines(buildInput({ block: buildBlock({ count: buildCount(count) }), display: ['word-count'] }));

			expect(lines[0]?.detail).toBe(phrase);
		});

		it('uses the singular for one word and one page', () => {
			const lines = buildBlockLines(buildInput({ block: buildBlock({ count: buildCount({ words: 1 }) }), display: ['word-count', 'page-count'] }));

			expect(texts(lines)).toEqual(['1 word', '1 page']);
		});

		it.each([
			[
				false,
				false,
				'2000 characters',
				'2400 characters with spaces'
			],
			[
				true,
				false,
				'2000 characters',
				'2400 characters with spaces'
			],
			[
				false,
				true,
				'2200 characters with formatting',
				'2600 characters with spaces and formatting'
			]
		])('takes spaces from the option, not the setting (spaces %s, formatting %s)', (spaces, formatting, without, withSpaces) => {
			const settings = buildSettings({ includeFormattingInCharacterCount: formatting,includeSpacesInCharacterCount: spaces });

			const lines = buildBlockLines(buildInput({ block: buildBlock({ settings }), display: ['char-count', 'char-count-with-spaces'] }));

			expect(texts(lines)).toEqual([without, withSpaces]);
		});

		it('measures pages in the character figure the settings choose', () => {
			const settings = buildSettings({
				charactersPerPage: 500,
				includeSpacesInCharacterCount: true,
				pageUnit: 'characters'
			});

			const lines = buildBlockLines(buildInput({ block: buildBlock({ settings }), display: ['page-count'] }));

			expect(texts(lines)).toEqual(['5 pages']);
		});

		it('says once that the region was not found, in place of its figures', () => {
			const lines = buildBlockLines(buildInput({
				block: buildBlock({ count: MISSING }),
				display: [
					'word-count',
					'session-time',
					'page-count'
				],
				session: buildSession()
			}));

			expect(texts(lines)).toEqual(['Region not found', '2:00 session time']);
		});
	});

	describe('session figures', () => {
		const ALL: BlockDisplayOption[] = [
			'session-time',
			'session-words',
			'session-wpm',
			'session-characters'
		];

		it('shows the running session', () => {
			const lines = buildBlockLines(buildInput({ display: ALL, session: buildSession() }));

			expect(texts(lines)).toEqual([
				'2:00 session time',
				'312 words this session',
				'156 words per minute',
				'1600 characters this session'
			]);
		});

		it.each([
			[
				false,
				false,
				'1600 characters this session'
			],
			[
				true,
				false,
				'1900 characters with spaces this session'
			],
			[
				false,
				true,
				'1600 characters with formatting this session'
			],
			[
				true,
				true,
				'1900 characters with spaces and formatting this session'
			]
		])('counts session characters as the settings choose (spaces %s, formatting %s)', (spaces, formatting, expected) => {
			const settings = buildSettings({ includeFormattingInCharacterCount: formatting,includeSpacesInCharacterCount: spaces });

			const lines = buildBlockLines(buildInput({ display: ['session-characters'], session: buildSession({ settings }) }));

			expect(texts(lines)).toEqual([expected]);
		});

		it('measures against the baseline taken with the include choices in effect', () => {
			const binding = { baselines: buildBaselines(100, { '11000': 300 }), path: 'novel.md' };

			const session = buildSession({ settings: buildSettings({ includeCodeBlocks: true }), timer: running(binding) });

			const lines = buildBlockLines(buildInput({ display: ['session-words', 'session-characters'], session }));

			expect(texts(lines)).toEqual(['112 words this session', '800 characters this session']);
		});

		it('says once that there is no session, keeping the other figures', () => {
			const display: BlockDisplayOption[] = [
				'session-time',
				'word-count',
				'session-words'
			];
			const session = buildSession({ timer: createTimer() });

			const lines = buildBlockLines(buildInput({ display, session }));

			expect(texts(lines)).toEqual(['No active session', '412 words']);
		});

		it('treats a session ended by the deletion of its note as no session', () => {
			const timer = endSession(
				running(),
				'novel.md',
				T0 + MINUTE,
				150,
				buildSettings()
			);

			const lines = buildBlockLines(buildInput({ display: ['session-time', 'session-words'], session: buildSession({ timer }) }));

			expect(texts(lines)).toEqual(['No active session']);
		});

		it('marks a paused session on the time line', () => {
			const lines = buildBlockLines(buildInput({ display: ['session-words', 'session-time'], session: buildSession({ timer: paused() }) }));

			expect(texts(lines)).toEqual(['312 words this session', '2:00 session time (paused)']);
		});

		it('marks a paused session on the first session line when the time is not listed', () => {
			const lines = buildBlockLines(buildInput({ display: ['session-words', 'session-wpm'], session: buildSession({ timer: paused() }) }));

			expect(texts(lines)).toEqual(['312 words this session (paused)', '156 words per minute']);
		});

		it('shows dashes when the bound note cannot be read', () => {
			const lines = buildBlockLines(buildInput({ display: ALL, session: buildSession({ count: null }) }));

			expect(texts(lines)).toEqual([
				'2:00 session time',
				'— words this session',
				'— words per minute',
				'— characters this session'
			]);
		});

		it('shows the time, dashes and no link for a session with no note', () => {
			const lines = buildBlockLines(buildInput({ display: ALL, session: buildSession({ count: null, timer: running(undefined) }) }));

			expect(texts(lines)).toEqual([
				'2:00 session time',
				'— words this session',
				'— words per minute',
				'— characters this session'
			]);
		});

		it('has no character figure for a session saved by 1.0.x', () => {
			const timer = running({ baselineWords: 100, path: 'novel.md' });

			const lines = buildBlockLines(buildInput({ display: ['session-words', 'session-characters'], session: buildSession({ timer }) }));

			expect(texts(lines)).toEqual(['312 words this session', '— characters this session']);
		});

		it('links another note after the last session line', () => {
			const display: BlockDisplayOption[] = [
				'session-time',
				'word-count',
				'session-words',
				'page-count'
			];
			const session = buildSession({ notePath: 'other/index.md' });

			const lines = buildBlockLines(buildInput({ display, session }));

			expect(texts(lines)).toEqual([
				'2:00 session time',
				'412 words',
				'312 words this session',
				'Session note: novel',
				'2 pages'
			]);
			expect(lines[3]?.link).toBe('novel.md');
		});
	});
});

describe('buildBlockLines and a selection', () => {
	const block = buildBlock({ selection: buildCounts(12) });

	it('sets the selected words against the count on the default line', () => {
		const lines = buildBlockLines(buildInput({ block }));

		expect(texts(lines)).toEqual(['12 of 412 words']);
	});

	it('sets the selection against the word line and each character line listed', () => {
		const lines = buildBlockLines(buildInput({block,display: [
			'word-count',
			'char-count',
			'char-count-with-spaces'
		]}));

		expect(texts(lines)).toEqual([
			'12 of 412 words',
			'48 of 2000 characters',
			'60 of 2400 characters with spaces'
		]);
	});

	it('leaves the page line on the region', () => {
		const input = buildInput({ display: ['page-count'] });

		const lines = buildBlockLines({ ...input, block });

		expect(texts(lines)).toEqual(texts(buildBlockLines(input)));
	});
});
