/**
 * @file Writes the files of a history export and remembers the choices made.
 * The vault, the history, the clock and notices are passed in; it imports
 * nothing from Obsidian.
 */

import {
	buildCsv,
	checkExportFolder,
	checkExportName,
	defaultExportName,
	exportFileNames,
	normalizeExportFolder
} from './export';
import type {
	ExportController,
	ExportControllerDeps,
	ExportData,
	ExportFiles,
	ExportRequest
} from '../types';

/******************************************************************************
 * Interfaces and Types
******************************************************************************/

/** One file an export writes. */
interface ExportTarget { kind: keyof ExportFiles; path: string; }

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Joins a folder and a file name.
 *
 * @param folder - The folder, blank for the vault root.
 * @param name - The file's name.
 * @returns The path from the vault root.
 */
function join(folder: string, name: string): string {
	return folder === '' ? name : `${ folder }/${ name }`;
}

/**
 * Gets the contents of one export file.
 *
 * @param kind - The file chosen.
 * @param data - The history.
 * @returns A database for `sqlite`, CSV text otherwise.
 */
function contents(kind: keyof ExportFiles, data: ExportData): string | Uint8Array {
	return kind === 'sqlite' ? data.database : buildCsv(data[kind]);
}

/**
 * Creates the export controller.
 *
 * @param deps - The vault, history, settings store, clock and notices.
 * @returns The controller.
 */
export function createExportController(deps: ExportControllerDeps): ExportController {
	const {
		repository,
		store,
		vault
	} = deps;

	/** Creates a folder and any folder above it that is missing. */
	const createFolder = async (folder: string): Promise<void> => {
		const parts = folder === '' ? [] : folder.split('/');
		for (let depth = 1; depth <= parts.length; depth++) {
			const path = parts.slice(0, depth).join('/');
			if (!await vault.exists(path)) {
				await vault.createFolder(path);
			}
		}
	};

	/** Lists the paths that already hold a file. */
	const clashing = async (paths: readonly string[]): Promise<string[]> => {
		const found: string[] = [];
		for (const path of paths) {
			if (await vault.exists(path)) {
				found.push(path);
			}
		}
		return found;
	};

	/** Writes each file, saving the date only when every one is written. */
	const write = async (folder: string, files: readonly ExportTarget[]): Promise<void> => {
		const done: string[] = [];
		let current = 'the history';
		try {
			const data = await repository.exportData();
			current = `the folder ${ folder }`;
			await createFolder(folder);
			for (const { kind, path } of files) {
				current = path;
				// Never overwrite, even a file that has appeared since the check.
				if (await vault.exists(path)) {
					throw new Error('A file with that name already exists.');
				}
				await vault.write(path, contents(kind, data));
				done.push(path);
			}
		} catch (error) {
			console.error('Word Census: the export failed', error);
			const written = done.length > 0 ? ` Written before the failure: ${ done.join(', ') }.` : '';
			deps.notify(`Word Census: the export failed at ${ current }: ${ error instanceof Error ? error.message : String(error) }${ written }`);
			return;
		}
		deps.notify(`Word Census: exported to ${ folder === '' ? 'the vault root' : folder }: ${ done.join(', ') }.`);
		await store.updateSettings({ lastExportedAt: deps.now() });
	};

	return {
		/** The choices the dialog starts with: the last folder if it still exists, today's name and the last files. */
		async defaults(): Promise<ExportRequest> {
			const { lastExportFiles, lastExportFolder } = store.settings;
			const exists = lastExportFolder !== '' && await vault.exists(lastExportFolder);
			return {
				files: { ...lastExportFiles },
				folder: exists ? lastExportFolder : '',
				name: defaultExportName(deps.now())
			};
		},
		/** The folders that can be chosen, the vault root first. */
		folders: () => ['', ...vault.folders().filter((folder) => folder !== '' && folder !== '/')],
		/** Checks a request and, when it is acceptable, starts the export. */
		async submit(request: ExportRequest): Promise<string | null> {
			const folder = normalizeExportFolder(request.folder);
			const rejection = checkExportName(request.name) ?? checkExportFolder(folder);
			if (rejection !== null) {
				return rejection;
			}
			const files = exportFileNames(request.name, request.files)
				.map(({ kind, name }) => ({ kind, path: join(folder, name) }));
			if (files.length === 0) {
				return 'Choose at least one file.';
			}
			const clashes = await clashing(files.map(({ path }) => path));
			if (clashes.length > 0) {
				return `Already exists: ${ clashes.join(', ') }. Choose a different name.`;
			}
			await store.updateSettings({ lastExportFiles: { ...request.files }, lastExportFolder: folder });
			await write(folder, files);
			return null;
		}
	};
}
