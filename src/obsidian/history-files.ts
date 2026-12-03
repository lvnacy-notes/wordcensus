/** @file The history files in the plugin's folder, through the vault adapter. */

import { normalizePath, type Plugin } from 'obsidian';
import type { HistoryFiles } from '../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Gives the repository the files of the plugin's folder.
 *
 * @param plugin - The plugin whose folder holds the files.
 * @returns The files, each named without the folder.
 */
export function buildHistoryFiles(plugin: Plugin): HistoryFiles {
	const { adapter, configDir } = plugin.app.vault;
	const folder = plugin.manifest.dir ?? `${ configDir }/plugins/${ plugin.manifest.id }`;
	const path = (name: string): string => normalizePath(`${ folder }/${ name }`);

	return {
		exists: (name) => adapter.exists(path(name)),
		list: async () => {
			const { files } = await adapter.list(normalizePath(folder));
			return files.map((file) => file.slice(file.lastIndexOf('/') + 1));
		},
		read: async (name) => new Uint8Array(await adapter.readBinary(path(name))),
		remove: (name) => adapter.remove(path(name)),
		rename: (from, to) => adapter.rename(path(from), path(to)),
		stamp: async (name) => {
			const stat = await adapter.stat(path(name));
			return `${ stat?.mtime ?? 0 }:${ stat?.size ?? 0 }`;
		},
		// A copy, so that the buffer is exactly as long as the data.
		write: (name, data) => adapter.writeBinary(path(name), new Uint8Array(data).buffer)
	};
}
