/**
 * @file Tests the history repository against the real SQLite engine and files
 * held in memory.
 */

import initSqlJs, { type SqlJsStatic } from 'sql.js';
import {
	beforeAll,
	describe,
	expect,
	it,
	vi
} from 'vitest';
import { buildSessionRecord } from './session-record';
import {
	WRITE_DELAY_MS,
	WRITE_FAILED_MESSAGE,
	WRITE_TIMEOUT_MS,
	createSqliteRepository
} from './sqlite-repository';
import { MIGRATIONS } from './schema';
import { buildSession } from '../test/fakes';
import { fakeHistoryFiles, fakeScheduler } from '../test/history-fakes';
import type { FakeHistoryFiles } from '../test/test-types';
import type {
	Migration,
	SessionRecord,
	SessionRepository
} from '../types';

const OWN = 'history-device-1.db';
const T0 = 1_000_000;
const NOW = 9_000_000;

let engine: SqlJsStatic;

beforeAll(async () => {
	engine = await initSqlJs();
});

/**
 * Builds a session's record.
 *
 * @param id - The session's id.
 * @param change - The start, the end and the note to differ.
 * @returns The record.
 */
function record(id = 'session-1', change: {
	deviceId?: string;
	endedAt?: number | null;
	path?: string;
	startedAt?: number
} = {}): SessionRecord {
	const startedAt = change.startedAt ?? T0;
	const session = buildSession({
		id,
		path: change.path ?? 'Drafts/Chapter.md',
		startedAt
	});
	return buildSessionRecord(session, {
		at: startedAt + 60_000,
		deviceId: change.deviceId ?? 'device-1',
		endedAt: change.endedAt === undefined ? startedAt + 60_000 : change.endedAt
	}) as SessionRecord;
}

/**
 * Creates a repository over files in memory, with a clock and scheduler the
 * test drives.
 *
 * @param options - The files, device, cutoff or migrations to use.
 * @returns The repository and its controls.
 */
function buildHarness(options: {
	cutoff?: number;
	deviceId?: string;
	files?: FakeHistoryFiles;
	migrations?: readonly Migration[];
	ready?: () => Promise<unknown>
} = {}) {
	const files = options.files ?? fakeHistoryFiles();
	const scheduler = fakeScheduler();
	const notices: string[] = [];
	const state = { cutoff: options.cutoff ?? 0, loads: 0 };
	const repository = createSqliteRepository({
		cutoff: () => state.cutoff,
		deviceId: options.deviceId ?? 'device-1',
		files,
		loadEngine: () => {
			state.loads += 1;
			return Promise.resolve(engine);
		},
		migrations: options.migrations,
		notify: (message) => notices.push(message),
		now: () => NOW,
		ready: options.ready,
		schedule: (handler, delayMs) => scheduler.schedule(handler, delayMs)
	});
	return {
		files,
		notices,
		repository,
		scheduler,
		state
	};
}

/**
 * Saves records and writes them to disk.
 *
 * @param repository - The repository.
 * @param records - The records.
 */
async function store(repository: SessionRepository, ...records: SessionRecord[]): Promise<void> {
	const persisted = repository.upsert(records);
	await repository.flush();
	await persisted;
}

/**
 * Reads the ids of the sessions in a history file on disk.
 *
 * @param files - The files.
 * @param name - The file's name.
 * @returns The ids, in order.
 */
function idsOnDisk(files: FakeHistoryFiles, name = OWN): unknown[] {
	const database = new engine.Database(files.contents.get(name));
	const ids = database.exec('SELECT id FROM sessions ORDER BY id')[0]?.values.map((row) => row[0]) ?? [];
	database.close();
	return ids;
}

/**
 * Builds the bytes of a database from SQL.
 *
 * @param sql - The statements to run.
 * @returns The file's bytes.
 */
function databaseOf(sql: string): Uint8Array {
	const database = new engine.Database();
	database.run(sql);
	const data = database.export();
	database.close();
	return data;
}

/**
 * Lets queued work run.
 */
async function settle(): Promise<void> {
	for (let turn = 0; turn < 50; turn += 1) {
		await Promise.resolve();
	}
}

