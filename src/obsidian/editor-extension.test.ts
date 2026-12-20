/** @file Tests that the editor extension reads the note, settings and properties from Obsidian. */
import { StateField } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { editorInfoField, type TFile } from 'obsidian';
import { App } from 'obsidian-test-mocks/obsidian';
import {
	afterEach,
	describe,
	expect,
	it,
	vi
} from 'vitest';
import { buildEditorExtension } from './editor-extension';
import { createStore } from '../settings/store';
import { fakePersistence } from '../test/fakes';
import { GLYPH_ATTRIBUTE } from '../types';

/** The note every editor in these tests shows, which the fake `editorInfoField` reads. */
const shown = vi.hoisted((): { file: TFile | null } => ({ file: null }));

vi.mock('obsidian', async (importOriginal) => ({ ...await importOriginal<Record<string, unknown>>(),editorInfoField: StateField.define({ create: () => ({ file: shown.file }),update: (value: unknown) => value }) }));

const views: EditorView[] = [];

afterEach(() => {
	for (const view of views.splice(0)) {
		view.destroy();
		view.dom.remove();
	}
	vi.restoreAllMocks();
});

/** Mounts an editor on `a.md` with reveal on, whose heading property is `Draft`. */
async function mountEditor() {
	const app = App.createConfigured__({ files: { 'a.md': '' } }).asOriginalType__();
	const store = createStore(fakePersistence({ revealWhitespace: true }).persistence, () => 0);
	await store.load();
	const file = app.vault.getFileByPath('a.md');
	shown.file = file;
	const cache = vi.spyOn(app.metadataCache, 'getFileCache').mockReturnValue({ frontmatter: { 'word-count-heading': 'Draft' } });
	const view = new EditorView({
		doc: 'a b\n## Draft\nc d',
		extensions: [editorInfoField, buildEditorExtension(app, store)],
		parent: document.body
	});
	views.push(view);
	return {
		app,
		cache,
		file,
		view
	};
}

/** How many glyphs an editor draws. */
function drawn(view: EditorView): number {
	return view.contentDOM.querySelectorAll(`[${ GLYPH_ATTRIBUTE }]`).length;
}

describe('buildEditorExtension', () => {
	it('draws the region the heading property of the editor\'s note picks', async () => {
		const { view } = await mountEditor();

		// Only the space in `c d`, under the Draft heading.
		expect(drawn(view)).toBe(1);
	});

	it('redraws when Obsidian reports the note\'s properties changed', async () => {
		const {
			app,
			cache,
			file,
			view
		} = await mountEditor();
		cache.mockReturnValue({ frontmatter: {} });

		app.metadataCache.trigger('changed', file);

		// The whole note: three spaces and two line breaks.
		expect(drawn(view)).toBe(5);
	});

	it('stops listening to Obsidian when its editor is destroyed', async () => {
		const { app, view } = await mountEditor();
		const offref = vi.spyOn(app.metadataCache, 'offref');

		view.destroy();

		expect(offref).toHaveBeenCalledOnce();
	});
});