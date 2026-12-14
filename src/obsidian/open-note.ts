/** @file Adapter that shows a note without replacing the one in the current tab. */
import type { App, WorkspaceLeaf } from 'obsidian';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Activates the tab already showing the note at `path`, or opens the note in a
 * new tab. A background tab that has not loaded yet counts as showing it, so
 * tabs are matched on their view state.
 *
 * @param app - The Obsidian application instance.
 * @param path - The note's vault path.
 */
export async function openNote(app: App, path: string): Promise<void> {
	const { workspace } = app;
	const open: WorkspaceLeaf[] = [];
	workspace.iterateAllLeaves((leaf) => {
		const { state, type } = leaf.getViewState();
		if (type === 'markdown' && state?.file === path) {
			open.push(leaf);
		}
	});

	const existing = open[0];
	if (existing !== undefined) {
		workspace.setActiveLeaf(existing, { focus: true });
		await workspace.revealLeaf(existing);
		return;
	}
	const file = app.vault.getFileByPath(path);
	if (file !== null) {
		await workspace.getLeaf('tab').openFile(file);
	}
}
