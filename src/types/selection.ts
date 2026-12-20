/** @file Exported interfaces of the selection count. */
import type { SourceRange } from './counting';

/******************************************************************************
 * Types
 *****************************************************************************/

/** Called with the new selection, or `null` when there is none, after every change. */
export type SelectionHandler = (selection: NoteSelection | null) => void;

/******************************************************************************
 * Interfaces
 *****************************************************************************/

/** A selection in a note: what the active editor has selected, and where. */
export interface NoteSelection {
	/** The table cell the selection is in, or null for a selection in the note's own editor. */
	cell: TableCell | null;
	/** The path of the note. */
	path: string;
	/**
	 * The selected ranges, none of them empty. Offsets are in the note's text, or
	 * in the cell's text for a selection in a table cell.
	 */
	ranges: SourceRange[];
}

/** Holds the active editor's selection and tells subscribers when it changes. */
export interface SelectionState {
	/** The selection now, or null when the active editor has none. */
	current(): NoteSelection | null;
	/** Replaces the selection. Subscribers are called only when it differs from the last. */
	publish(selection: NoteSelection | null): void;
	/** Calls `handler` after every change. Returns the stop function. */
	subscribe(handler: SelectionHandler): () => void;
}

/** A table cell, which is in or out of a region as a whole. */
export interface TableCell {
	/** Where the table sits in the note. */
	position: number;
	/** The cell's own text, which is the document of its editor. */
	text: string;
}