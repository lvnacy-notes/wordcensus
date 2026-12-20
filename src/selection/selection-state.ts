/**
 * @file The active editor's selection, held in one place for the panel, the
 * status bar and blocks to follow.
 */
import type {
	NoteSelection,
	SelectionHandler,
	SelectionState
} from '../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Creates the selection state, with no selection.
 *
 * @returns The state.
 */
export function createSelectionState(): SelectionState {
	let current: NoteSelection | null = null;
	const handlers = new Set<SelectionHandler>();

	/**
	 * Replaces the selection and calls the subscribers, unless nothing changed.
	 *
	 * @param next - The new selection, or `null` for none.
	 */
	const publish = (next: NoteSelection | null): void => {
		if (sameSelection(current, next)) {
			return;
		}
		current = next;
		// A handler may unsubscribe itself meanwhile.
		for (const handler of [...handlers]) {
			handler(next);
		}
	};

	/**
	 * Subscribes a handler.
	 *
	 * @param handler - Called after every change.
	 * @returns The stop function.
	 */
	const subscribe = (handler: SelectionHandler): () => void => {
		handlers.add(handler);
		return () => {
			handlers.delete(handler);
		};
	};

	return {
		current: () => current,
		publish,
		subscribe
	};
}

/**
 * Tells whether two selections are the same.
 *
 * @param first - A selection, or `null`.
 * @param second - Another selection, or `null`.
 * @returns `true` when both are none, or both select the same ranges of the same text.
 */
function sameSelection(first: NoteSelection | null, second: NoteSelection | null): boolean {
	if (first === null || second === null) {
		return first === second;
	}
	return first.path === second.path
		&& first.cell?.position === second.cell?.position
		&& first.cell?.text === second.cell?.text
		&& first.ranges.length === second.ranges.length
		&& first.ranges.every((range, index) => range.from === second.ranges[index].from
			&& range.to === second.ranges[index].to);
}