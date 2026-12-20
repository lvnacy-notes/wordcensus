/** @file Pure builder of the labelled lines a `wordcount` block shows. */
import {
	buildSummary,
	chooseCharacters,
	estimateCountPages,
	formatAmount,
	formatCharacters
} from '../counting/summary';
import { fileTitle } from '../paths';
import {
	characterBaseline,
	elapsedMs,
	formatDuration,
	isRunning,
	isSessionActive,
	sessionStats
} from '../timer/timer';
import type {
	BlockCount,
	BlockDisplayOption,
	BlockLine,
	BlockLinesInput,
	BlockSession
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The line that stands for every session figure when no session is active. */
const NO_SESSION_MESSAGE = 'No active session';

/** The line that stands for every region figure when the region is missing. */
const NOT_FOUND_MESSAGE = 'Region not found';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Builds a block's lines, one for each figure listed, in the order listed. A
 * block that lists nothing shows the word count and region. Only the word
 * count is in bold. A missing region and an inactive session each take a
 * single line. A session bound to another note adds a link to it after the
 * last session line.
 *
 * @param input - The block's count, its `display` list and the session.
 * @returns The lines to show.
 */
export function buildBlockLines(input: BlockLinesInput): BlockLine[] {
	const {
		block,
		display,
		session
	} = input;
	if (display.length === 0) {
		const { detail, headline } = summarize(block);
		return [buildLine(
			headline,
			detail,
			true
		)];
	}

	const active = session !== null && isSessionActive(session.timer.session);
	const lines: BlockLine[] = [];
	const sessionLines = new Map<BlockDisplayOption, BlockLine>();
	let lastSessionIndex = -1;
	let missingShown = false;

	for (const option of display) {
		if (option.startsWith('session-')) {
			if (session === null || (!active && lastSessionIndex >= 0)) {
				continue;
			}
			const line = buildLine(active ? formatSessionFigure(option, session) : NO_SESSION_MESSAGE);
			lastSessionIndex = lines.push(line) - 1;
			sessionLines.set(option, line);
			continue;
		}
		if (block.count.words !== null) {
			lines.push(buildRegionLine(option, block));
		} else if (!missingShown) {
			missingShown = true;
			lines.push(buildLine(NOT_FOUND_MESSAGE));
		}
	}

	if (session === null || !active || lastSessionIndex < 0) {
		return lines;
	}
	const { binding } = session.timer.session;
	if (!isRunning(session.timer.session)) {
		const marked = sessionLines.get('session-time') ?? [...sessionLines.values()][0];
		if (marked !== undefined) {
			marked.text = `${ marked.text } (paused)`;
		}
	}
	if (binding !== null && binding.path !== session.notePath) {
		lines.splice(
			lastSessionIndex + 1,
			0,
			{
				detail: '',
				link: binding.path,
				strong: false,
				text: `Session note: ${ fileTitle(binding.path) }`
			}
		);
	}
	return lines;
}

/**
 * Builds a line that is not a link.
 *
 * @param text - The line's text.
 * @param detail - Muted text shown beside it.
 * @param strong - Whether the text is in bold.
 * @returns The line.
 */
function buildLine(
	text: string,
	detail = '',
	strong = false
): BlockLine {
	return {
		detail,
		link: null,
		strong,
		text
	};
}

/**
 * Builds the line for a figure of the block's region, which must be found.
 *
 * @param option - A region figure.
 * @param block - The block's count and settings.
 * @returns The labelled line.
 */
function buildRegionLine(option: BlockDisplayOption, block: BlockCount): BlockLine {
	const { count, settings } = block;
	if (option === 'page-count') {
		return buildLine(formatAmount(estimateCountPages(count, settings), 'page'));
	}
	if (option === 'word-count') {
		return buildLine(
			formatAmount(
				count.words,
				'word',
				block.selection?.words ?? null
			),
			summarize(block).detail,
			true
		);
	}
	const display = { ...settings, includeSpacesInCharacterCount: option === 'char-count-with-spaces' };
	return buildLine(formatCharacters(
		chooseCharacters(count, display),
		display,
		block.selection === null ? null : chooseCharacters(block.selection, display)
	));
}

/**
 * Formats one figure of an active session, with an em dash for one that cannot
 * be measured.
 *
 * @param option - A session figure.
 * @param session - The session as the block sees it.
 * @returns For example `312 words this session`.
 */
function formatSessionFigure(option: BlockDisplayOption, session: BlockSession): string {
	const {
		count,
		now,
		settings,
		timer
	} = session;
	if (option === 'session-time') {
		return `${ formatDuration(elapsedMs(timer.session, now)) } session time`;
	}
	if (option === 'session-characters') {
		const baseline = characterBaseline(timer.session.binding, settings);
		const current = count === null ? null : chooseCharacters(count, settings);
		const written = baseline === null || current === null
			? null
			: current - chooseCharacters(baseline, settings);
		return `${ formatCharacters(written, settings) } this session`;
	}
	const stats = sessionStats(
		timer,
		now,
		count?.words ?? null,
		settings
	);
	if (option === 'session-words') {
		return `${ formatAmount(stats.wordsWritten, 'word') } this session`;
	}
	const rate = stats.wordsPerMinute === null ? null : Math.round(stats.wordsPerMinute);
	return `${ formatAmount(rate, 'word') } per minute`;
}

/**
 * Builds the words-only summary of a block's count.
 *
 * @param block - The block's count and settings.
 * @returns The word total and the region.
 */
function summarize(block: BlockCount): { detail: string; headline: string } {
	return buildSummary(
		block.count,
		{
			...block.settings,
			showCharacters: false,
			showPages: false
		},
		block.selection
	);
}