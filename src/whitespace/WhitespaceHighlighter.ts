/** @file The CodeMirror plugin value that draws whitespace glyphs in one editor. */
import { RangeSetBuilder, type Text } from '@codemirror/state';
import {
	Decoration,
	EditorView,
	type DecorationSet,
	type PluginValue,
	type ViewUpdate
} from '@codemirror/view';
import { LineBreakWidget } from './LineBreakWidget';
import {
	containsPosition,
	findWhitespace,
	revealRanges,
	visibleStretches
} from './whitespace-model';
import {
	GLYPH_ATTRIBUTE,
	LINE_BREAK_GLYPH,
	SPACE_GLYPH,
	TAB_GLYPH,
	type SourceRange,
	type WhitespaceHighlighterDeps,
	type WordCensusSettings
} from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The decoration for a line break. */
const LINE_BREAK = Decoration.widget({ side: 1, widget: new LineBreakWidget() });

/** The two alternating decorations for a space and for a tab, by glyph. A run takes them in turn. */
const MARKS: Readonly<Record<string, readonly Decoration[]>> = { [SPACE_GLYPH]: buildMarks(SPACE_GLYPH, 'wordcensus-whitespace'),[TAB_GLYPH]: buildMarks(TAB_GLYPH, 'wordcensus-whitespace wordcensus-whitespace-tab') };

/******************************************************************************
 * Interfaces and Types
******************************************************************************/

/** What the drawn ranges were worked out from. */
interface Analyzed {
	/** The note's text: the host's in a table cell, else the editor's own. */
	doc: Text;
	path: string | null;
	property: string | null;
	settings: WordCensusSettings;
	/** Where the table sits in the note, for the editor of a table cell, else null. */
	tablePosition: number | null;
}

/******************************************************************************
 * Class
******************************************************************************/

/**
 * Draws a glyph for each whitespace character in the visible part of one editor,
 * by the values in effect for its note. In the editor of a table cell, the note
 * is the host editor's, the whole cell is drawn or not by where the table sits,
 * and no line break is drawn.
 */
export class WhitespaceHighlighter implements PluginValue {
	decorations: DecorationSet = Decoration.none;
	private analyzed: Analyzed | null = null;
	private readonly deps: WhitespaceHighlighterDeps;
	/** The pending check for a host editor, or null. */
	private hostCheck: number | null = null;
	/** The ranges of the note in which whitespace is drawn. */
	private ranges: SourceRange[] = [];
	private readonly stopWatching: () => void;
	private readonly view: EditorView;

	/**
	 * @param view - The editor to draw in.
	 * @param deps - Note access, settings and property changes.
	 */
	constructor(view: EditorView, deps: WhitespaceHighlighterDeps) {
		this.view = view;
		this.deps = deps;
		this.analyze();
		this.draw();
		this.stopWatching = deps.watchProperties((path) => this.followProperties(path));
		this.checkForHost();
	}

	/* Lifecycle */

	/** Stops watching properties and drops the pending host check. */
	destroy(): void {
		if (this.hostCheck !== null) {
			this.window().clearTimeout(this.hostCheck);
			this.hostCheck = null;
		}
		this.stopWatching();
	}

	/**
	 * Redraws when the drawn ranges or the visible part of the editor changed.
	 *
	 * @param update - What changed in the editor.
	 */
	update(update: ViewUpdate): void {
		const reanalyzed = this.analyze();
		if (reanalyzed || update.docChanged || update.viewportChanged || update.geometryChanged) {
			this.draw();
		}
	}

	/* Drawing */

