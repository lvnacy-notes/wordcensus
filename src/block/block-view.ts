/** @file Renders a `wordcount` block's lines as DOM and reports clicks on its links. */
import type { BlockLine, BlockView } from '../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Renders an empty block into `host`. Updates keep the elements already there,
 * so a click on a link is not lost when the timer redraws the block.
 *
 * @param host - The element to render into.
 * @param onLink - Called with a note's path when its link is clicked.
 * @returns The view.
 */
export function createBlockView(host: HTMLElement, onLink: (path: string) => void): BlockView {
	const root = createSpan();
	root.className = 'wordcensus-block';
	const links = new WeakMap<Element, string>();
	host.appendChild(root);

	root.addEventListener('click', (event) => {
		const path = links.get(event.target as Element);
		if (path !== undefined) {
			event.preventDefault();
			event.stopPropagation();
			onLink(path);
		}
	});

	/** Removes the block. */
	const destroy = (): void => {
		root.remove();
	};

	/**
	 * Shows `lines`, replacing only the elements whose kind has changed.
	 *
	 * @param lines - The lines to show.
	 */
	const update = (lines: readonly BlockLine[]): void => {
		lines.forEach((line, index) => {
			const row = root.children[index] ?? root.appendChild(createRow());
			let main = row.children[0];
			if (main === undefined || (main.tagName === 'A') !== (line.link !== null)) {
				main = createMain(line.link !== null);
				row.replaceChildren(main, createDetail());
			}
			if (line.link === null) {
				links.delete(main);
			} else {
				links.set(main, line.link);
			}
			main.textContent = line.text;
			main.classList.toggle('is-strong', line.strong);
			row.children[1].textContent = line.detail;
		});
		while (root.children.length > lines.length) {
			root.lastElementChild?.remove();
		}
	};

	return { destroy, update };
}

/**
 * Creates the muted part of a line.
 *
 * @returns The element.
 */
function createDetail(): HTMLElement {
	const detail = createSpan();
	detail.className = 'wordcensus-block-detail';
	return detail;
}

/**
 * Creates the main part of a line.
 *
 * @param linked - Whether the line is a link.
 * @returns A link or a span.
 */
function createMain(linked: boolean): HTMLElement {
	if (!linked) {
		const text = createSpan();
		text.className = 'wordcensus-block-count';
		return text;
	}
	const link = createEl('a');
	link.className = 'wordcensus-block-link';
	link.setAttribute('href', '#');
	return link;
}

/**
 * Creates an empty line.
 *
 * @returns The element.
 */
function createRow(): HTMLElement {
	const row = createSpan();
	row.className = 'wordcensus-block-line';
	return row;
}