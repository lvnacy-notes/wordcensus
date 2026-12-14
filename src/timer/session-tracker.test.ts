/** @file Tests how the session note's figures are kept current. */

import {
	describe,
	expect,
	it
} from 'vitest';
import { createSessionTracker } from './session-tracker';
import { createTimer, startTimer } from './timer';
import { createStore } from '../settings/store';
import {
	buildNoteInfo,
	buildSettings,
	fakePersistence
} from '../test/fakes';
import type { NoteInfo, TimerState } from '../types';

const T0 = 1_000_000;

/**
 * Lets pending reads finish.
 *
 * @returns Once the queue has drained.
 */
async function flush(): Promise<void> {
	for (let turn = 0; turn < 10; turn += 1) {
		await Promise.resolve();
	}
}

/**
 * A timer whose session runs on a note.
 *
 * @param path - The note's path.
 * @returns The timer.
 */
function sessionOn(path: string): TimerState {
	return startTimer(
		{ ...createTimer(), mode: 'session' },
		T0,
		{ baselineWords: 1, path }
	);
}

/**
 * Creates a tracker over notes and change notices that the test drives.
 *
 * @returns The tracker and its controls.
 */
function buildHarness() {
	const store = createStore(fakePersistence(undefined).persistence, () => T0);
	const notes = new Map<string, NoteInfo>();
	const reads: string[] = [];
	const gates: (() => void)[] = [];
	const state = { gated: false, watching: 0 };
	let changed: () => void = () => undefined;
	const tracker = createSessionTracker({
		read: async (path) => {
			reads.push(path);
			const note = notes.get(path) ?? null;
			if (state.gated) {
				await new Promise<void>((resolve) => gates.push(resolve));
			}
			return note;
		},
		store,
		watch: (handler) => {
			changed = handler;
			state.watching += 1;
			return () => {
				state.watching -= 1;
			};
		}
	});
	return {
		change: () => changed(),
		gates,
		notes,
		reads,
		state,
		store,
		tracker
	};
}

describe('createSessionTracker', () => {
	it('reads nothing while no session has a note', async () => {
		const { reads, tracker } = buildHarness();

		tracker.begin();
		await flush();

		expect(reads).toEqual([]);
	});

	it('reads the session\'s note when it begins', async () => {
		const {
			notes,
			reads,
			store,
			tracker
		} = buildHarness();
		notes.set('a.md', buildNoteInfo('a.md', 10));
		store.replaceTimer(sessionOn('a.md'));

		tracker.begin();
		await flush();

		expect(reads).toEqual(['a.md']);
		expect(tracker.snapshot('a.md')?.counts?.words).toBe(10);
	});

	it('keeps the include choice the note was counted with', async () => {
		const {
			notes,
			store,
			tracker
		} = buildHarness();
		notes.set('a.md', { ...buildNoteInfo('a.md', 10), settings: buildSettings({ includeCodeBlocks: true }) });
		store.replaceTimer(sessionOn('a.md'));

		tracker.begin();
		await flush();

		expect(tracker.snapshot('a.md')?.include.includeCodeBlocks).toBe(true);
	});

	it('follows changes to the note', async () => {
		const {
			change,
			notes,
			store,
			tracker
		} = buildHarness();
		notes.set('a.md', buildNoteInfo('a.md', 10));
		store.replaceTimer(sessionOn('a.md'));
		tracker.begin();
		await flush();

		notes.set('a.md', buildNoteInfo('a.md', 14));
		change();
		await flush();

		expect(tracker.snapshot('a.md')?.counts?.words).toBe(14);
	});

	it('keeps the last figures when the note can no longer be read', async () => {
		const {
			change,
			notes,
			store,
			tracker
		} = buildHarness();
		notes.set('a.md', buildNoteInfo('a.md', 10));
		store.replaceTimer(sessionOn('a.md'));
		tracker.begin();
		await flush();

		notes.delete('a.md');
		change();
		await flush();

		expect(tracker.snapshot('a.md')?.counts?.words).toBe(10);
	});

	it('reads a note a session has just started on, once', async () => {
		const {
			notes,
			reads,
			store,
			tracker
		} = buildHarness();
		notes.set('a.md', buildNoteInfo('a.md', 10));
		tracker.begin();
		store.replaceTimer(sessionOn('a.md'));

		tracker.sync();
		tracker.sync();
		await flush();

		expect(reads).toHaveLength(1);
		expect(tracker.snapshot('a.md')?.counts?.words).toBe(10);
	});

	it('drops a read that finishes after a later one', async () => {
		const {
			change,
			gates,
			notes,
			state,
			store,
			tracker
		} = buildHarness();
		state.gated = true;
		notes.set('a.md', buildNoteInfo('a.md', 10));
		store.replaceTimer(sessionOn('a.md'));
		tracker.begin();
		notes.set('a.md', buildNoteInfo('a.md', 20));
		change();

		gates[1]?.();
		await flush();
		gates[0]?.();
		await flush();

		expect(tracker.snapshot('a.md')?.counts?.words).toBe(20);
	});

	it('keeps the figures across a rename', async () => {
		const {
			notes,
			store,
			tracker
		} = buildHarness();
		notes.set('a.md', buildNoteInfo('a.md', 10));
		store.replaceTimer(sessionOn('a.md'));
		tracker.begin();
		await flush();

		tracker.move('a.md', 'b.md');

		expect(tracker.snapshot('b.md')?.counts?.words).toBe(10);
	});

	it('stops watching when it ends, and holds one watch if begun twice', () => {
		const { state, tracker } = buildHarness();

		tracker.begin();
		tracker.begin();
		const held = state.watching;
		tracker.end();

		expect(held).toBe(1);
		expect(state.watching).toBe(0);
	});

	it('forgets the figures once the session no longer has a note', async () => {
		const {
			notes,
			store,
			tracker
		} = buildHarness();
		notes.set('a.md', buildNoteInfo('a.md', 10));
		store.replaceTimer(sessionOn('a.md'));
		tracker.begin();
		await flush();

		store.replaceTimer({ ...createTimer(), mode: 'session' });
		tracker.sync();
		store.replaceTimer(sessionOn('a.md'));

		expect(tracker.snapshot('a.md')).toBeNull();
	});

	it('does not remember a read that finishes after the session is reset', async () => {
		const {
			gates,
			notes,
			state,
			store,
			tracker
		} = buildHarness();
		state.gated = true;
		notes.set('a.md', buildNoteInfo('a.md', 10));
		store.replaceTimer(sessionOn('a.md'));
		tracker.begin();
		store.replaceTimer({ ...createTimer(), mode: 'session' });
		tracker.sync();

		gates[0]?.();
		await flush();
		store.replaceTimer(sessionOn('a.md'));

		expect(tracker.snapshot('a.md')).toBeNull();
	});
});
