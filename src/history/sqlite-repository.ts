/**
 * @file The history repository over SQLite. Each device has its own file, held
 * in memory and written whole; every device's file is read. Writes, pruning,
 * clearing and reads run one at a time. The engine, the files, the clock and
 * scheduling are passed in.
 */

import {
	deleteSessions,
	readView,
	runReadOnly,
	selectRows,
	sessionsQuery,
	writeSession
} from './database-rows';
import { addHistory, emptyHistory } from './history-sources';
import { checkReadOnlySql } from './query-guard';
import {
	MIGRATIONS,
	schemaVersion,
	upgradeSchema
} from './schema';
import type {
	ExportData,
	QueryRow,
	RepositoryDeps,
	SessionRecord,
	SessionRepository,
	SqlValue
} from '../types';
import type { Database } from 'sql.js';

/******************************************************************************
 * Interfaces and Types
******************************************************************************/

/** Tells a queued task whether it has been given up on. */
interface Ticket { expired: boolean; }

/** Someone waiting for a change to be on disk. */
interface Waiter { resolve: () => void; revision: number; }

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** How long after a change the file is written, in milliseconds. */
export const WRITE_DELAY_MS = 2000;

/** How long a queued task may take before it is treated as failed, in milliseconds. */
export const WRITE_TIMEOUT_MS = 15_000;

/** The notice shown when the history cannot be written. */
export const WRITE_FAILED_MESSAGE = 'Word Census: failed to save the session history. It will be tried again at the next save.';

/** A history file of any device. */
const HISTORY_FILE = /^history-.+\.db$/;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Creates the repository. Nothing is read, and the engine is not loaded, until
 * it is first needed.
 *
 * @param deps - The engine, files, device id, retention cutoff, clock, scheduling and notices.
 * @returns The repository.
 */
