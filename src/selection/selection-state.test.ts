/** @file Tests the state that holds the active editor's selection. */
import {
	describe,
	expect,
	it
} from 'vitest';
import { createSelectionState } from './selection-state';
import type { NoteSelection } from '../types';

/**
 * Builds a selection, with the given fields changed.
 *
 * @param overrides - Fields to change.
 * @returns The selection.
 */
function build(overrides: Partial<NoteSelection> = {}): NoteSelection {
	return {
		cell: null,
		path: 'a.md',
		ranges: [{ from: 0, to: 5 }],
		...overrides
	};
}

describe('createSelectionState', () => {
	it('holds the selection last published', () => {
		const state = createSelectionState();
		const selection = build();

		state.publish(selection);

		expect(state.current()).toBe(selection);
	});

	it('calls a subscriber with a new selection, and with none when it ends', () => {
		const state = createSelectionState();
		const seen: (NoteSelection | null)[] = [];
		state.subscribe((selection) => seen.push(selection));

		state.publish(build());
		state.publish(null);

		expect(seen).toEqual([build(), null]);
	});

	it('does not call a subscriber for a selection that is the same as the last', () => {
		const state = createSelectionState();
		let calls = 0;
		state.publish(build());
		state.subscribe(() => {
			calls += 1;
		});

		state.publish(build());

		expect(calls).toBe(0);
	});

	it('does not call a subscriber when there was no selection and there is none', () => {
		const state = createSelectionState();
		let calls = 0;
		state.subscribe(() => {
			calls += 1;
		});

		state.publish(null);

		expect(calls).toBe(0);
	});

	it.each([
		['the note', { path: 'b.md' }],
		['where it ends', { ranges: [{ from: 0, to: 6 }] }],
		['how many ranges there are', { ranges: [{ from: 0, to: 5 }, { from: 8, to: 9 }] }],
		['the table cell\'s text', { cell: { position: 4, text: 'q' } }],
		['the table cell\'s place', { cell: { position: 5, text: 'p' } }]
	])('calls a subscriber when only %s differs', (_name, change) => {
		const state = createSelectionState();
		let calls = 0;
		state.publish(build({ cell: { position: 4, text: 'p' } }));
		state.subscribe(() => {
			calls += 1;
		});

		state.publish(build({ cell: { position: 4, text: 'p' }, ...change }));

		expect(calls).toBe(1);
	});

	it('stops calling a subscriber that unsubscribed', () => {
		const state = createSelectionState();
		let calls = 0;
		const stop = state.subscribe(() => {
			calls += 1;
		});

		stop();
		state.publish(build());

		expect(calls).toBe(0);
	});

	it('still calls the other subscribers when one unsubscribes while being called', () => {
		const state = createSelectionState();
		let calls = 0;
		const stop = state.subscribe(() => stop());
		state.subscribe(() => {
			calls += 1;
		});

		state.publish(build());

		expect(calls).toBe(1);
	});
});
