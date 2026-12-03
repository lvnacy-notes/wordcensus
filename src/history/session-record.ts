/**
 * @file Builds the database record of a session from its timer state. Imports
 * nothing from Obsidian.
 */

import { estimatePages } from '../counting/pages';
import { fileTitle } from '../paths';
import { MINUTE_MS } from '../timer/timer';
import { closeSegment, flagReason } from './session-log';
import type {
	CharacterCounts,
	SegmentRow,
	SessionRecord,
	SessionRow,
	SessionRun,
	TextCounts
} from '../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Builds the character columns of a session.
 *
 * @param baseline - The counts at the start, or `null`.
 * @param final - The latest counts, or `null`.
 * @returns The baseline, final and net of all four figures.
 */
function characterColumns(baseline: TextCounts | null,final: TextCounts | null): Pick<SessionRow, Extract<keyof SessionRow, `${ string }_characters${ string }`>> {
	const value = (counts: TextCounts | null, figure: keyof CharacterCounts): number | null => counts?.[figure] ?? null;
	return {
		baseline_characters: value(baseline, 'characters'),
		baseline_characters_formatted: value(baseline, 'charactersFormatted'),
		baseline_characters_formatted_no_spaces: value(baseline, 'charactersFormattedNoSpaces'),
		baseline_characters_no_spaces: value(baseline, 'charactersNoSpaces'),
		final_characters: value(final, 'characters'),
		final_characters_formatted: value(final, 'charactersFormatted'),
		final_characters_formatted_no_spaces: value(final, 'charactersFormattedNoSpaces'),
		final_characters_no_spaces: value(final, 'charactersNoSpaces'),
		net_characters: difference(value(baseline, 'characters'), value(final, 'characters')),
		net_characters_formatted: difference(value(baseline, 'charactersFormatted'), value(final, 'charactersFormatted')),
		net_characters_formatted_no_spaces: difference(value(baseline, 'charactersFormattedNoSpaces'), value(final, 'charactersFormattedNoSpaces')),
		net_characters_no_spaces: difference(value(baseline, 'charactersNoSpaces'), value(final, 'charactersNoSpaces'))
	};
}

/**
 * Subtracts a baseline from a final figure.
 *
 * @param baseline - The figure at the start, or `null`.
 * @param final - The latest figure, or `null`.
 * @returns The change, or `null` when either is unknown.
 */
function difference(baseline: number | null, final: number | null): number | null {
	return baseline === null || final === null ? null : final - baseline;
}

/**
 * Builds a recorded session's rows as they stand at `at`. An open segment is
 * taken to end then.
 *
 * @param session - The session run, with its record.
 * @param details - The device, the time the figures are for, and when the session ended, or `null` while it can resume.
 * @returns The rows, or `null` for a session with no record.
 */
export function buildSessionRecord(session: SessionRun, details: {
	at: number;
	deviceId: string;
	endedAt: number | null
}): SessionRecord | null {
	const { binding, counting } = session;
	if (session.log === undefined) {
		return null;
	}
	const log = session.startedAt === null ? session.log : closeSegment(session.log, details.at);
	const segments = segmentRows(log.id, log.segments);
	const total = (state?: SegmentRow['app_state']): number => segments
		.filter((segment) => state === undefined || segment.app_state === state)
		.reduce((sum, segment) => sum + segment.running_ms, 0);
	const runningMs = total();
	const baseline = log.baseline?.counts ?? null;
	const final = log.latest?.counts ?? null;
	const netWords = difference(baseline?.words ?? null, final?.words ?? null);
	const flag = (value: boolean | undefined): number | null => value === undefined ? null : Number(value);
	return {segments,session: {
		...characterColumns(baseline, final),
		background_ms: total('background'),
		baseline_words: baseline?.words ?? null,
		device_id: details.deviceId,
		ended_at: details.endedAt,
		final_words: final?.words ?? null,
		flag_reason: flagReason(log.flags),
		heading: log.latest?.mode === 'heading' ? log.latest.heading : null,
		id: log.id,
		include_code_blocks: flag(counting?.includeCodeBlocks),
		include_embeds: flag(counting?.includeEmbeds),
		include_footnotes: flag(counting?.includeFootnotes),
		last_active_at: log.lastActiveAt,
		net_words: netWords,
		note_path: binding?.path ?? null,
		note_title: binding === null ? null : fileTitle(binding.path),
		pages: final === null ? null : estimatePages(final.words, log.wordsPerPage),
		region_mode: log.latest?.mode ?? null,
		running_ms: runningMs,
		started_at: log.startedAt,
		unfocused_ms: total('unfocused'),
		words_per_minute: wordsPerMinute(netWords, runningMs),
		words_per_page: log.wordsPerPage
	}};
}

/**
 * Builds the rows of a session's segments. A segment still open is left out.
 *
 * @param sessionId - The session's id.
 * @param segments - The session's segments, in order.
 * @returns The rows, numbered from 1.
 */
function segmentRows(sessionId: string, segments: NonNullable<SessionRun['log']>['segments']): SegmentRow[] {
	const rows: SegmentRow[] = [];
	for (const segment of segments) {
		const {
			appState,
			endCounts,
			endedAt,
			startCounts,
			startedAt
		} = segment;
		if (endedAt === null) {
			continue;
		}
		rows.push({
			app_state: appState,
			end_characters: endCounts?.characters ?? null,
			end_characters_formatted: endCounts?.charactersFormatted ?? null,
			end_characters_formatted_no_spaces: endCounts?.charactersFormattedNoSpaces ?? null,
			end_characters_no_spaces: endCounts?.charactersNoSpaces ?? null,
			end_words: endCounts?.words ?? null,
			ended_at: endedAt,
			running_ms: endedAt - startedAt,
			seq: rows.length + 1,
			session_id: sessionId,
			start_characters: startCounts?.characters ?? null,
			start_characters_formatted: startCounts?.charactersFormatted ?? null,
			start_characters_formatted_no_spaces: startCounts?.charactersFormattedNoSpaces ?? null,
			start_characters_no_spaces: startCounts?.charactersNoSpaces ?? null,
			start_words: startCounts?.words ?? null,
			started_at: startedAt
		});
	}
	return rows;
}

/**
 * Computes the writing rate over the time a session ran.
 *
 * @param netWords - The change in words, or `null` when unknown.
 * @param runningMs - The running time.
 * @returns Words per minute, never negative, or `null` when the change is unknown.
 */
function wordsPerMinute(netWords: number | null, runningMs: number): number | null {
	if (netWords === null) {
		return null;
	}
	return runningMs > 0 ? Math.max(0, netWords) / (runningMs / MINUTE_MS) : 0;
}
