/**
 * @file Combines the history of several devices' files into one database for
 * reading. Imports nothing from Obsidian.
 */

import { selectRows, writeSession } from './database-rows';
import { upgradeSchema } from './schema';
import type {
	Migration,
	QueryRow,
	SqlEngine
} from '../types';
import type { Database } from 'sql.js';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Adds the sessions of one database to another, through its version 1 views.
 * Where both hold a session, the one last active later is kept.
 *
 * @param target - The database being built.
 * @param source - The database to read.
 * @throws When the source's views cannot be read or a row cannot be written. The target is then unchanged.
 */
export function addHistory(target: Database, source: Database): void {
	const sessions = selectRows(source, 'SELECT * FROM v1_sessions');
	const segments = new Map<unknown, QueryRow[]>();
	for (const segment of selectRows(source, 'SELECT * FROM v1_segments ORDER BY session_id, seq')) {
		const list = segments.get(segment.session_id) ?? [];
		list.push(segment);
		segments.set(segment.session_id, list);
	}
	target.run('BEGIN');
	try {
		for (const session of sessions) {
			const [held] = selectRows(
				target,
				'SELECT last_active_at FROM sessions WHERE id = ?',
				[session.id ?? null]
			);
			if (held === undefined || Number(session.last_active_at) > Number(held.last_active_at)) {
				writeSession(
					target,
					session,
					segments.get(session.id) ?? []
				);
			}
		}
	} catch (error) {
		// Nothing of a source that fails part way is kept.
		target.run('ROLLBACK');
		throw error;
	}
	target.run('COMMIT');
}

/**
 * Creates an empty history database at the latest schema version.
 *
 * @param engine - The loaded engine.
 * @param migrations - The schema migrations.
 * @returns The database.
 */
export function emptyHistory(engine: SqlEngine, migrations: readonly Migration[]): Database {
	const database = new engine.Database();
	upgradeSchema(database, migrations);
	return database;
}
