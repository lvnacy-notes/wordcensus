/** @file Tests which tab a session's note is shown in. */
import type { App } from 'obsidian';
import {
	describe,
	expect,
	it
} from 'vitest';
import { openNote } from './open-note';

/**
 * Builds a workspace with the given tabs and a vault holding `a.md`.
 *
 * @param states - The view state of each open tab.
 * @returns The app and the actions taken on it.
 */
function buildApp(states: { state?: Record<string, unknown>; type: string }[]) {
	const actions: string[] = [];
	const leaves = states.map((state, index) => ({ getViewState: () => state, index }));
	const app = {vault: { getFileByPath: (path: string) => path === 'a.md' ? { path } : null },workspace: {
		getLeaf: (kind: string) => ({ openFile: (file: { path: string }) => {
			actions.push(`open ${ file.path } in ${ kind }`);
			return Promise.resolve();
		} }),
		iterateAllLeaves: (callback: (leaf: typeof leaves[number]) => void) => leaves.forEach(callback),
		revealLeaf: (leaf: typeof leaves[number]) => {
			actions.push(`reveal ${ leaf.index }`);
			return Promise.resolve();
		},
		setActiveLeaf: (leaf: typeof leaves[number]) => actions.push(`activate ${ leaf.index }`)
	}} as unknown as App;
	return { actions, app };
}

describe('openNote', () => {
	it('activates the first Markdown tab showing the note, matched on its view state', async () => {
		const { actions, app } = buildApp([
			{ state: { file: 'a.md' }, type: 'backlink' },
			{ state: { file: 'a.md' }, type: 'markdown' },
			{ state: { file: 'a.md' }, type: 'markdown' }
		]);

		await openNote(app, 'a.md');

		expect(actions).toEqual(['activate 1', 'reveal 1']);
	});

	it('opens the note in a new tab when no tab shows it', async () => {
		const { actions, app } = buildApp([{ state: { file: 'b.md' }, type: 'markdown' }]);

		await openNote(app, 'a.md');

		expect(actions).toEqual(['open a.md in tab']);
	});

	it('does nothing for a note that no longer exists', async () => {
		const { actions, app } = buildApp([]);

		await openNote(app, 'gone.md');

		expect(actions).toEqual([]);
	});
});