export function createSqliteRepository(deps: RepositoryDeps): SessionRepository {
	const { files } = deps;
	const migrations = deps.migrations ?? MIGRATIONS;
	const file = `history-${ deps.deviceId }.db`;
	const temporary = `${ file }.tmp`;
	const reported = new Set<string>();
	const waiters: Waiter[] = [];
	let own: Database | null = null;
	let opening: Promise<void> | null = null;
	let unusable: Error | null = null;
	let combined: { database: Database; key: string } | null = null;
	let cancelWrite: (() => void) | null = null;
	let closed = false;
	let revision = 0;
	let written = 0;
	/** How many changes to this device's files have finished after their task was given up on. */
	let lateChanges = 0;
	// Set once writing exists, which is after the changes that lead back to it.
	let writeAgain = (): void => undefined;
	let tail: Promise<unknown> = Promise.resolve();

	/** Runs a task, rejecting it if it has not finished in time. */
	const limited = <T>(task: (ticket: Ticket) => Promise<T>): Promise<T> => new Promise<T>((resolve, reject) => {
		const ticket: Ticket = { expired: false };
		const cancel = deps.schedule(() => {
			ticket.expired = true;
			reject(new Error('The session history took too long to respond.'));
		}, WRITE_TIMEOUT_MS);
		task(ticket).then(resolve, reject).finally(cancel);
	});

	/** Runs a task after every task queued before it. */
	const enqueue = <T>(task: (ticket: Ticket) => Promise<T>): Promise<T> => {
		const result = tail.then(() => limited(task));
		tail = result.catch(() => undefined);
		return result;
	};

	/** Deletes this device's sessions that have passed the retention period. */
	const pruneRows = (database: Database): number => {
		const removed = deleteSessions(
			database,
			'device_id = ? AND ended_at IS NOT NULL AND ended_at < ?',
			[deps.deviceId, deps.cutoff()]
		);
		if (removed > 0) {
			database.run('VACUUM');
		}
		return removed;
	};

	/** Notes what is on disk and releases whoever was waiting for it. */
	const settle = (onDisk: number): void => {
		written = onDisk;
		for (const waiter of waiters.splice(0)) {
			if (waiter.revision <= written) {
				waiter.resolve();
			} else {
				waiters.push(waiter);
			}
		}
	};

	/**
	 * Makes one change to this device's files. One that finishes after its task
	 * was given up on may have undone a later write, so the file is written again.
	 */
	const alter = async (ticket: Ticket, change: () => Promise<void>): Promise<void> => {
		try {
			await change();
		} finally {
			if (ticket.expired) {
				lateChanges += 1;
				writeAgain();
			}
		}
	};

	/** Writes the file if it has changed: to a temporary file, which then replaces it. */
	const writeFile = async (ticket: Ticket): Promise<void> => {
		if (own === null || revision === written) {
			return;
		}
		const lateBefore = lateChanges;
		// Without the database file, the temporary file is the only copy, so it is not written over.
		if (!await files.exists(file) && await files.exists(temporary)) {
			await alter(ticket, () => files.rename(temporary, file));
		}
		if (ticket.expired) {
			return;
		}
		pruneRows(own);
		const target = revision;
		const data = own.export();
		await alter(ticket, () => files.write(temporary, data));
		if (ticket.expired) {
			return;
		}
		// A file cannot be renamed onto an existing one.
		if (await files.exists(file)) {
			await alter(ticket, () => files.remove(file));
		}
		if (ticket.expired) {
			return;
		}
		await alter(ticket, () => files.rename(temporary, file));
		// A change that landed late during this write may have replaced what it wrote.
		if (!ticket.expired && lateChanges === lateBefore) {
			settle(target);
		}
	};

	/** Queues a write and reports its failure. */
	const queueWrite = (): Promise<void> => {
		cancelWrite?.();
		cancelWrite = null;
		return enqueue(writeFile).catch((error: unknown) => {
			console.error('Word Census: failed to save the session history', error);
			deps.notify(WRITE_FAILED_MESSAGE);
		});
	};

	/** Schedules a write, unless one is already due. */
	const writeLater = (): void => {
		if (!closed) {
			cancelWrite ??= deps.schedule(() => {
				cancelWrite = null;
				void queueWrite();
			}, WRITE_DELAY_MS);
		}
	};

	/** Notes a change and schedules its write. */
	const changed = (): void => {
		revision += 1;
		writeLater();
	};
	writeAgain = () => {
		revision += 1;
		if (!closed) {
			void queueWrite();
		}
	};

	/** Marks this device's file as unusable for the rest of the session of Obsidian. */
	const refuse = (cause: string): Error => {
		unusable = new Error(`Word Census cannot use the history file ${ file }: ${ cause }`);
		deps.notify(`${ unusable.message } Sessions are not being recorded.`);
		return unusable;
	};

	/** Opens a database from bytes, or gives null when they are not a readable one. */
	const readDatabase = async (data: Uint8Array): Promise<Database | null> => {
		const engine = await deps.loadEngine();
		const database = new engine.Database(data);
		try {
			if (database.exec('PRAGMA quick_check')[0]?.values[0]?.[0] === 'ok') {
				return database;
			}
		} catch (error) {
			console.error('Word Census: a history file cannot be read', error);
		}
		database.close();
		return null;
	};

	/** Brings an opened database to the current schema, or refuses it. */
	const adopt = (database: Database): Database => {
		if (schemaVersion(database) > migrations.length) {
			database.close();
			throw refuse('it was written by a newer version of the plugin.');
		}
		try {
			if (upgradeSchema(database, migrations)) {
				changed();
			}
		} catch (error) {
			database.close();
			throw refuse(`it could not be upgraded (${ error instanceof Error ? error.message : String(error) }).`);
		}
		return database;
	};

	/** Settles a leftover temporary file, then opens this device's file if there is one. */
	const openFile = async (): Promise<void> => {
		await deps.ready?.();
		if (await files.exists(temporary)) {
			if (await files.exists(file)) {
				await files.remove(temporary);
			} else {
				await files.rename(temporary, file);
			}
		}
		if (!await files.exists(file)) {
			return;
		}
		const database = await readDatabase(await files.read(file));
		if (database === null) {
			const renamed = `${ file }.corrupt-${ deps.now() }`;
			await files.rename(file, renamed);
			deps.notify(`Word Census: the session history could not be read. It was renamed to ${ renamed }, and a new history will be started.`);
			return;
		}
		own = adopt(database);
	};

	/** Opens this device's file once. A failure to read it is tried again; a refusal stands. */
	const open = (): Promise<void> => {
		opening ??= openFile().catch((error: unknown) => {
			if (unusable === null) {
				opening = null;
			}
			throw error;
		});
		return opening;
	};

	/** Runs a task on the queue once this device's file is open. */
	const withFile = <T>(task: () => T | Promise<T>): Promise<T> => enqueue(async () => {
		await open();
		return task();
	});

	/** Gets this device's database, starting an empty one if there is none. */
	const ownDatabase = async (): Promise<Database> => {
		const engine = await deps.loadEngine();
		own ??= emptyHistory(engine, migrations);
		return own;
	};

	/** Names the history files of other devices. */
	const otherFiles = async (): Promise<string[]> => (await files.list())
		.filter((name) => HISTORY_FILE.test(name) && name !== file)
		.sort();

	/** Adds another device's file to a database, leaving it out with one notice if it cannot be read. */
	const addFile = async (target: Database, name: string): Promise<void> => {
		let source: Database | null = null;
		try {
			source = await readDatabase(await files.read(name));
			if (source === null) {
				throw new Error('Not a readable database.');
			}
			addHistory(target, source);
		} catch (error) {
			console.error(`Word Census: left out the history file ${ name }`, error);
			if (!reported.has(name)) {
				reported.add(name);
				deps.notify(`Word Census: the history file ${ name } from another device cannot be read and is left out.`);
			}
		} finally {
			source?.close();
		}
	};

	/**
	 * Gets the database to read: this device's own when it is the only file, a
	 * combination of all of them otherwise, or null when there are none.
	 */
	const readable = async (): Promise<Database | null> => {
		const others = await otherFiles();
		if (others.length === 0) {
			return own;
		}
		const stamps: string[] = [];
		for (const name of others) {
			stamps.push(`${ name }:${ await files.stamp(name) }`);
		}
		const key = [revision, ...stamps].join('|');
		if (combined?.key !== key) {
			const database = emptyHistory(await deps.loadEngine(), migrations);
			if (own !== null) {
				addHistory(database, own);
			}
			for (const name of others) {
				await addFile(database, name);
			}
			combined?.database.close();
			combined = { database, key };
		}
		return combined.database;
	};

	return {
		/** Deletes this device's sessions and writes. Rejects when the file could not be written. */
		async clear(exceptId?: string): Promise<void> {
			const cleared = await withFile(() => {
				if (own === null) {
					return revision;
				}
				const removed = deleteSessions(
					own,
					'id IS NOT ?',
					[exceptId ?? null]
				);
				if (removed > 0) {
					own.run('VACUUM');
					changed();
				}
				return revision;
			});
			await queueWrite();
			if (written < cleared) {
				writeLater();
				throw new Error('The cleared session history has not been written.');
			}
		},
		/** Ends this device's sessions that have no end. */
		endOpenSessions: (exceptId) => withFile(() => {
			if (own === null) {
				return;
			}
			own.run('UPDATE sessions SET ended_at = last_active_at WHERE ended_at IS NULL AND id IS NOT ?', [exceptId]);
			if (own.getRowsModified() > 0) {
				changed();
			}
		}),
		/** Gets a copy of the whole history and the rows of its views. */
		async exportData(): Promise<ExportData> {
			// Both are queued before anything is awaited, so no later change comes between.
			const flushed = closed ? Promise.resolve() : queueWrite();
			const copied = withFile(async () => {
				const held = await readable();
				const database = held ?? emptyHistory(await deps.loadEngine(), migrations);
				const data: ExportData = {
					segments: readView(database, 'SELECT v1_segments.* FROM v1_segments JOIN v1_sessions ON v1_sessions.id = v1_segments.session_id ORDER BY v1_sessions.started_at, session_id, seq'),
					sessions: readView(database, 'SELECT * FROM v1_sessions ORDER BY started_at, id'),
					database: database.export()
				};
				if (held === null) {
					database.close();
				}
				return data;
			});
			const [, data] = await Promise.all([flushed, copied]);
			return data;
		},
		/** Writes anything pending now. */
		flush: () => closed ? Promise.resolve() : queueWrite(),
		/** Opens this device's file. */
		prepare: () => withFile(() => undefined),
		/** Deletes expired sessions. */
		prune: () => withFile(() => {
			const removed = own === null ? 0 : pruneRows(own);
			if (removed > 0) {
				changed();
			}
			return removed;
		}),
		/** Runs one read statement over the history. */
		async query(sql: string, params: SqlValue[] = []): Promise<QueryRow[]> {
			const rejection = checkReadOnlySql(sql);
			if (rejection !== null) {
				throw new Error(rejection);
			}
			return await withFile(async () => {
				const database = await readable();
				return database === null
					? []
					: runReadOnly(
						database,
						sql,
						params
					);
			});
		},
		/** Gets the sessions a filter selects. */
		sessions: (filter) => withFile(async () => {
			const database = await readable();
			if (database === null) {
				return [];
			}
			const { params, sql } = sessionsQuery(filter);
			return selectRows(
				database,
				sql,
				params
			);
		}),
		/** Makes the last write. */
		shutdown(): Promise<void> {
			closed = true;
			return queueWrite();
		},
		/** Adds or replaces sessions. */
		async upsert(records: readonly SessionRecord[]): Promise<void> {
			const applied = await withFile(async () => {
				const database = await ownDatabase();
				for (const { segments, session } of records) {
					const ended = selectRows(
						database,
						'SELECT 1 FROM sessions WHERE id = ? AND ended_at IS NOT NULL',
						[session.id]
					);
					// A session that has ended is final.
					if (ended.length === 0) {
						writeSession(
							database,
							session,
							segments
						);
						changed();
					}
				}
				return revision;
			});
			if (applied > written) {
				await new Promise<void>((resolve) => {
					waiters.push({ resolve, revision: applied });
				});
			}
		},
		/** Tells whether this device's file has not been refused. */
		usable: () => unusable === null
	};
}
