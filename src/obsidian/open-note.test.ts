/** @file Tests which tab a session's note is shown in. */
import { App, WorkspaceLeaf } from 'obsidian-test-mocks/obsidian';
import {
	afterEach,
	describe,
	expect,
	it,
	vi
} from 'vitest';
import { openNote } from './open-note';

/**
 * Builds an app whose vault holds `a.md`, with the given tabs open.
 *
 * @param tabs - The view type and note of each tab.
 * @returns The app and its tabs.
 */
async function buildApp(tabs: { file: string; type: string }[] = []) {
	const app = App.createConfigured__({ files: { 'a.md': '' } });
	const leaves: WorkspaceLeaf[] = [];
	for (const { file, type } of tabs) {
		const leaf = app.workspace.getLeaf('tab');
		await leaf.setViewState({ state: { file }, type });
		leaves.push(leaf);
	}
	return { app, leaves };
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('openNote', () => {
	it('reveals the first Markdown tab showing the note, matched on its view state', async () => {
		const { app, leaves } = await buildApp([
			{ file: 'a.md', type: 'backlink' },
			{ file: 'a.md', type: 'markdown' },
			{ file: 'a.md', type: 'markdown' }
		]);
		const reveal = vi.spyOn(app.workspace, 'revealLeaf');
		const open = vi.spyOn(WorkspaceLeaf.prototype, 'openFile');

		await openNote(app.asOriginalType__(), 'a.md');

		expect(reveal).toHaveBeenCalledExactlyOnceWith(leaves[1]);
		expect(app.workspace.activeLeaf).toBe(leaves[1]);
		expect(open).not.toHaveBeenCalled();
	});

	it('opens the note in a new tab when no tab shows it', async () => {
		const { app } = await buildApp([{ file: 'b.md', type: 'markdown' }]);
		const getLeaf = vi.spyOn(app.workspace, 'getLeaf');
		const open = vi.spyOn(WorkspaceLeaf.prototype, 'openFile');

		await openNote(app.asOriginalType__(), 'a.md');

		expect(getLeaf).toHaveBeenCalledExactlyOnceWith('tab');
		expect(open.mock.calls.map(([file]) => file.path)).toEqual(['a.md']);
	});

	it('does nothing for a note that no longer exists', async () => {
		const { app } = await buildApp();
		const getLeaf = vi.spyOn(app.workspace, 'getLeaf');

		await openNote(app.asOriginalType__(), 'gone.md');

		expect(getLeaf).not.toHaveBeenCalled();
	});
});