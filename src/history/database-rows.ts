/**
 * @file Reads and writes session rows in an open database. Imports nothing from
 * Obsidian.
 */
import { checkReadOnlySql } from './query-guard';
import { V1_SEGMENT_COLUMNS, V1_SESSION_COLUMNS } from './schema';
import type {
	QueryRow,
	SessionFilter,
	SqlValue,
	ViewData
} from '../types';
import type { Database } from 'sql.js';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Deletes sessions and their segments.
 *
 * @param database - The database.
 * @param condition - An SQL condition on the `sessions` table.
 * @param params - The condition's parameters.
 * @returns The number of sessions deleted.
 */
export function deleteSessions(
	database: Database,
	condition: string,
	params: SqlValue[]
): number {
	database.run(`DELETE FROM session_segments WHERE session_id IN (SELECT id FROM sessions WHERE ${ condition })`, params);
	database.run(`DELETE FROM sessions WHERE ${ condition }`, params);
	return database.getRowsModified();
}

/**
 * Inserts one row into a table.
 *
 * @param database - The database.
 * @param table - The table's name.
 * @param columns - The columns to fill.
 * @param row - The values, keyed by column. A column with no value is set to null.
 */
function insert(
	database: Database,
	table: string,
	columns: readonly string[],
	row: object
): void {
	const values = row as QueryRow;
	database.run(`INSERT INTO ${ table } (${ columns.join(', ') }) VALUES (${ columns.map(() => '?').join(', ') })`, columns.map((column) => values[column] ?? null));
}

/**
 * Reads the rows of one view of a database, with its column names.
 *
 * @param database - The database.
 * @param sql - A query on the view.
 * @returns The columns in order and the rows.
 */
export function readView(database: Database, sql: string): ViewData {
	const statement = database.prepare(sql);
	try {
		const rows: SqlValue[][] = [];
		while (statement.step()) {
			rows.push(statement.get());
		}
		return { columns: statement.getColumnNames(), rows };
	} finally {
		statement.free();
	}
}

/**
 * Runs one read statement with writing switched off.
 *
 * @param database - The database to query.
 * @param sql - A single `SELECT` or `WITH` statement.
 * @param params - Positional parameters.
 * @returns The rows as plain objects.
 * @throws When the statement is not a single read statement, or fails.
 */
export function runReadOnly(
	database: Database,
	sql: string,
	params: SqlValue[]
): QueryRow[] {
	const rejection = checkReadOnlySql(sql);
	if (rejection !== null) {
		throw new Error(rejection);
	}
	database.run('PRAGMA query_only = ON');
	try {
		return selectRows(
			database,
			sql,
			params
		);
	} finally {
		database.run('PRAGMA query_only = OFF');
	}
}

/**
 * Runs a query and gets its rows as plain objects.
 *
 * @param database - The database.
 * @param sql - The query.
 * @param params - Positional parameters.
 * @returns The rows.
 */
export function selectRows(
	database: Database,
	sql: string,
	params: SqlValue[] = []
): QueryRow[] {
	const statement = database.prepare(sql);
	try {
		statement.bind(params);
		const rows: QueryRow[] = [];
		while (statement.step()) {
			rows.push(statement.getAsObject());
		}
		return rows;
	} finally {
		statement.free();
	}
}

/**
 * Builds the query for the sessions a filter selects, oldest first.
 *
 * @param filter - The range of times and the note path, each optional.
 * @returns The SQL and its parameters.
 */
export function sessionsQuery(filter: SessionFilter): { params: SqlValue[]; sql: string } {
	const conditions: string[] = [];
	const params: SqlValue[] = [];
	/** Adds a condition when its value is given. */
	const where = (condition: string, value: SqlValue | undefined): void => {
		if (value !== undefined && value !== null) {
			conditions.push(condition);
			params.push(value);
		}
	};
	where('COALESCE(ended_at, last_active_at) >= ?', filter.from);
	where('COALESCE(ended_at, last_active_at) <= ?', filter.to);
	where('note_path = ?', filter.path);
	const clause = conditions.length > 0 ? ` WHERE ${ conditions.join(' AND ') }` : '';
	return { params, sql: `SELECT * FROM v1_sessions${ clause } ORDER BY started_at, id` };
}

/**
 * Writes one session and its segments, replacing any with the same id.
 *
 * @param database - The database.
 * @param session - The session's row.
 * @param segments - The session's segment rows.
 */
export function writeSession(
	database: Database,
	session: object & { id?: SqlValue },
	segments: readonly object[]
): void {
	deleteSessions(
		database,
		'id = ?',
		[session.id ?? null]
	);
	insert(
		database,
		'sessions',
		V1_SESSION_COLUMNS,
		session
	);
	for (const segment of segments) {
		insert(
			database,
			'session_segments',
			V1_SEGMENT_COLUMNS,
			segment
		);
	}
}