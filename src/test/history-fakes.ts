/**
 * @file Test support for the history: files held in memory and a scheduler that
 * tests drive.
 */

import type { FakeHistoryFiles, FakeScheduler } from './test-types';

/**
 * Creates history files held in memory. Writes can be made to fail or to hang,
 * and reads to fail. A rename onto an existing file is refused, as the vault
 * adapter refuses it.
 *
 * @returns The files.
 */
export function fakeHistoryFiles(): FakeHistoryFiles {
	const contents = new Map<string, Uint8Array>();
	const versions = new Map<string, number>();
	const held: (() => void)[] = [];
	let changes = 0;
	const touch = (name: string): void => {
		changes += 1;
		versions.set(name, changes);
	};
	const get = (name: string): Uint8Array => {
		const data = contents.get(name);
		if (data === undefined) {
			throw new Error(`${ name } does not exist`);
		}
		return data;
	};
	const files: FakeHistoryFiles = {
		contents,
		exists: (name) => Promise.resolve(contents.has(name)),
		failReads: false,
		failWrites: false,
		hangWrites: false,
		list: () => Promise.resolve([...contents.keys()]),
		operations: [],
		read: async (name) => {
			await Promise.resolve();
			if (files.failReads) {
				throw new Error('read failed');
			}
			return get(name);
		},
		release: () => {
			for (const finish of held.splice(0)) {
				finish();
			}
		},
		remove: async (name) => {
			await Promise.resolve();
			get(name);
			files.operations.push(`remove ${ name }`);
			contents.delete(name);
		},
		rename: async (from, to) => {
			await Promise.resolve();
			const data = get(from);
			if (contents.has(to)) {
				throw new Error('Destination file already exists!');
			}
			files.operations.push(`rename ${ from } ${ to }`);
			contents.delete(from);
			contents.set(to, data);
			touch(to);
		},
		stamp: (name) => Promise.resolve(String(versions.get(name) ?? 0)),
		write: async (name, data) => {
			if (files.hangWrites) {
				await new Promise<void>((resolve) => held.push(resolve));
			}
			if (files.failWrites) {
				throw new Error('disk full');
			}
			files.operations.push(`write ${ name }`);
			contents.set(name, data);
			touch(name);
		}
	};
	return files;
}

/**
 * Creates a scheduler whose delayed work runs only when a test says so.
 *
 * @returns The scheduler.
 */
export function fakeScheduler(): FakeScheduler {
	const tasks = new Set<{ delayMs: number; handler: () => void }>();
	return {
		run: (delayMs) => {
			for (const task of [...tasks]) {
				if (task.delayMs === delayMs) {
					tasks.delete(task);
					task.handler();
				}
			}
		},
		schedule: (handler, delayMs) => {
			const task = { delayMs, handler };
			tasks.add(task);
			return () => {
				tasks.delete(task);
			};
		},
		waiting: (delayMs) => [...tasks].filter((task) => task.delayMs === delayMs).length
	};
}
