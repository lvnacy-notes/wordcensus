/** @file Tests how a `wordcount` block's lines are rendered. */
import {
	afterEach,
	describe,
	expect,
	it
} from 'vitest';
import { createBlockView } from './block-view';
import type { BlockLine } from '../types';

const hosts: HTMLElement[] = [];

/**
 * Builds a view in the document, recording the links clicked.
 *
 * @returns The view, its host and the clicked paths.
 */
function buildView() {
	const host = createDiv();
	document.body.appendChild(host);
	hosts.push(host);
	const opened: string[] = [];
	return {
		host,
		opened,
		view: createBlockView(host, (path) => opened.push(path))
	};
}

/**
 * Builds a line.
 *
 * @param text - The line's text.
 * @param link - The path it links to, or `null`.
 * @returns The line.
 */
function line(text: string, link: string | null = null): BlockLine {
	return {
		detail: '',
		link,
		strong: false,
		text
	};
}

afterEach(() => {
	for (const host of hosts.splice(0)) {
		host.remove();
	}
});

describe('createBlockView', () => {
	it('shows each line on its own row and drops rows no longer needed', () => {
		const { host, view } = buildView();
		view.update([line('one'), line('two')]);

		view.update([line('three')]);

		expect(Array.from(host.querySelectorAll('.wordcensus-block-line'), (row) => row.textContent)).toEqual(['three']);
	});

	it('keeps a link\'s element across updates, so a click is not lost to a redraw', () => {
		const {
			host,
			opened,
			view
		} = buildView();
		view.update([line('Session note: a', 'a.md')]);
		const link = host.querySelector<HTMLElement>('a');

		view.update([line('Session note: b', 'b.md')]);
		link?.click();

		expect(host.querySelector('a')).toBe(link);
		expect(opened).toEqual(['b.md']);
	});

	it('turns a row into a link and back as its line changes', () => {
		const {
			host,
			opened,
			view
		} = buildView();
		view.update([line('one')]);
		view.update([line('two', 'a.md')]);

		view.update([line('three')]);
		host.querySelector<HTMLElement>('.wordcensus-block-count')?.click();

		expect(host.querySelector('a')).toBeNull();
		expect(opened).toEqual([]);
	});

	it('sets a line in bold only while the line asks for it', () => {
		const { host, view } = buildView();
		view.update([{ ...line('412 words'), strong: true }, line('2 pages')]);
		/** Gets the text of each bold element. */
		const bold = () => Array.from(host.querySelectorAll('.is-strong'), (element) => element.textContent);
		const before = bold();

		view.update([line('No active session')]);

		expect(before).toEqual(['412 words']);
		expect(bold()).toEqual([]);
	});

	it('removes the block when destroyed', () => {
		const { host, view } = buildView();

		view.destroy();

		expect(host.querySelector('.wordcensus-block')).toBeNull();
	});
});