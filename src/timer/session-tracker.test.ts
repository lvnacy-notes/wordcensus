/** @file Tests how the session note's figures are kept current. */

import {
	describe,
	expect,
	it
} from 'vitest';
import { createSessionTracker } from './session-tracker';
import { createTimer, startTimer } from './timer';
import { createStore } from '../settings/store';
import { buildNoteInfo, fakePersistence } from '../test/fakes';
import type {
	NoteInfo,
	SessionCounting,
	TimerState
} from '../types';
import { DEFAULT_COUNTING } from '../test/test-types';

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
 * @returns The timer, with counting settings kept.
 */
function sessionOn(path: string): TimerState {
	const timer = startTimer(
		{ ...createTimer(), mode: 'session' },
		T0,
		{ baselineWords: 1, path }
	);
	return { ...timer, session: { ...timer.session, counting: DEFAULT_COUNTING } };
}

/**
 * Creates a tracker over notes and change notices that the test drives.
 *
 * @returns The tracker and its controls.
 */
function buildHarness() {
	const store = createStore(fakePersistence(undefined).persistence, () => T0);
	const notes = new Map<string, NoteInfo>();
	const reads: [string, SessionCounting | undefined][] = [];
	const gates: (() => void)[] = [];
	const state = { gated: false, watching: 0 };
	let changed: () => void = () => undefined;
	const tracker = createSessionTracker({
		read: async (path, counting) => {
			reads.push([path, counting]);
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

	it('reads the session\'s note with the session\'s counting settings when it begins', async () => {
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

		expect(reads).toEqual([['a.md', DEFAULT_COUNTING]]);
		expect(tracker.snapshot('a.md')?.counts?.words).toBe(10);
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

	it('holds back figures counted with other settings until the note is read again', async () => {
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

		const { timer } = store;
		store.replaceTimer({ ...timer, session: { ...timer.session, counting: { ...DEFAULT_COUNTING, includeCodeBlocks: true } } });
		const held = tracker.snapshot('a.md');
		tracker.sync();
		await flush();

		expect(held).toBeNull();
		expect(reads).toHaveLength(2);
		expect(tracker.snapshot('a.md')?.counts?.words).toBe(10);
	});
});
