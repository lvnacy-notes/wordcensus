/** @file The widget drawn at a line break. */
import { WidgetType } from '@codemirror/view';
import { GLYPH_ATTRIBUTE, LINE_BREAK_GLYPH } from '../types';

/** A zero-width mark at the end of a line, whose glyph is drawn by the stylesheet. */
export class LineBreakWidget extends WidgetType {
	/**
	 * Says that every line break widget is alike, so its element is reused.
	 *
	 * @returns `true`.
	 */
	eq(): boolean {
		return true;
	}

	/**
	 * Builds the widget's element.
	 *
	 * @returns The element.
	 */
	toDOM(): HTMLElement {
		return createSpan({ attr: { 'aria-hidden': 'true', [GLYPH_ATTRIBUTE]: LINE_BREAK_GLYPH },cls: 'wordcensus-line-break' });
	}
}