describe('createSqliteRepository', () => {
	describe('before anything is recorded', () => {
		it('creates no file and loads no engine to answer with empty results', async () => {
			const {
				files,
				repository,
				state
			} = buildHarness();

			await repository.prepare();
			const rows = await repository.query('SELECT * FROM v1_sessions');
			const sessions = await repository.sessions({});
			const removed = await repository.prune();
			await repository.clear();
			await repository.endOpenSessions(null);
			await repository.flush();

			expect(rows).toEqual([]);
			expect(sessions).toEqual([]);
			expect(removed).toBe(0);
			expect(files.contents.size).toBe(0);
			expect(state.loads).toBe(0);
		});

		it('still refuses a statement that is not a read', async () => {
			const { repository } = buildHarness();

			await expect(repository.query('DELETE FROM sessions')).rejects.toThrow('Only SELECT and WITH');
		});

		it('exports an empty history with the columns of both views', async () => {
			const { files, repository } = buildHarness();

			const data = await repository.exportData();

			expect(data.sessions.rows).toEqual([]);
			expect(data.sessions.columns[0]).toBe('id');
			expect(data.segments.columns[0]).toBe('session_id');
			expect(data.database.length).toBeGreaterThan(0);
			expect(files.contents.size).toBe(0);
		});
	});

	describe('writing', () => {
		it('writes a while after a change, through a temporary file', async () => {
			const {
				files,
				repository,
				scheduler
			} = buildHarness();

			const persisted = repository.upsert([record()]);
			await settle();
			const early = files.contents.size;
			scheduler.run(WRITE_DELAY_MS);
			await persisted;

			expect(early).toBe(0);
			expect(files.operations).toEqual([`write ${ OWN }.tmp`, `rename ${ OWN }.tmp ${ OWN }`]);
			expect(idsOnDisk(files)).toEqual(['session-1']);
		});

		it('removes the old file before renaming the new one onto its name', async () => {
			const { files, repository } = buildHarness();
			await store(repository, record());
			files.operations.length = 0;

			await store(repository, record('session-2'));

			expect(files.operations).toEqual([
				`write ${ OWN }.tmp`,
				`remove ${ OWN }`,
				`rename ${ OWN }.tmp ${ OWN }`
			]);
			expect(idsOnDisk(files)).toEqual(['session-1', 'session-2']);
		});

		it('writes several changes made close together once', async () => {
			const {
				files,
				repository,
				scheduler
			} = buildHarness();

			void repository.upsert([record()]);
			void repository.upsert([record('session-2')]);
			await settle();
			scheduler.run(WRITE_DELAY_MS);
			await settle();

			expect(files.operations.filter((operation) => operation.startsWith('write'))).toHaveLength(1);
			expect(idsOnDisk(files)).toEqual(['session-1', 'session-2']);
		});

		it('writes nothing when nothing has changed', async () => {
			const { files, repository } = buildHarness();
			await store(repository, record());
			files.operations.length = 0;

			await repository.flush();

			expect(files.operations).toEqual([]);
		});

		it('replaces a session that has not ended, and its segments', async () => {
			const { repository } = buildHarness();
			await store(repository, record('session-1', { endedAt: null }));

			await store(repository, record('session-1', { endedAt: T0 + 70_000 }));

			expect(await repository.query('SELECT ended_at FROM v1_sessions')).toEqual([{ ended_at: T0 + 70_000 }]);
			expect(await repository.query('SELECT COUNT(*) AS segments FROM v1_segments')).toEqual([{ segments: 1 }]);
		});

		it('leaves a session that has ended as it is', async () => {
			const { repository } = buildHarness();
			await store(repository, record('session-1', { endedAt: T0 + 5 }));

			await store(repository, record('session-1', { endedAt: null }));

			expect(await repository.query('SELECT ended_at FROM v1_sessions')).toEqual([{ ended_at: T0 + 5 }]);
		});

		it('tells the user when a write fails, and tries again with the next one', async () => {
			const {
				files,
				notices,
				repository
			} = buildHarness();
			files.failWrites = true;
			let persisted = false;
			void repository.upsert([record()]).then(() => {
				persisted = true;
			});

			await repository.flush();
			const afterFailure = persisted;
			files.failWrites = false;
			await store(repository, record('session-2'));
			await settle();

			expect(notices).toEqual([WRITE_FAILED_MESSAGE]);
			expect(afterFailure).toBe(false);
			expect(persisted).toBe(true);
			expect(idsOnDisk(files)).toEqual(['session-1', 'session-2']);
		});

		it('gives up on a write that never finishes, and lets later ones through', async () => {
			const {
				files,
				notices,
				repository,
				scheduler
			} = buildHarness();
			files.hangWrites = true;
			void repository.upsert([record()]);
			const first = repository.flush();
			await settle();

			scheduler.run(WRITE_TIMEOUT_MS);
			await first;
			files.hangWrites = false;
			await store(repository, record('session-2'));

			expect(notices).toEqual([WRITE_FAILED_MESSAGE]);
			expect(idsOnDisk(files)).toEqual(['session-1', 'session-2']);
		});

		it('does not touch the file when a write that was given up on finishes late', async () => {
			const {
				files,
				repository,
				scheduler
			} = buildHarness();
			await store(repository, record());
			files.hangWrites = true;
			void repository.upsert([record('session-2')]);
			const flushed = repository.flush();
			await settle();
			scheduler.run(WRITE_TIMEOUT_MS);
			await flushed;
			files.operations.length = 0;
			files.hangWrites = false;

			files.release();
			await settle();

			// The write already under way finishes without going on to remove or rename; a new write follows it.
			expect(files.operations.slice(0, 2)).toEqual([`write ${ OWN }.tmp`, `write ${ OWN }.tmp`]);
			expect(idsOnDisk(files)).toEqual(['session-1', 'session-2']);
		});

		it('does not count a write as saved when one given up on lands on its temporary file', async () => {
			const {
				files,
				repository,
				scheduler
			} = buildHarness();
			await store(repository, record());
			files.hangWrites = true;
			void repository.upsert([record('session-2')]);
			const first = repository.flush();
			await settle();
			scheduler.run(WRITE_TIMEOUT_MS);
			await first;
			files.hangWrites = false;
			const original = { ...files };
			// The old write lands between the new one's write and its rename.
			files.rename = async (from, to) => {
				Object.assign(files, original);
				files.release();
				await settle();
				return original.rename(from, to);
			};
			let onDiskWhenSaved: unknown[] = [];
			void repository.upsert([record('session-3')]).then(() => {
				onDiskWhenSaved = idsOnDisk(files);
			});

			await repository.flush();
			await settle();

			expect(onDiskWhenSaved).toEqual([
				'session-1',
				'session-2',
				'session-3'
			]);
		});

		it('writes again when a removal given up on takes the file away later', async () => {
			const {
				files,
				repository,
				scheduler
			} = buildHarness();
			await store(repository, record());
			const original = { ...files };
			let finish = (): void => undefined;
			files.remove = async (name) => {
				Object.assign(files, original);
				await new Promise<void>((resolve) => {
					finish = resolve;
				});
				return original.remove(name);
			};
			void repository.upsert([record('session-2')]);
			const first = repository.flush();
			await settle();
			scheduler.run(WRITE_TIMEOUT_MS);
			await first;
			await store(repository, record('session-3'));

			finish();
			await settle();

			expect(idsOnDisk(files)).toEqual([
				'session-1',
				'session-2',
				'session-3'
			]);
		});

		it('puts a stranded temporary file in place before writing over it', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const { files, repository } = buildHarness();
			await store(repository, record());
			const original = { ...files };
			files.rename = () => Promise.reject(new Error('rename failed'));
			void repository.upsert([record('session-2')]);
			await repository.flush();
			// The database was removed, so the temporary file is the only copy.
			const stranded = [...files.contents.keys()];
			Object.assign(files, original);
			files.failWrites = true;

			await repository.flush();

			expect(stranded).toEqual([`${ OWN }.tmp`]);
			expect(idsOnDisk(files)).toEqual(['session-1', 'session-2']);
		});

		it('writes nothing while a stranded temporary file cannot be put in place', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const { files, repository } = buildHarness();
			await store(repository, record());
			files.rename = () => Promise.reject(new Error('rename failed'));
			void repository.upsert([record('session-2')]);
			await repository.flush();
			files.operations.length = 0;

			void repository.upsert([record('session-3')]);
			await repository.flush();

			expect(files.operations).toEqual([]);
			expect(idsOnDisk(files, `${ OWN }.tmp`)).toEqual(['session-1', 'session-2']);
		});

		it('queues writes and exports in order', async () => {
			const { files, repository } = buildHarness();
			void repository.upsert([record()]);

			const exported = repository.exportData();
			void repository.upsert([record('session-2')]);
			const data = await exported;
			await repository.flush();

			expect(data.sessions.rows).toHaveLength(1);
			expect(idsOnDisk(files)).toEqual(['session-1', 'session-2']);
		});
	});

	describe('quitting', () => {
		it('makes one last write and none after it', async () => {
			const {
				files,
				repository,
				scheduler
			} = buildHarness();
			void repository.upsert([record()]);

			await repository.shutdown();
			files.operations.length = 0;
			void repository.upsert([record('session-2')]);
			await settle();
			scheduler.run(WRITE_DELAY_MS);
			await repository.flush();
			await settle();

			expect(files.operations).toEqual([]);
			expect(idsOnDisk(files)).toEqual(['session-1']);
		});

		it('cancels the write that was waiting', async () => {
			const { repository, scheduler } = buildHarness();
			void repository.upsert([record()]);
			await settle();

			await repository.shutdown();

			expect(scheduler.waiting(WRITE_DELAY_MS)).toBe(0);
		});
	});

	describe('opening this device\'s file', () => {
		it('reads what an earlier launch wrote', async () => {
			const first = buildHarness();
			await store(first.repository, record());

			const second = buildHarness({ files: first.files });

			expect(await second.repository.sessions({})).toHaveLength(1);
		});

		it('deletes a leftover temporary file when the database is there', async () => {
			const first = buildHarness();
			await store(first.repository, record());
			first.files.contents.set(`${ OWN }.tmp`, new Uint8Array([
				1,
				2,
				3
			]));

			const second = buildHarness({ files: first.files });
			await second.repository.prepare();

			expect([...second.files.contents.keys()]).toEqual([OWN]);
			expect(await second.repository.sessions({})).toHaveLength(1);
		});

		it('uses a leftover temporary file when the database is missing', async () => {
			const first = buildHarness();
			await store(first.repository, record());
			await first.files.rename(OWN, `${ OWN }.tmp`);

			const second = buildHarness({ files: first.files });

			expect(await second.repository.sessions({})).toHaveLength(1);
			expect([...second.files.contents.keys()]).toEqual([OWN]);
		});

		it('touches no file until the instance before it has finished writing', async () => {
			const first = buildHarness();
			await store(first.repository, record());
			const { files } = first;
			files.contents.set(`${ OWN }.tmp`, files.contents.get(OWN) as Uint8Array);
			files.operations.length = 0;
			let finish = (): void => undefined;
			const second = buildHarness({files,ready: () => new Promise<void>((resolve) => {
				finish = resolve;
			})});

			const prepared = second.repository.prepare();
			await settle();
			const whileWaiting = [...files.operations];
			finish();
			await prepared;

			expect(whileWaiting).toEqual([]);
			expect(files.operations).toEqual([`remove ${ OWN }.tmp`]);
		});

		it.each([['not a database', new TextEncoder().encode('This is not a database, though it is long enough to look like a file header.'.repeat(4))],['a damaged temporary file left alone', new Uint8Array(200).fill(7)]])('renames a file that is %s and starts again', async (_name, bytes) => {
			const files = fakeHistoryFiles();
			files.contents.set(OWN, bytes);
			const { notices, repository } = buildHarness({ files });

			await store(repository, record());

			expect(files.contents.get(`${ OWN }.corrupt-${ NOW }`)).toEqual(bytes);
			expect(idsOnDisk(files)).toEqual(['session-1']);
			expect(notices).toEqual([`Word Census: the session history could not be read. It was renamed to ${ OWN }.corrupt-${ NOW }, and a new history will be started.`]);
		});

		it('leaves a file from a newer version untouched and refuses everything', async () => {
			const files = fakeHistoryFiles();
			const bytes = databaseOf('CREATE TABLE later (x); PRAGMA user_version = 99');
			files.contents.set(OWN, bytes);
			const { notices, repository } = buildHarness({ files });

			const cause = `Word Census cannot use the history file ${ OWN }: it was written by a newer version of the plugin.`;
			await expect(repository.prepare()).rejects.toThrow(cause);
			await expect(repository.query('SELECT 1')).rejects.toThrow(cause);
			await expect(repository.sessions({})).rejects.toThrow(cause);
			await expect(repository.upsert([record()])).rejects.toThrow(cause);
			await expect(repository.exportData()).rejects.toThrow(cause);
			await repository.flush();

			expect(files.contents.get(OWN)).toBe(bytes);
			expect(files.operations).toEqual([]);
			expect(notices).toEqual([`${ cause } Sessions are not being recorded.`]);
		});

		it('rolls back a failed migration and leaves the file untouched', async () => {
			const first = buildHarness();
			await store(first.repository, record());
			const bytes = first.files.contents.get(OWN);
			first.files.operations.length = 0;
			const broken: Migration = (database) => {
				database.run('DELETE FROM sessions');
				throw new Error('no room');
			};

			const second = buildHarness({ files: first.files, migrations: [...MIGRATIONS, broken] });

			await expect(second.repository.prepare()).rejects.toThrow('it could not be upgraded (no room)');
			await second.repository.flush();
			expect(second.files.contents.get(OWN)).toBe(bytes);
			expect(second.files.operations).toEqual([]);
		});

		it('upgrades an older file, writes it, and keeps the version 1 views', async () => {
			const first = buildHarness();
			await store(first.repository, record());
			const added: Migration = (database) => {
				database.run('ALTER TABLE sessions ADD COLUMN mood TEXT');
			};

			const second = buildHarness({ files: first.files, migrations: [...MIGRATIONS, added] });
			await second.repository.prepare();
			await second.repository.flush();

			const database = new engine.Database(second.files.contents.get(OWN));
			expect(database.exec('PRAGMA user_version')[0]?.values[0]?.[0]).toBe(2);
			database.close();
			const [row] = await second.repository.query('SELECT * FROM v1_sessions');
			expect(row && 'mood' in row).toBe(false);
			expect(row?.id).toBe('session-1');
		});

		it('tries again after a failure to read the file', async () => {
			const first = buildHarness();
			await store(first.repository, record());
			const second = buildHarness({ files: first.files });
			second.files.failReads = true;
			await expect(second.repository.prepare()).rejects.toThrow('read failed');

			second.files.failReads = false;

			expect(await second.repository.sessions({})).toHaveLength(1);
		});
	});

	describe('reading', () => {
		it('rejects every kind of write and returns plain objects', async () => {
			const { repository } = buildHarness();
			await store(repository, record());

			for (const sql of [
				'INSERT INTO sessions (id) VALUES (\'x\')',
				'UPDATE sessions SET id = \'x\'',
				'DELETE FROM sessions',
				'DROP TABLE sessions',
				'PRAGMA query_only = OFF',
				'ATTACH DATABASE \'x\' AS other',
				'BEGIN',
				'SELECT 1; DELETE FROM sessions',
				'WITH gone AS (SELECT 1) DELETE FROM sessions'
			]) {
				await expect(repository.query(sql), sql).rejects.toThrow();
			}
			const rows = await repository.query('SELECT id, note_path FROM v1_sessions WHERE id = ?', ['session-1']);

			expect(rows).toEqual([{ id: 'session-1', note_path: 'Drafts/Chapter.md' }]);
			expect(Object.getPrototypeOf(rows[0])).toBe(Object.prototype);
		});

		it('still writes after a query', async () => {
			const { files, repository } = buildHarness();
			await store(repository, record());
			await repository.query('SELECT 1');

			await store(repository, record('session-2'));

			expect(idsOnDisk(files)).toEqual(['session-1', 'session-2']);
		});

		it('filters sessions by time, inclusively, using the last active time of one that has not ended', async () => {
			const { repository } = buildHarness();
			await store(
				repository,
				record('a', { startedAt: 100_000 }),
				record('b', { startedAt: 300_000 }),
				record('c', { endedAt: null, startedAt: 200_000 })
			);
			const ids = async (filter: Parameters<SessionRepository['sessions']>[0]) => (await repository.sessions(filter)).map((row) => row.id);

			expect(await ids({})).toEqual([
				'a',
				'c',
				'b'
			]);
			expect(await ids({ from: 260_000 })).toEqual(['c', 'b']);
			expect(await ids({ to: 260_000 })).toEqual(['a', 'c']);
			expect(await ids({ from: 261_000, to: 360_000 })).toEqual(['b']);
		});

		it('filters sessions by note path exactly', async () => {
			const { repository } = buildHarness();
			await store(
				repository,
				record('a', { path: 'One.md' }),
				record('b', { path: 'one.md' })
			);

			const rows = await repository.sessions({ path: 'One.md' });

			expect(rows.map((row) => row.id)).toEqual(['a']);
		});
	});

	describe('several devices', () => {
		/**
		 * Writes one device's history into shared files.
		 *
		 * @param files - The shared files.
		 * @param deviceId - The device.
		 * @param records - What it records.
		 */
		async function writeDevice(files: FakeHistoryFiles, deviceId: string, ...records: SessionRecord[]): Promise<void> {
			await store(buildHarness({ deviceId, files }).repository, ...records);
		}

		it('reads every device\'s file, keeping the later copy of a session held twice', async () => {
			const files = fakeHistoryFiles();
			await writeDevice(
				files,
				'device-2',
				record('shared', { deviceId: 'device-2', startedAt: 500_000 }),
				record('theirs', { deviceId: 'device-2' })
			);
			await writeDevice(
				files,
				'device-1',
				record('shared', { startedAt: 100_000 }),
				record('mine')
			);

			const { repository } = buildHarness({ files });
			const rows = await repository.query('SELECT id, device_id FROM v1_sessions ORDER BY id');
			const segments = await repository.query('SELECT COUNT(*) AS count FROM v1_segments');

			expect(rows).toEqual([
				{ device_id: 'device-1', id: 'mine' },
				{ device_id: 'device-2', id: 'shared' },
				{ device_id: 'device-2', id: 'theirs' }
			]);
			expect(segments).toEqual([{ count: 3 }]);
		});

		it('reads other devices\' files when this device has none', async () => {
			const files = fakeHistoryFiles();
			await writeDevice(
				files,
				'device-2',
				record('theirs', { deviceId: 'device-2' })
			);

			const { repository } = buildHarness({ files });

			expect(await repository.sessions({})).toHaveLength(1);
			expect(files.contents.has(OWN)).toBe(false);
		});

		it('notices when another device\'s file changes', async () => {
			const files = fakeHistoryFiles();
			await writeDevice(
				files,
				'device-2',
				record('one', { deviceId: 'device-2' })
			);
			const { repository } = buildHarness({ files });
			await repository.sessions({});

			await writeDevice(
				files,
				'device-2',
				record('two', { deviceId: 'device-2' })
			);

			expect(await repository.sessions({})).toHaveLength(2);
		});

		it('prunes, clears and ends only this device\'s sessions', async () => {
			const files = fakeHistoryFiles();
			await writeDevice(
				files,
				'device-2',
				record('theirs', { deviceId: 'device-2', endedAt: null })
			);
			const theirs = files.contents.get('history-device-2.db');
			const harness = buildHarness({ files });
			await store(harness.repository, record('mine'));

			harness.state.cutoff = NOW;
			await harness.repository.endOpenSessions(null);
			await harness.repository.prune();
			await harness.repository.clear();

			expect(files.contents.get('history-device-2.db')).toBe(theirs);
			expect(idsOnDisk(files)).toEqual([]);
			expect(await harness.repository.sessions({})).toHaveLength(1);
		});

		it('leaves out another device\'s unreadable file, untouched, with one notice', async () => {
			const files = fakeHistoryFiles();
			const bytes = new Uint8Array(200).fill(9);
			files.contents.set('history-device-3.db', bytes);
			await writeDevice(
				files,
				'device-2',
				record('theirs', { deviceId: 'device-2' })
			);
			const { notices, repository } = buildHarness({ files });

			const first = await repository.sessions({});
			await writeDevice(
				files,
				'device-2',
				record('more', { deviceId: 'device-2' })
			);
			const second = await repository.sessions({});

			expect(first).toHaveLength(1);
			expect(second).toHaveLength(2);
			expect(files.contents.get('history-device-3.db')).toBe(bytes);
			expect(notices).toEqual(['Word Census: the history file history-device-3.db from another device cannot be read and is left out.']);
		});

		it('keeps nothing of a file that fails part way, and still reads the ones after it', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const files = fakeHistoryFiles();
			files.contents.set('history-device-0.db', databaseOf(`
				CREATE TABLE v1_sessions (id TEXT, last_active_at INTEGER);
				INSERT INTO v1_sessions VALUES ('broken', 1);
				CREATE TABLE v1_segments (session_id TEXT, seq INTEGER);
			`));
			await writeDevice(
				files,
				'device-2',
				record('theirs', { deviceId: 'device-2' })
			);
			const { notices, repository } = buildHarness({ files });

			const rows = await repository.query('SELECT id FROM v1_sessions');

			expect(rows).toEqual([{ id: 'theirs' }]);
			expect(notices).toEqual(['Word Census: the history file history-device-0.db from another device cannot be read and is left out.']);
		});

		it('ignores files that are not histories', async () => {
			const files = fakeHistoryFiles();
			for (const name of [
				'data.json',
				'history-device-2.db.tmp',
				'history-device-2.db.corrupt-5',
				'main.js'
			]) {
				files.contents.set(name, new Uint8Array([1]));
			}
			const { notices, repository } = buildHarness({ files });

			expect(await repository.sessions({})).toEqual([]);
			expect(notices).toEqual([]);
		});

		it('exports the combined history', async () => {
			const files = fakeHistoryFiles();
			await writeDevice(
				files,
				'device-2',
				record('theirs', { deviceId: 'device-2', startedAt: 100_000 })
			);
			const { repository } = buildHarness({ files });
			await store(repository, record('mine', { startedAt: 200_000 }));

			const data = await repository.exportData();

			expect(data.sessions.rows.map((row) => row[0])).toEqual(['theirs', 'mine']);
			expect(data.segments.rows.map((row) => row[0])).toEqual(['theirs', 'mine']);
			const database = new engine.Database(data.database);
			expect(database.exec('SELECT COUNT(*) FROM v1_sessions')[0]?.values[0]?.[0]).toBe(2);
			database.close();
		});
	});

	describe('retention and clearing', () => {
		it('removes ended sessions older than the cutoff, with their segments', async () => {
			const harness = buildHarness();
			await store(
				harness.repository,
				record('old', { startedAt: 100_000 }),
				record('edge', { startedAt: 200_000 }),
				record('open', { endedAt: null, startedAt: 100_000 })
			);

			harness.state.cutoff = 260_000;
			const removed = await harness.repository.prune();
			await harness.repository.flush();

			expect(removed).toBe(1);
			expect(idsOnDisk(harness.files)).toEqual(['edge', 'open']);
			expect(await harness.repository.query('SELECT COUNT(*) AS count FROM v1_segments')).toEqual([{ count: 2 }]);
		});

		it('prunes as part of each write', async () => {
			const { files, repository } = buildHarness({ cutoff: 500_000 });

			await store(
				repository,
				record('old', { startedAt: 100_000 }),
				record('new', { startedAt: 600_000 })
			);

			expect(idsOnDisk(files)).toEqual(['new']);
		});

		it('writes nothing when pruning removes nothing', async () => {
			const { files, repository } = buildHarness();
			await store(repository, record());
			files.operations.length = 0;

			expect(await repository.prune()).toBe(0);
			await repository.flush();

			expect(files.operations).toEqual([]);
		});

		it('compacts the file only when rows were removed', async () => {
			const harness = buildHarness();
			const many = Array.from({ length: 200 }, (_value, index) => record(`s${ index }`));
			await store(harness.repository, ...many);
			const full = harness.files.contents.get(OWN)?.length ?? 0;

			harness.state.cutoff = NOW;
			await harness.repository.prune();
			await harness.repository.flush();

			expect(harness.files.contents.get(OWN)?.length).toBeLessThan(full / 2);
		});

		it('clears everything and writes at once', async () => {
			const { files, repository } = buildHarness();
			await store(
				repository,
				record(),
				record('session-2')
			);

			await repository.clear();

			expect(idsOnDisk(files)).toEqual([]);
		});

		it('clears everything except one session', async () => {
			const { files, repository } = buildHarness();
			await store(
				repository,
				record(),
				record('running', { endedAt: null })
			);

			await repository.clear('running');

			expect(idsOnDisk(files)).toEqual(['running']);
		});

		it('rejects when the cleared history cannot be written, and tries again', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const {
				files,
				repository,
				scheduler
			} = buildHarness();
			await store(repository, record());
			files.failWrites = true;

			await expect(repository.clear()).rejects.toThrow('has not been written');
			const afterFailure = idsOnDisk(files);
			files.failWrites = false;
			scheduler.run(WRITE_DELAY_MS);
			await settle();

			expect(afterFailure).toEqual(['session-1']);
			expect(idsOnDisk(files)).toEqual([]);
		});

		it('ends open sessions at their last active time, except the one named', async () => {
			const { repository } = buildHarness();
			await store(
				repository,
				record('lost', { endedAt: null }),
				record('running', { endedAt: null })
			);

			await repository.endOpenSessions('running');

			expect(await repository.query('SELECT id, ended_at FROM v1_sessions ORDER BY id')).toEqual([{ ended_at: T0 + 60_000, id: 'lost' },{ ended_at: null, id: 'running' }]);
		});
	});
});
