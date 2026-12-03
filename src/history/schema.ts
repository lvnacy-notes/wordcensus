/**
 * @file The history database's tables, its versioned views and the migrations
 * between schema versions. Imports nothing from Obsidian.
 */

import type { Migration } from '../types';
import type { Database } from 'sql.js';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The columns of `v1_segments`, in order. Part of the version 1 contract. */
export const V1_SEGMENT_COLUMNS: readonly string[] = [
	'session_id',
	'seq',
	'app_state',
	'started_at',
	'ended_at',
	'running_ms',
	'start_words',
	'end_words',
	'start_characters',
	'end_characters',
	'start_characters_no_spaces',
	'end_characters_no_spaces',
	'start_characters_formatted',
	'end_characters_formatted',
	'start_characters_formatted_no_spaces',
	'end_characters_formatted_no_spaces'
];

/** The columns of `v1_sessions`, in order. Part of the version 1 contract. */
export const V1_SESSION_COLUMNS: readonly string[] = [
	'id',
	'device_id',
	'started_at',
	'ended_at',
	'last_active_at',
	'running_ms',
	'unfocused_ms',
	'background_ms',
	'note_path',
	'note_title',
	'region_mode',
	'heading',
	'baseline_words',
	'final_words',
	'net_words',
	'words_per_minute',
	'baseline_characters',
	'final_characters',
	'net_characters',
	'baseline_characters_no_spaces',
	'final_characters_no_spaces',
	'net_characters_no_spaces',
	'baseline_characters_formatted',
	'final_characters_formatted',
	'net_characters_formatted',
	'baseline_characters_formatted_no_spaces',
	'final_characters_formatted_no_spaces',
	'net_characters_formatted_no_spaces',
	'words_per_page',
	'pages',
	'include_code_blocks',
	'include_footnotes',
	'include_embeds',
	'flag_reason'
];

/** Schema version 1. */
const CREATE_VERSION_1 = `
	CREATE TABLE sessions (
		id TEXT PRIMARY KEY,
		device_id TEXT NOT NULL,
		started_at INTEGER NOT NULL,
		ended_at INTEGER,
		last_active_at INTEGER NOT NULL,
		running_ms INTEGER NOT NULL,
		unfocused_ms INTEGER NOT NULL,
		background_ms INTEGER NOT NULL,
		note_path TEXT,
		note_title TEXT,
		region_mode TEXT,
		heading TEXT,
		baseline_words INTEGER,
		final_words INTEGER,
		net_words INTEGER,
		words_per_minute REAL,
		baseline_characters INTEGER,
		final_characters INTEGER,
		net_characters INTEGER,
		baseline_characters_no_spaces INTEGER,
		final_characters_no_spaces INTEGER,
		net_characters_no_spaces INTEGER,
		baseline_characters_formatted INTEGER,
		final_characters_formatted INTEGER,
		net_characters_formatted INTEGER,
		baseline_characters_formatted_no_spaces INTEGER,
		final_characters_formatted_no_spaces INTEGER,
		net_characters_formatted_no_spaces INTEGER,
		words_per_page INTEGER NOT NULL,
		pages INTEGER,
		include_code_blocks INTEGER,
		include_footnotes INTEGER,
		include_embeds INTEGER,
		flag_reason TEXT
	);
	CREATE TABLE session_segments (
		session_id TEXT NOT NULL,
		seq INTEGER NOT NULL,
		app_state TEXT NOT NULL,
		started_at INTEGER NOT NULL,
		ended_at INTEGER NOT NULL,
		running_ms INTEGER NOT NULL,
		start_words INTEGER,
		end_words INTEGER,
		start_characters INTEGER,
		end_characters INTEGER,
		start_characters_no_spaces INTEGER,
		end_characters_no_spaces INTEGER,
		start_characters_formatted INTEGER,
		end_characters_formatted INTEGER,
		start_characters_formatted_no_spaces INTEGER,
		end_characters_formatted_no_spaces INTEGER,
		PRIMARY KEY (session_id, seq)
	);
`;

/**
 * The migrations in order: the one at index `n` takes a database from schema
 * version `n` to `n + 1`.
 */
export const MIGRATIONS: readonly Migration[] = [(database) => {
	database.run(CREATE_VERSION_1);
}];

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Drops and recreates the versioned views.
 *
 * @param database - A database at the latest schema version.
 */
export function createViews(database: Database): void {
	database.run(`
		DROP VIEW IF EXISTS v1_sessions;
		CREATE VIEW v1_sessions AS SELECT ${ V1_SESSION_COLUMNS.join(', ') } FROM sessions;
		DROP VIEW IF EXISTS v1_segments;
		CREATE VIEW v1_segments AS SELECT ${ V1_SEGMENT_COLUMNS.join(', ') } FROM session_segments;
	`);
}

/**
 * Reads a database's schema version.
 *
 * @param database - The database.
 * @returns Its `user_version`.
 */
export function schemaVersion(database: Database): number {
	return Number(database.exec('PRAGMA user_version')[0]?.values[0]?.[0] ?? 0);
}

/**
 * Brings a database to the latest schema version, one transaction for each
 * migration, and recreates its views.
 *
 * @param database - The database, at a version no newer than the migrations reach.
 * @param migrations - The migrations in order.
 * @returns `true` when the schema changed.
 * @throws The error of a failed migration, which is rolled back.
 */
export function upgradeSchema(database: Database, migrations: readonly Migration[]): boolean {
	const from = schemaVersion(database);
	for (let version = from; version < migrations.length; version++) {
		database.run('BEGIN');
		try {
			migrations[version](database);
			database.run(`PRAGMA user_version = ${ version + 1 }`);
			database.run('COMMIT');
		} catch (error) {
			database.run('ROLLBACK');
			throw error;
		}
	}
	createViews(database);
	return from < migrations.length;
}
