/** @file Tests writing an export, against a vault and history held in memory. */
import {
	describe,
	expect,
	it,
	vi
} from 'vitest';
import { createExportController } from './export-controller';
import { createStore } from '../settings/store';
import { fakePersistence, fakeRepository } from '../test/fakes';
import type { ExportRequest, WordCensusSettings } from '../types';

const NOW = Date.UTC(
	2026,
	5,
	15,
	12
);

const ALL = {
	segments: true,
	sessions: true,
	sqlite: true
};

/**
 * A request with every file chosen, with the given fields changed.
 *
 * @param change - The fields to differ.
 * @returns The request.
 */
function request(change: Partial<ExportRequest> = {}): ExportRequest {
	return {
		files: { ...ALL },
		folder: '',
		name: 'history',
		...change
	};
}

/**
 * Creates the controller.
 *
 * @param settings - Saved settings to start with.
 * @returns The controller and everything around it.
 */
async function buildHarness(settings: Partial<WordCensusSettings> = {}) {
	const written = new Map<string, string | Uint8Array>();
	const folders = new Set<string>();
	const created: string[] = [];
	const notices: string[] = [];
	const state = { failAt: '' };
	const store = createStore(fakePersistence(settings).persistence, () => NOW);
	await store.load();
	const repository = fakeRepository();
	repository.exported = {
		database: new Uint8Array([9]),
		segments: { columns: ['session_id'], rows: [['g']] },
		sessions: { columns: ['id'], rows: [['s']] }
	};
	const controller = createExportController({
		notify: (message) => notices.push(message),
		now: () => NOW,
		repository,
		store,
		vault: {
			createFolder: (path) => {
				created.push(path);
				folders.add(path);
				return Promise.resolve();
			},
			exists: (path) => Promise.resolve(written.has(path) || folders.has(path)),
			folders: () => ['/', ...folders],
			write: (path, data) => {
				if (path === state.failAt) {
					return Promise.reject(new Error('disk full'));
				}
				written.set(path, data);
				return Promise.resolve();
			}
		}
	});
	return {
		controller,
		created,
		folders,
		notices,
		repository,
		state,
		store,
		written
	};
}

describe('createExportController', () => {
	describe('defaults', () => {
		it('starts at the root with today\'s name and no files', async () => {
			const { controller } = await buildHarness();

			expect(await controller.defaults()).toEqual({
				files: {
					segments: false,
					sessions: false,
					sqlite: false
				},
				folder: '',
				name: 'wordcensus-history-2026-06-15'
			});
		});

		it('starts with the last folder and files', async () => {
			const { controller, folders } = await buildHarness({ lastExportFiles: ALL, lastExportFolder: 'Exports' });
			folders.add('Exports');

			expect(await controller.defaults()).toMatchObject({ files: ALL, folder: 'Exports' });
		});

		it('falls back to the root when the last folder is gone', async () => {
			const { controller } = await buildHarness({ lastExportFolder: 'Gone' });

			expect((await controller.defaults()).folder).toBe('');
		});

		it('lists the root once, as blank', async () => {
			const { controller, folders } = await buildHarness();
			folders.add('Exports');

			expect(controller.folders()).toEqual(['', 'Exports']);
		});
	});

	describe('submit', () => {
		it('writes each chosen file, says where, and remembers the date and choices', async () => {
			const {
				controller,
				notices,
				repository,
				store,
				written
			} = await buildHarness();

			expect(await controller.submit(request())).toBeNull();

			expect([...written]).toEqual([
				['history.sqlite', new Uint8Array([9])],
				['history-sessions.csv', 'id\r\ns\r\n'],
				['history-segments.csv', 'session_id\r\ng\r\n']
			]);
			expect(repository.calls).toEqual(['exportData']);
			expect(notices).toEqual(['Word Census: exported to the vault root: history.sqlite, history-sessions.csv, history-segments.csv.']);
			expect(store.settings).toMatchObject({
				lastExportedAt: NOW,
				lastExportFiles: ALL,
				lastExportFolder: ''
			});
		});

		it('writes only the files chosen', async () => {
			const { controller, written } = await buildHarness();

			await controller.submit(request({ files: {
				segments: false,
				sessions: true,
				sqlite: false
			} }));

			expect([...written.keys()]).toEqual(['history-sessions.csv']);
		});

		it('creates a new folder, and those above it, as the export proceeds', async () => {
			const {
				controller,
				created,
				store,
				written
			} = await buildHarness();

			await controller.submit(request({ folder: '/Exports/2026/' }));

			expect(created).toEqual(['Exports', 'Exports/2026']);
			expect(written.has('Exports/2026/history.sqlite')).toBe(true);
			expect(store.settings.lastExportFolder).toBe('Exports/2026');
		});

		it.each([
			['a bad name', { name: 'a/b' }],
			['a bad folder', { folder: '../out' }],
			['no files', { files: {
				segments: false,
				sessions: false,
				sqlite: false
			} }]
		])('refuses %s without creating anything', async (_case, change) => {
			const {
				controller,
				created,
				repository,
				written
			} = await buildHarness();

			const refusal = await controller.submit(request({ folder: 'New', ...change }));

			expect(refusal).not.toBeNull();
			expect(created).toEqual([]);
			expect(written.size).toBe(0);
			expect(repository.calls).toEqual([]);
		});

		it('refuses a name any chosen file already has, listing the clashes', async () => {
			const {
				controller,
				store,
				written
			} = await buildHarness();
			written.set('history.sqlite', 'old');
			written.set('history-segments.csv', 'old');

			const refusal = await controller.submit(request());

			expect(refusal).toBe('Already exists: history.sqlite, history-segments.csv. Choose a different name.');
			expect(written.size).toBe(2);
			expect(written.get('history.sqlite')).toBe('old');
			expect(store.settings.lastExportedAt).toBeNull();
		});

		it('allows a name taken only by a file that is not chosen', async () => {
			const { controller, written } = await buildHarness();
			written.set('history.sqlite', 'old');

			const refusal = await controller.submit(request({ files: {
				segments: false,
				sessions: true,
				sqlite: false
			} }));

			expect(refusal).toBeNull();
			expect(written.get('history.sqlite')).toBe('old');
		});

		it('names a failed file and leaves the last export date as it was', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const {
				controller,
				notices,
				state,
				store
			} = await buildHarness({ lastExportedAt: 5 });
			state.failAt = 'history-sessions.csv';

			expect(await controller.submit(request())).toBeNull();

			expect(notices).toEqual(['Word Census: the export failed at history-sessions.csv: disk full Written before the failure: history.sqlite.']);
			expect(store.settings.lastExportedAt).toBe(5);
		});

		it('says why when the history cannot be read', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const {
				controller,
				notices,
				repository,
				written
			} = await buildHarness();
			repository.failure = new Error('written by a newer version.');

			await controller.submit(request());

			expect(notices).toEqual(['Word Census: the export failed at the history: written by a newer version.']);
			expect(written.size).toBe(0);
		});
	});
});
