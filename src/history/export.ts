/**
 * @file The rules of a history export: file names, folder paths and CSV text.
 * Imports nothing from Obsidian.
 */

import type {
	ExportFiles,
	SqlValue,
	ViewData
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The longest a base name may be, in characters. */
export const MAX_NAME_LENGTH = 100;

/** The ending of each file an export writes, in the order they are written. */
const ENDINGS: readonly [keyof ExportFiles, string][] = [
	['sqlite', '.sqlite'],
	['sessions', '-sessions.csv'],
	['segments', '-segments.csv']
];

/** A character no file or folder name may hold. */
const FORBIDDEN = /[\\/:*?"<>|]/;

/** The start of a text cell a spreadsheet would read as a formula. */
const FORMULA_START = /^[=+\-@]/;

/** A column holding a time that is repeated in ISO 8601 form. */
const TIME_COLUMNS: ReadonlySet<string> = new Set([
	'ended_at',
	'last_active_at',
	'started_at'
]);

/** A CSV field that has to be quoted. */
const NEEDS_QUOTES = /[",\r\n]/;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Builds the CSV text of a view: a header row, then one line for each row. An
 * ISO 8601 (UTC) column for each time column follows the last of them.
 *
 * @param view - The view's columns and rows.
 * @returns The CSV text, with CRLF line endings.
 */
export function buildCsv(view: ViewData): string {
	const times = view.columns
		.map((column, index) => ({ column, index }))
		.filter(({ column }) => TIME_COLUMNS.has(column));
	const last = times[times.length - 1]?.index ?? view.columns.length - 1;
	/** Puts the added cells after the last time column. */
	const widen = <T>(cells: readonly T[], added: readonly T[]): T[] => [
		...cells.slice(0, last + 1),
		...added,
		...cells.slice(last + 1)
	];
	const header = widen<SqlValue>(view.columns, times.map(({ column }) => `${ column }_iso`));
	const rows = view.rows.map((row) => widen(row, times.map(({ index }) => isoTime(row[index]))));
	return [header, ...rows]
		.map((row) => `${ row.map(csvField).join(',') }\r\n`)
		.join('');
}

/**
 * Says why a base name cannot be used.
 *
 * @param name - The name, without an ending.
 * @returns The reason, or `null` when the name can be used.
 */
export function checkExportName(name: string): string | null {
	if (name === '') {
		return 'Enter a name.';
	}
	if (name.length > MAX_NAME_LENGTH) {
		return `The name is longer than ${ MAX_NAME_LENGTH } characters.`;
	}
	if (FORBIDDEN.test(name)) {
		return 'The name cannot contain \\ / : * ? " < > |';
	}
	if (/^[. ]|[. ]$/.test(name)) {
		return 'The name cannot begin or end with a dot or a space.';
	}
	return null;
}

/**
 * Says why a folder path cannot be exported to.
 *
 * @param folder - A path from {@link normalizeExportFolder}.
 * @returns The reason, or `null` when it can be used. Blank is the vault root.
 */
export function checkExportFolder(folder: string): string | null {
	if (folder === '') {
		return null;
	}
	for (const part of folder.split('/')) {
		if (FORBIDDEN.test(part)) {
			return 'A folder name cannot contain \\ : * ? " < > |';
		}
		// A leading dot hides a folder, and `..` leaves the vault.
		if (part.startsWith('.') || /^ |[. ]$/.test(part)) {
			return 'A folder name cannot begin with a dot or a space, or end with one.';
		}
	}
	return null;
}

/**
 * Formats one CSV field. Text that a spreadsheet would read as a formula gets a
 * leading single quote; numbers are left as they are.
 *
 * @param value - The cell's value.
 * @returns The field, quoted where needed; empty for `null`.
 */
function csvField(value: SqlValue): string {
	if (value === null) {
		return '';
	}
	let text = String(value);
	if (typeof value === 'string' && FORMULA_START.test(value)) {
		text = `'${ text }`;
	}
	return NEEDS_QUOTES.test(text) ? `"${ text.replace(/"/g, '""') }"` : text;
}

/**
 * Builds the suggested base name, with the local date.
 *
 * @param now - The current time in milliseconds.
 * @returns `wordcensus-history-YYYY-MM-DD`.
 */
export function defaultExportName(now: number): string {
	const date = new Date(now);
	const pad = (value: number): string => String(value).padStart(2, '0');
	return `wordcensus-history-${ date.getFullYear() }-${ pad(date.getMonth() + 1) }-${ pad(date.getDate()) }`;
}

/**
 * Lists the files an export writes.
 *
 * @param name - The base name.
 * @param files - Which files are chosen.
 * @returns Each chosen kind and its file name.
 */
export function exportFileNames(name: string, files: ExportFiles): { kind: keyof ExportFiles; name: string }[] {
	return ENDINGS
		.filter(([kind]) => files[kind])
		.map(([kind, ending]) => ({ kind, name: name + ending }));
}

/**
 * Formats an epoch time in ISO 8601 (UTC).
 *
 * @param value - The time column's value.
 * @returns The time, or `null` when the value is not one.
 */
function isoTime(value: SqlValue | undefined): string | null {
	if (typeof value !== 'number') {
		return null;
	}
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Tidies a typed folder path: separators become `/`, and empty parts are
 * dropped.
 *
 * @param folder - The path as typed.
 * @returns The path, blank for the vault root.
 */
export function normalizeExportFolder(folder: string): string {
	return folder
		.replace(/\\/g, '/')
		.split('/')
		.filter((part) => part !== '')
		.join('/');
}
