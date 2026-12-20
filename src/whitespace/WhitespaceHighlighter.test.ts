/** @file Tests the glyphs drawn in a CodeMirror editor, and when they are redrawn. */
import { EditorView, ViewPlugin } from '@codemirror/view';
import {
	afterEach,
	describe,
	expect,
	it,
	vi
} from 'vitest';
import { WhitespaceHighlighter } from './WhitespaceHighlighter';
import { buildSettings } from '../test/fakes';
import type { WhitespaceHarness } from '../test/test-types';
import {
	GLYPH_ATTRIBUTE,
	type WhitespaceHighlighterDeps,
	type WordCensusSettings
} from '../types';

const views: EditorView[] = [];

/** Builds settings with reveal on and the given fields changed. */
function revealing(overrides: Partial<WordCensusSettings> = {}): WordCensusSettings {
	return buildSettings({ revealWhitespace: true, ...overrides });
}

/** Builds fake dependencies, and editors that draw with them. */
function buildHarness(saved: WordCensusSettings = revealing()): WhitespaceHarness {
	const handlers = new Set<(path: string) => void>();
	const harness: WhitespaceHarness = {
		changeProperties: (path) => {
			for (const handler of [...handlers]) {
				handler(path);
			}
		},
		mount: (doc, parent = document.body) => mountEditor(
			harness,
			handlers,
			doc,
			parent
		),
		path: 'a.md',
		property: null,
		settings: saved,
		watching: () => handlers.size
	};
	return harness;
}

/** Creates an editor that draws by what `harness` holds. */
function mountEditor(
	harness: WhitespaceHarness,
	handlers: Set<(path: string) => void>,
	doc: string,
	parent: HTMLElement
): EditorView {
	const deps: WhitespaceHighlighterDeps = {
		headingProperty: () => harness.property,
		path: () => harness.path,
		settings: () => harness.settings,
		watchProperties: (handler) => {
			handlers.add(handler);
			return () => {
				handlers.delete(handler);
			};
		}
	};
	const plugin = ViewPlugin.define((editor) => new WhitespaceHighlighter(editor, deps), { decorations: (highlighter) => highlighter.decorations });
	const view = new EditorView({
		doc,
		extensions: plugin,
		parent
	});
	views.push(view);
	return view;
}

/** The glyphs drawn in an editor's own lines, in order. */
function glyphs(view: EditorView): string {
	return Array.from(view.contentDOM.querySelectorAll(`[${ GLYPH_ATTRIBUTE }]`))
		.filter((element) => element.closest('.cm-editor') === view.dom)
		.map((element) => element.getAttribute(GLYPH_ATTRIBUTE))
		.join('');
}

afterEach(() => {
	for (const view of views.splice(0)) {
		view.destroy();
		view.dom.remove();
	}
	vi.useRealTimers();
});

describe('WhitespaceHighlighter', () => {
	it('draws a glyph for every character in a run of whitespace', () => {
		const harness = buildHarness();

		const view = harness.mount('a   \t\tb\nc');

		expect(glyphs(view)).toBe('···→→¶');
	});

	it('keeps the glyphs of a run through an edit before it', () => {
		const harness = buildHarness();
		const view = harness.mount('a\nb   c');
		const before = view.contentDOM.querySelectorAll('.wordcensus-whitespace');

		view.dispatch({ changes: { from: 0, insert: 'x' } });

		const after = view.contentDOM.querySelectorAll('.wordcensus-whitespace');
		expect(Array.from(after)).toEqual(Array.from(before));
		expect(after).toHaveLength(3);
	});

	it('draws nothing while reveal is off', () => {
		const harness = buildHarness(buildSettings());

		const view = harness.mount('a b\nc');

		expect(glyphs(view)).toBe('');
	});

	it('redraws after an edit moves the region', () => {
		const harness = buildHarness(revealing({ heading: 'Draft' }));
		const view = harness.mount('a b\nc d');

		view.dispatch({ changes: { from: 0, insert: '## Draft\n' } });

		expect(glyphs(view)).toBe('·¶·');
	});

	it('draws an editor that shows no note by the settings alone', () => {
		const harness = buildHarness();
		harness.path = null;
		harness.property = 'Draft';

		const view = harness.mount('a b');

		expect(glyphs(view)).toBe('·');
	});

	it('redraws by new settings at the next transaction', () => {
		const harness = buildHarness();
		const view = harness.mount('a b');
		harness.settings = buildSettings();

		view.dispatch({});

		expect(glyphs(view)).toBe('');
	});

	it('redraws when the note\'s heading property changes', () => {
		const harness = buildHarness();
		const view = harness.mount('a b\n## Draft\nc d');
		harness.property = 'Draft';

		harness.changeProperties('a.md');

		expect(glyphs(view)).toBe('·');
	});

	it('ignores the properties of other notes', () => {
		const harness = buildHarness();
		const view = harness.mount('a b');
		const dispatch = vi.spyOn(view, 'dispatch');
		harness.property = 'Draft';

		harness.changeProperties('other.md');

		expect(dispatch).not.toHaveBeenCalled();
	});

	it('stops watching properties when its editor is destroyed', () => {
		const harness = buildHarness();
		const view = harness.mount('a b');

		view.destroy();

		expect(harness.watching()).toBe(0);
	});

	describe('in the editor of a table cell', () => {
		const TABLE = '| a | b |\n| - | - |\n| c d | e |';

		/** Mounts a cell editor inside `host`, then lets it find the host. */
		function mountCell(
			harness: WhitespaceHarness,
			host: EditorView,
			doc: string,
			position: number
		): EditorView {
			const holder = createDiv();
			const cell = harness.mount(doc, holder);
			host.contentDOM.appendChild(holder);
			vi.spyOn(host, 'posAtDOM').mockReturnValue(position);
			// Only timers due at once: jsdom cannot run CodeMirror's next measure.
			vi.advanceTimersByTime(0);
			return cell;
		}

		it('draws the whole cell when the table is in the region, without a line break', () => {
			vi.useFakeTimers();
			const harness = buildHarness(revealing({ heading: 'Draft' }));
			const host = harness.mount(`## Draft\n${ TABLE }`);

			const cell = mountCell(
				harness,
				host,
				'c d\ne',
				9
			);

			expect(glyphs(cell)).toBe('·');
		});

		it('draws nothing when the table is outside the region', () => {
			vi.useFakeTimers();
			const harness = buildHarness(revealing({ heading: 'Draft' }));
			const host = harness.mount(`${ TABLE }\n## Draft\nbody`);

			const cell = mountCell(
				harness,
				host,
				'c d',
				0
			);

			expect(glyphs(cell)).toBe('');
		});

		it('drops the pending look for a host when destroyed first', () => {
			vi.useFakeTimers();
			const harness = buildHarness();
			const host = harness.mount('body');
			const holder = createDiv();
			const cell = harness.mount('c d', holder);
			const dispatch = vi.spyOn(cell, 'dispatch');
			host.contentDOM.appendChild(holder);

			cell.destroy();
			vi.advanceTimersByTime(0);

			expect(dispatch).not.toHaveBeenCalled();
		});
	});
});