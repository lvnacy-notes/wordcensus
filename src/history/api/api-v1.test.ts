/// <reference types="vite/client" />
/** @file Tests that version 1 of the API only reads, and what it returns. */
import initSqlJs, { type SqlJsStatic } from 'sql.js';
import {
	beforeAll,
	describe,
	expect,
	it
} from 'vitest';
import { createApi } from './api';
import { createApiV1 } from './api-v1';
import { buildSessionRecord } from '../session-record';
import { createSqliteRepository } from '../sqlite-repository';
import { buildSession, fakeRepository } from '../../test/fakes';
import { fakeHistoryFiles, fakeScheduler } from '../../test/history-fakes';
import type { SessionFilter, SessionRecord } from '../../types';

let engine: SqlJsStatic;

beforeAll(async () => {
	engine = await initSqlJs();
});

/**
 * Creates the API over a real repository.
 *
 * @param sessions - The number of sessions to store first.
 * @returns The API, the repository's files and the engine loads.
 */
async function buildApi(sessions = 1) {
	const files = fakeHistoryFiles();
	const scheduler = fakeScheduler();
	const repository = createSqliteRepository({
		cutoff: () => 0,
		deviceId: 'device-1',
		files,
		loadEngine: () => Promise.resolve(engine),
		notify: () => undefined,
		now: () => 0,
		schedule: (handler, delayMs) => scheduler.schedule(handler, delayMs)
	});
	if (sessions > 0) {
		const records = Array.from({ length: sessions }, (_value, index) => buildSessionRecord(buildSession({ id: `session-${ index + 1 }` }), {
			at: 1_060_000,
			deviceId: 'device-1',
			endedAt: 1_060_000
		}) as SessionRecord);
		const stored = repository.upsert(records);
		await repository.flush();
		await stored;
	}
	return {
		api: createApiV1(repository),
		files,
		repository
	};
}

describe('createApi', () => {
	it('lists exactly the versions that have a contract test', () => {
		const api = createApi(fakeRepository());
		const tested = Object.keys(import.meta.glob('./*.contract.test.ts'))
			.map((path) => /api-(v\d+)\.contract\.test\.ts$/.exec(path)?.[1])
			.sort();

		expect(api.versions).toEqual(tested);
		expect(Object.keys(api).sort()).toEqual([...api.versions, 'versions'].sort());
	});

	it('offers no unversioned methods and cannot be changed', () => {
		const api = createApi(fakeRepository());

		expect(api).not.toHaveProperty('query');
		expect(api).not.toHaveProperty('sessions');
		expect(Object.isFrozen(api)).toBe(true);
		expect(Object.isFrozen(api.v1)).toBe(true);
	});
});

describe('createApiV1', () => {
	describe('query', () => {
		it.each([
			"INSERT INTO sessions (id) VALUES ('x')",
			'UPDATE sessions SET running_ms = 0',
			'DELETE FROM sessions',
			'DROP TABLE sessions',
			'PRAGMA query_only = OFF',
			"ATTACH DATABASE 'x' AS other",
			'BEGIN',
			'SELECT 1; DELETE FROM sessions',
			'SELECT 1; SELECT 2',
			'WITH x AS (SELECT 1) DELETE FROM sessions',
			'WITH x AS (SELECT 1) UPDATE sessions SET running_ms = 0',
			"WITH x AS (SELECT 1) INSERT INTO sessions (id) VALUES ('x')",
			'-- SELECT\nDELETE FROM sessions',
			'/* SELECT */ DROP VIEW v1_sessions',
			''
		])('rejects %j and leaves the history as it was', async (sql) => {
			const { api } = await buildApi();

			await expect(api.query(sql)).rejects.toThrow();

			expect(await api.query('SELECT COUNT(*) AS count, SUM(running_ms) AS ms FROM v1_sessions')).toEqual([{ count: 1, ms: 60_000 }]);
		});

		it('binds positional parameters', async () => {
			const { api } = await buildApi(3);

			expect(await api.query('SELECT id FROM v1_sessions WHERE id = ? OR id = ? ORDER BY id', ['session-1', 'session-3'])).toEqual([{ id: 'session-1' }, { id: 'session-3' }]);
		});

		it('returns plain objects, new each time', async () => {
			const { api } = await buildApi();

			const [first] = await api.query('SELECT * FROM v1_sessions');
			const [second] = await api.query('SELECT * FROM v1_sessions');

			expect(Object.getPrototypeOf(first)).toBe(Object.prototype);
			expect(first).toEqual(second);
			expect(first).not.toBe(second);
		});

		it('rejects arguments of the wrong type', async () => {
			const { api } = await buildApi();

			await expect(api.query(7 as unknown as string)).rejects.toThrow('string');
			await expect(api.query('SELECT 1', 'x' as unknown as string[])).rejects.toThrow('array');
		});
	});

	describe('sessions', () => {
		it.each([
			'yesterday',
			{ from: '2026-01-01' },
			{ to: Number.NaN },
			{ path: 7 }
		])('rejects the filter %j', async (filter) => {
			const { api } = await buildApi();

			await expect(api.sessions(filter as unknown as SessionFilter)).rejects.toThrow();
		});

		it('takes no filter', async () => {
			const { api } = await buildApi(2);

			expect(await api.sessions()).toHaveLength(2);
		});
	});

	it('gives empty results and creates no file when there is no history', async () => {
		const { api, files } = await buildApi(0);

		expect(await api.query('SELECT * FROM v1_sessions')).toEqual([]);
		expect(await api.sessions({ from: 0 })).toEqual([]);
		expect(files.contents.size).toBe(0);
	});
});
