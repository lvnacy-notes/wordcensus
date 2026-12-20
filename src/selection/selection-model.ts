/** @file Pure counting of a selection: what is selected inside a region, as the region itself is counted. */
import { countRanges } from '../counting/count';
import { containsPosition } from '../whitespace/whitespace-model';
import type {
	NoteSelection,
	SourceRange,
	TableCell,
	TextCounts,
	WordCensusSettings
} from '../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Adds two sets of figures.
 *
 * @param total - The figures so far, or `null` for none.
 * @param next - The figures to add.
 * @returns The sum.
 */
function addCounts(total: TextCounts | null, next: TextCounts): TextCounts {
	if (total === null) {
		return next;
	}
	return {
		characters: total.characters + next.characters,
		charactersFormatted: total.charactersFormatted + next.charactersFormatted,
		charactersFormattedNoSpaces: total.charactersFormattedNoSpaces + next.charactersFormattedNoSpaces,
		charactersNoSpaces: total.charactersNoSpaces + next.charactersNoSpaces,
		words: total.words + next.words
	};
}

/**
 * Builds a selection from what an editor has selected, leaving out empty
 * ranges, which are cursors.
 *
 * @param path - The path of the note.
 * @param ranges - Every range the editor has selected, in the order it holds them.
 * @param cell - The table cell the editor is for, or `null` for the note's own editor.
 * @returns The selection, or `null` when nothing is selected.
 */
export function buildSelection(
	path: string,
	ranges: readonly SourceRange[],
	cell: TableCell | null
): NoteSelection | null {
	const selected = ranges
		.filter((range) => range.from < range.to)
		.map((range) => ({ from: range.from, to: range.to }));
	return selected.length === 0 ? null : { 
		cell, 
		path, 
		ranges: selected 
	};
}

/**
 * Gets the ranges a selection is cut down to: the region's, or for a table cell
 * in the region the whole of the cell's text.
 *
 * @param cell - The table cell, or `null` for a selection in the note's own editor.
 * @param region - The region's ranges.
 * @returns The ranges.
 */
function cellBounds(cell: TableCell | null, region: readonly SourceRange[]): readonly SourceRange[] {
	return cell === null ? region : [{ from: 0, to: cell.text.length }];
}

/**
 * Cuts a selected range down to the part that lies in a region.
 *
 * @param region - The region's ranges, in order.
 * @param selected - The selected range.
 * @returns The pieces of the region the selected range covers, in order.
 */
export function clipRanges(region: readonly SourceRange[], selected: SourceRange): SourceRange[] {
	const pieces: SourceRange[] = [];
	for (const range of region) {
		const from = Math.max(range.from, selected.from);
		const to = Math.min(range.to, selected.to);
		if (from < to) {
			pieces.push({ from, to });
		}
	}
	return pieces;
}

/**
 * Counts what a selection covers inside a region. Comments, code and fences are
 * worked out from the whole note, so a selection holds the same text the region
 * count would. The pieces of one selection that lie in different regions are
 * counted together, and the selections of a multiple selection are added. In a
 * table cell, the whole cell is in the region or out of it by where the table
 * sits, and the cell is counted from its own text.
 *
 * @param selection - The selection.
 * @param text - The note's text.
 * @param region - The region's ranges in the text, or `null` when the region is missing.
 * @param settings - The settings supplying the counting options.
 * @returns The figures, or `null` when nothing selected is in the region.
 */
export function countSelection(
	selection: NoteSelection,
	text: string,
	region: readonly SourceRange[] | null,
	settings: WordCensusSettings
): TextCounts | null {
	if (region === null) {
		return null;
	}
	const { cell } = selection;
	const source = cell === null ? text.replace(/\r\n?/g, '\n') : cell.text;
	const bounds = cell === null || containsPosition(region, cell.position)
		? cellBounds(cell, region)
		: [];
	let total: TextCounts | null = null;
	for (const selected of selection.ranges) {
		const pieces = clipRanges(bounds, selected);
		if (pieces.length > 0) {
			total = addCounts(total, countRanges(
				source,
				pieces,
				settings
			));
		}
	}
	return total;
}