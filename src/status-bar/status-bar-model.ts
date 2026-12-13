/** @file Pure builder of the status bar item's text and tooltip from a note's count. */
import { buildSummary } from '../counting/summary';
import type {
	DisplayOptions,
	NoteCount,
	StatusBarContent
} from '../types';

/**
 * Builds the item's text and tooltip, marking the text `(region)` when the
 * count covers only part of the note.
 *
 * @param count - The active note's count, or `null` when there is no note.
 * @param display - The display settings.
 * @returns The content to show, or `null` when there is no note to show.
 */
export function buildStatusContent(count: NoteCount | null, display: DisplayOptions): StatusBarContent | null {
	if (count === null) {
		return null;
	}
	const { detail, headline } = buildSummary(count, display);
	const inRegion = count.mode !== 'note' && count.headingFound;
	return { text: inRegion ? `${ headline } (region)` : headline, tooltip: detail };
}