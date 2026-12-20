/** @file Controller that keeps a `wordcount` code block current while it is on screen. */
import { buildBlockLines } from './block-lines';
import {
	countBlock,
	countSessionNote,
	usesSession
} from './block-model';
import { createBlockView } from './block-view';
import type {
	BlockController,
	BlockControllerDeps,
	BlockCount,
	BlockView,
	NoteSelection,
	SessionCount,
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** Shown when the note text cannot be read. */
const UNAVAILABLE_MESSAGE = 'Word count unavailable';

/******************************************************************************
 * Interfaces and Types
******************************************************************************/

/** What was counted on the last read, kept so that a timer tick only reformats it. */
interface Counted {
	block: BlockCount;
	notePath: string;
	/** The note the session was bound to when it was read, or null. */
	boundPath: string | null;
	session: SessionCount;
}

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Creates a controller for one `wordcount` block, closed until `open` is called.
 * It follows the timer only when the block lists a session figure.
 *
 * @param deps - Note access, block options, settings store, clock, and change subscriptions.
 * @returns A controller with `open` and `close`.
 */
export function createBlockController(deps: BlockControllerDeps): BlockController {
	const needsSession = usesSession(deps.options.display);
	let counted: Counted | null = null;
	let generation = 0;
	/** Counts reads, so that one overtaken by a later one is dropped. */
	let latest = 0;
	/** The bound note the latest read asked for. */
	let requested: string | null = null;
	let release: (() => void) | null = null;
	let view: BlockView | null = null;

	/**
	 * Gets the path of the session's note, when the block shows the session.
	 *
	 * @returns The path, or `null`.
	 */
	const boundPath = (): string | null => needsSession
		? deps.store.timer.session.binding?.path ?? null
		: null;

	/** Draws the block from the last read and the timer as it is now. */
	const render = (): void => {
		if (counted === null) {
			return;
		}
		view?.update(buildBlockLines({
			block: counted.block,
			display: deps.options.display,
			session: needsSession
				? {
					count: counted.boundPath === boundPath() ? counted.session.count : null,
					notePath: counted.notePath,
					now: deps.now(),
					settings: counted.session.settings,
					timer: deps.store.timer
				}
				: null
		}));
	};

	/**
	 * Reads the note, and the session's note when needed, and renders. The
	 * result is dropped if the block was closed or read again meanwhile.
	 *
	 * @returns A promise that resolves when the block is up to date.
	 */
	const refresh = async (): Promise<void> => {
		latest += 1;
		const token = latest;
		const opened = generation;
		const path = boundPath();
		requested = path;
		const note = await deps.readText();
		let bound = null;
		if (note !== null && path !== null) {
			bound = path === note.path ? note : await deps.readSessionText(path);
		}
		if (token !== latest || opened !== generation) {
			return;
		}
		if (note === null) {
			counted = null;
			view?.update([{
				detail: '',
				link: null,
				strong: true,
				text: UNAVAILABLE_MESSAGE
			}]);
			return;
		}
		const { settings } = deps.store;
		counted = {
			block: countBlock(
				note,
				deps.options,
				settings,
				deps.readSelection()
			),
			boundPath: path,
			notePath: note.path,
			session: countSessionNote(
				bound,
				deps.options,
				settings
			)
		};
		render();
	};

	/** Runs `refresh`, logging any failure. */
	const refreshQuietly = (): void => {
		refresh().catch((error: unknown) => {
			console.error('Word Census: failed to read the note', error);
		});
	};

	/**
	 * Reads again when the selection is in this block's note, or when the block
	 * showed a selection that is now gone or elsewhere.
	 *
	 * @param selection - The new selection, or `null` for none.
	 */
	const followSelection = (selection: NoteSelection | null): void => {
		if (counted !== null && (selection?.path === counted.notePath || counted.block.selection !== null)) {
			refreshQuietly();
		}
	};

	/** Redraws on a timer change, reading again when the session has moved to another note. */
	const followTimer = (): void => {
		if (boundPath() !== requested) {
			refreshQuietly();
			return;
		}
		render();
	};

	/** Releases the subscriptions and removes the rendered elements. */
	const close = (): void => {
		generation += 1;
		release?.();
		release = null;
		view?.destroy();
		view = null;
		counted = null;
	};

	/**
	 * Renders the block into `host`, subscribes to changes, and counts.
	 *
	 * @param host - The element to render into.
	 */
	const open = (host: HTMLElement): void => {
		close();
		view = createBlockView(host, (path) => deps.openNote(path));
		const stopWatching = deps.watchNotes(refreshQuietly);
		const stopSelection = deps.subscribeSelection(followSelection);
		const stopTimer = needsSession ? deps.subscribeTimer(followTimer) : null;
		release = () => {
			stopWatching();
			stopSelection();
			stopTimer?.();
		};
		refreshQuietly();
	};

	return { close, open };
}