/** @file Vault path helpers. Imports nothing from Obsidian. */

/**
 * Gets a note's name as Obsidian shows it: the file name without its folders
 * or `.md`.
 *
 * @param path - The note's vault path.
 * @returns The note's title.
 */
export function fileTitle(path: string): string {
	const fileName = path.split('/').pop() ?? path;
	return fileName.replace(/\.md$/, '');
}

/**
 * Tells whether `path` is `parent` itself or is inside that folder.
 *
 * @param path - The path to test.
 * @param parent - The note or folder path.
 * @returns `true` when `path` is `parent` or inside it.
 */
export function isWithin(path: string, parent: string): boolean {
	return path === parent || path.startsWith(`${ parent }/`);
}
