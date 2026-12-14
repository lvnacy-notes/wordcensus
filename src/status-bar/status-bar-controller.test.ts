/** @file Tests how the status bar item follows the active note. */
import {
	describe,
	expect,
	it
} from 'vitest';
import { createStatusBarController } from './status-bar-controller';
import { createStore } from '../settings/store';
import { buildNoteInfo, fakePersistence } from '../test/fakes';
import type {
	BlockSettings,
	NoteInfo,
	StatusBarDisplay
} from '../types';

const NOTE: NoteInfo = buildNoteInfo('a.md', 7);

/**
 * Creates a controller over a note and settings the test drives.
 *
 * @param initial - The saved data.
 * @returns The controller and its controls.
 */
async function buildHarness(initial: unknown = undefined) {
	const { persistence } = fakePersistence(initial);
	const store = createStore(persistence, () => 0);
	await store.load();
	const shown: (string | null)[] = [];
	const display: StatusBarDisplay = { hide: () => {
		shown.push(null);
	}, show: (text) => {
		shown.push(text);
	} };
	let note: NoteInfo | null = NOTE;
	let blockSettings: BlockSettings = {};
	let changed: () => void = () => undefined;
	let watching = 0;
	const controller = createStatusBarController({
		display,
		// Like the real read, this gives the saved settings with the note's block settings over them.
		readNote: () => Promise.resolve(note === null
			? null
			: { ...note, settings: { ...store.settings, ...blockSettings } }),
		store,
		// Like the real watcher, this also tells the controller when a setting changes.
		watchNotes: (handler) => {
			changed = handler;
			watching += 1;
			const unsubscribe = store.subscribe(handler);
			return () => {
				unsubscribe();
				watching -= 1;
			};
		}
	});
	return {
		change: () => changed(),
		controller,
		setBlockSettings: (next: BlockSettings) => {
			blockSettings = next;
		},
		setNote: (next: NoteInfo | null) => {
			note = next;
		},
		shown,
		store,
		watching: () => watching
	};
}

/**
 * Lets pending reads finish.
 *
 * @returns Once the queue has drained.
 */
async function settle(): Promise<void> {
	await new Promise((resolve) => window.setTimeout(resolve, 0));
}

describe('createStatusBarController', () => {
	it('shows the active note\'s count and follows note changes', async () => {
		const harness = await buildHarness();
		harness.controller.start();
		await settle();
		harness.setNote(null);
		harness.change();
		await settle();

		expect(harness.shown).toEqual([
			null,
			'7 words',
			null
		]);
	});

	it('hides when the setting is turned off and returns when it is turned on', async () => {
		const harness = await buildHarness();
		harness.controller.start();
		await settle();

		await harness.store.updateSettings({ showStatusBar: false });
		await harness.store.updateSettings({ showStatusBar: true });
		await settle();

		expect(harness.shown.slice(-3)).toEqual([
			'7 words',
			null,
			'7 words'
		]);
	});

	it('follows the active note\'s values in effect, over a saved setting that is off', async () => {
		const harness = await buildHarness({ showStatusBar: false });
		harness.setBlockSettings({ showPages: true, showStatusBar: true });

		harness.controller.start();
		await settle();

		expect(harness.shown[harness.shown.length - 1]).toBe('7 words · 1 page');
	});

	it('hides for a note whose values in effect turn it off', async () => {
		const harness = await buildHarness();
		harness.setBlockSettings({ showStatusBar: false });

		harness.controller.start();
		await settle();

		expect(harness.shown).not.toContain('7 words');
	});

	it('ignores a read that finishes after stopping', async () => {
		const harness = await buildHarness();
		harness.controller.start();
		harness.controller.stop();
		await settle();

		expect(harness.shown).not.toContain('7 words');
		expect(harness.watching()).toBe(0);
	});
});