	/**
	 * Works out the drawn ranges again if anything they depend on changed.
	 *
	 * @returns `true` when they were worked out again.
	 */
	private analyze(): boolean {
		const host = findHostEditor(this.view);
		const source = host ?? this.view;
		const path = this.deps.path(source);
		const next: Analyzed = {
			doc: source.state.doc,
			path,
			property: path === null ? null : this.deps.headingProperty(path),
			settings: this.deps.settings(),
			tablePosition: host === null ? null : host.posAtDOM(this.view.dom)
		};
		const last = this.analyzed;
		if (last !== null
			&& last.doc === next.doc
			&& last.path === next.path
			&& last.property === next.property
			&& last.settings === next.settings
			&& last.tablePosition === next.tablePosition) {
			return false;
		}
		this.analyzed = next;
		this.ranges = revealRanges(
			next.doc.toString(),
			next.settings,
			next.property
		);
		return true;
	}

	/** Builds the decorations for the visible part of the editor. */
	private draw(): void {
		/** Where the last mark drawn was, and which of the two decorations it took. */
		let previous = -2;
		let turn = 0;
		const builder = new RangeSetBuilder<Decoration>();
		const { doc } = this.view.state;
		const tablePosition = this.analyzed?.tablePosition ?? null;
		const ranges = tablePosition === null
			? this.ranges
			: cellRanges(containsPosition(this.ranges, tablePosition), doc.length);
		if (ranges.length > 0) {
			for (const { from, to } of visibleStretches(this.view.visibleRanges, doc.length)) {
				for (const mark of findWhitespace(
					doc.sliceString(from, to),
					from,
					ranges
				)) {
					if (mark.glyph !== LINE_BREAK_GLYPH) {
						// The turn is counted from the start of a run.
						turn = mark.from === previous + 1 ? 1 - turn : 0;
						previous = mark.from;
						builder.add(
							mark.from,
							mark.from + 1,
							MARKS[mark.glyph][turn]
						);
					} else if (tablePosition === null) {
						builder.add(
							mark.from,
							mark.from,
							LINE_BREAK
						);
					}
				}
			}
		}
		this.decorations = builder.finish();
	}

	/* Events */

	/** Looks for a host editor once more at the next tick when none was found at construction. */
	private checkForHost(): void {
		if (this.analyzed?.tablePosition !== null) {
			return;
		}
		this.hostCheck = this.window().setTimeout(() => {
			this.hostCheck = null;
			if (findHostEditor(this.view) !== null) {
				this.view.dispatch({});
			}
		}, 0);
	}

	/**
	 * Redraws when this editor's note has a new heading property.
	 *
	 * @param path - The note whose properties changed.
	 */
	private followProperties(path: string): void {
		if (path === this.analyzed?.path && this.deps.headingProperty(path) !== this.analyzed.property) {
			this.view.dispatch({});
		}
	}

	/**
	 * Gets the window that holds this editor, which is a popout's own when the note is open in one.
	 *
	 * @returns The window.
	 */
	private window(): Window {
		return this.view.dom.ownerDocument.defaultView ?? window;
	}
}

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Builds the two decorations that draw a glyph over one character.
 *
 * @param glyph - The glyph.
 * @param classes - The classes of the marked character.
 * @returns The two decorations, which differ only in an attribute.
 */
function buildMarks(glyph: string, classes: string): readonly Decoration[] {
	return ['0', '1'].map((turn) => Decoration.mark({ attributes: { 'data-wordcensus-turn': turn, [GLYPH_ATTRIBUTE]: glyph },class: classes }));
}

/**
 * Gets the drawn ranges of a table cell, which is drawn as a whole or not at all.
 *
 * @param drawn - Whether the cell is drawn.
 * @param length - The length of the cell's text.
 * @returns The ranges.
 */
function cellRanges(drawn: boolean, length: number): SourceRange[] {
	return drawn ? [{ from: 0, to: length }] : [];
}

/**
 * Finds the editor that holds another, as a note's editor holds the editor of a
 * table cell.
 *
 * @param view - The editor to look around.
 * @returns The host editor, or `null` when `view` is not inside one.
 */
function findHostEditor(view: EditorView): EditorView | null {
	const element = view.dom.parentElement?.closest<HTMLElement>('.cm-editor') ?? null;
	return element === null ? null : EditorView.findFromDOM(element);
}