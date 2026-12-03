/**
 * @file Version 1 of the query API. Its method signatures, return shapes and
 * views are a contract: see the contract test. Imports nothing from Obsidian.
 */
import { isRecord } from '../../guards';
import type {
	ApiV1,
	SessionFilter,
	SessionRepository
} from '../../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Reads the filter of a `sessions` call, which comes from a script and may be
 * of any shape.
 *
 * @param value - The filter passed, if any.
 * @returns The filter.
 * @throws When a field has the wrong type.
 */
function checkFilter(value: unknown): SessionFilter {
	if (value === undefined) {
		return {};
	}
	if (!isRecord(value)) {
		throw new Error('The filter must be an object.');
	}
	const {
		from,
		path,
		to
	} = value;
	for (const time of [from, to]) {
		if (time !== undefined && !(typeof time === 'number' && Number.isFinite(time))) {
			throw new Error('`from` and `to` must be times in epoch milliseconds.');
		}
	}
	if (path !== undefined && typeof path !== 'string') {
		throw new Error('`path` must be a note path.');
	}
	return value;
}

/**
 * Creates version 1 of the API.
 *
 * @param repository - The history to read.
 * @returns The API. Neither method can change the history.
 */
export function createApiV1(repository: SessionRepository): ApiV1 {
	/** Runs one `SELECT` or `WITH` statement. */
	const query: ApiV1['query'] = async (sql, params) => {
		if (typeof sql !== 'string') {
			throw new Error('The statement must be a string.');
		}
		if (params !== undefined && !Array.isArray(params)) {
			throw new Error('`params` must be an array.');
		}
		return await repository.query(sql, params);
	};

	/** Gets sessions as `v1_sessions` rows. */
	const sessions: ApiV1['sessions'] = async (filter) => await repository.sessions(checkFilter(filter));

	return Object.freeze({ query, sessions });
}