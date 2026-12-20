/** @file Pure builder of everything the sidebar panel shows, from the timer and the active and session notes. */
import { buildSummary } from '../counting/summary';
import {
	elapsedMs,
	formatDuration,
	isCountdownFinished,
	isRunning,
	remainingMs,
	selectedRun,
	sessionStats
} from '../timer/timer';
import { fileTitle } from '../paths';
import {
	MINUTE_MS,
	type ClockModel,
	type DataRow,
	type NoteInfo,
	type PanelInput,
	type PanelModel,
	type SessionBinding,
	type SessionResult
} from '../types';

/******************************************************************************
 * Interfaces and Types
******************************************************************************/

/** The model fields shared by every timer mode. */
type BaseModel = Pick<PanelModel, 'mode' | 'running' | 'summary'>;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Gets what to show for the session's note when its count is unavailable.
 *
 * @param binding - The session's note binding, or `null` for a session with none.
 * @returns The file name from the binding's path, or "Not bound".
 */
function boundNoteName(binding: SessionBinding | null): string {
	return binding === null ? 'Not bound' : fileTitle(binding.path);
}

/**
 * Builds the model for countdown mode: time remaining, a wedge for the
 * fraction left, and a duration that can be edited while stopped.
 *
 * @param base - The fields shared by every mode.
 * @param input - The panel input.
 * @returns The countdown model.
 */
function buildCountdownModel(base: BaseModel, input: PanelInput): PanelModel {
	const { now, timer } = input;
	const { countdown } = timer;
	const remaining = remainingMs(countdown, now);
	const clock: ClockModel = { ms: remaining, wedge: remaining / countdown.durationMs };
	return {
		...base,
		clock,
		durationEditable: !base.running,
		durationMinutes: Math.max(1, Math.round(countdown.durationMs / MINUTE_MS)),
		rows: [{ label: 'Remaining', value: formatDuration(remaining, 'ceil') }, { label: 'Duration', value: formatDuration(countdown.durationMs) }],
		startDisabled: isCountdownFinished(countdown)
	};
}

/**
 * Builds the model for a session that ended because its note was deleted, with
 * its final time and saved figures and Start disabled until a reset.
 *
 * @param base - The fields shared by every mode.
 * @param input - The panel input.
 * @param result - The saved result of the ended session.
 * @returns The ended-session model.
 */
function buildEndedSessionModel(
	base: BaseModel,
	input: PanelInput,
	result: SessionResult
): PanelModel {
	const {
		active,
		now,
		timer
	} = input;
	const elapsed = elapsedMs(timer.session, now);
	return {
		...base,
		clock: { ms: elapsed, wedge: null },
		durationEditable: false,
		durationMinutes: null,
		rows: [
			{ label: 'Elapsed', value: formatDuration(elapsed) },
			{ label: 'Words written', value: formatWordsWritten(result.wordsWritten) },
			{ label: 'Words per minute', value: formatRate(result.wordsPerMinute) },
			{ label: 'Region words', value: formatRegionWords(active) },
			{ label: 'Note', value: `${ fileTitle(result.path) } (deleted)` }
		],
		startDisabled: true
	};
}

/**
 * Builds the model for the selected timer mode.
 *
 * @param input - The timer, the active and bound notes, the settings in effect, and the current time.
 * @returns Everything the panel shows.
 */
export function buildPanelModel(input: PanelInput): PanelModel {
	const { now, timer } = input;
	const run = selectedRun(timer);
	const base = {
		mode: timer.mode,
		running: isRunning(run),
		summary: buildSummary(
			input.active?.count ?? null,
			input.active?.settings ?? input.settings,
			input.active?.selection ?? null
		)
	};

	switch (timer.mode) {
		case 'stopwatch':
			return {
				...base,
				clock: { ms: elapsedMs(timer.stopwatch, now), wedge: null },
				durationEditable: false,
				durationMinutes: null,
				rows: [{ label: 'Elapsed', value: formatDuration(elapsedMs(timer.stopwatch, now)) }],
				startDisabled: false
			};
		case 'countdown':
			return buildCountdownModel(base, input);
		case 'session':
			return buildSessionModel(base, input);
	}
}

/**
 * Builds the model for session mode, from the saved result of an ended session
 * or else from the bound note's current count, where `null` means the note
 * cannot be measured.
 *
 * @param base - The fields shared by every mode.
 * @param input - The panel input.
 * @returns The session model.
 */
function buildSessionModel(base: BaseModel, input: PanelInput): PanelModel {
	const {
		active,
		bound,
		now,
		settings,
		timer
	} = input;
	const { result } = timer.session;
	if (result !== null) {
		return buildEndedSessionModel(
			base,
			input,
			result
		);
	}
	const stats = sessionStats(
		timer,
		now,
		bound?.count.words ?? null,
		bound?.settings ?? settings
	);
	const rows: DataRow[] = [
		{ label: 'Elapsed', value: formatDuration(stats.elapsedMs) },
		{ label: 'Words written', value: formatWordsWritten(stats.wordsWritten) },
		{ label: 'Words per minute', value: formatRate(stats.wordsPerMinute) },
		{ label: 'Region words', value: formatRegionWords(active) },
		{ label: 'Note', value: bound?.title ?? boundNoteName(timer.session.binding) }
	];
	return {
		...base,
		clock: { ms: stats.elapsedMs, wedge: null },
		durationEditable: false,
		durationMinutes: null,
		rows,
		startDisabled: false
	};
}

/**
 * Formats a words-per-minute rate.
 *
 * @param rate - The rate, or `null` when it is unavailable.
 * @returns The rounded rate, or an em dash when unavailable.
 */
function formatRate(rate: number | null): string {
	return rate === null ? '—' : String(Math.round(rate));
}

/**
 * Formats the active note's region word count.
 *
 * @param active - The active note, or `null` when there is none.
 * @returns The count, or an em dash when there is no note or its region is missing.
 */
function formatRegionWords(active: NoteInfo | null): string {
	const words = active?.count.words ?? null;
	return words === null ? '—' : String(words);
}

/**
 * Formats a words-written figure with an explicit sign for gains.
 *
 * @param written - The words written, or `null` when unavailable.
 * @returns For example `+12`, `0`, or `-3`, or an em dash when unavailable.
 */
function formatWordsWritten(written: number | null): string {
	if (written === null) {
		return '—';
	}
	return written > 0 ? `+${ written }` : String(written);
}