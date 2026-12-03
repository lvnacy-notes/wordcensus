/** @file The vault as an export writes to it. */

import { normalizePath, type App } from 'obsidian';
import type { ExportVault } from '../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Gives the export controller the vault.
 *
 * @param app - The Obsidian application instance.
 * @returns The vault's folders and files.
 */
export function buildExportVault(app: App): ExportVault {
	const { vault } = app;

	return {
		createFolder: async (path) => {
			await vault.createFolder(normalizePath(path));
		},
		exists: (path) => vault.adapter.exists(normalizePath(path)),
		folders: () => vault.getAllFolders(true)
			.map((folder) => folder.path)
			.sort((first, second) => first.localeCompare(second)),
		write: (path, data) => typeof data === 'string'
			? vault.adapter.write(normalizePath(path), data)
			: vault.adapter.writeBinary(normalizePath(path), new Uint8Array(data).buffer)
	};
}
