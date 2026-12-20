/** @file Tests a running session when a block changes which text is included: note reading, baselines, panel and block together. */
import {
	describe,
	expect,
	it
} from 'vitest';
import { buildBlockLines } from '../block/block-lines';
import { findBlockSettings } from '../block/block-model';
import { countChoices } from '../counting/choices';
import { describeNote } from '../counting/note-count';
import { buildPanelModel } from '../panel/panel-model';
import { createTimer, startTimer } from '../timer/timer';
import { buildSettings } from './fakes';
import type { NoteText } from '../types';

const T0 = 1_000_000;

/** Three words of prose, then code (2 words), a footnote definition (2), an embed (1), inline code (1) and a comment (1). */
const START = [
	'one two three[^1]',
	'',
	'```',
	'code words',
	'```',
	'',
	'![[embedded]]',
	'',
	'[^1]: foot note',
	'',
	'`tick`',
	'',
	'%% aside %%'
].join('\n');

/** Two words of prose written since the session started. */
const WRITTEN = `four five\n\n${ START }`;

/**
 * Reads a note's text as the plugin does.
 *
 * @param text - The note's text.
 * @returns The note, with the settings its blocks set.
 */
function read(text: string): NoteText {
	return {
		blockSettings: findBlockSettings(text),
		headingOverride: null,
		path: 'a.md',
		text,
		title: 'a'
	};
}

describe('an include setting set in a block mid-session', () => {
	it.each([
		[
			'include-code-blocks: true',
			'7',
			'9'
		],
		[
			'include-footnotes: false',
			'7',
			'5'
		],
		[
			'include-embeds: true',
			'7',
			'8'
		],
		[
			'include-inline-code: true',
			'7',
			'8'
		],
		[
			'include-comments: true',
			'7',
			'8'
		]
	])('%s changes Region words from %s to %s and leaves Words written alone', (line, before, after) => {
		const saved = buildSettings();
		const timer = startTimer(
			{ ...createTimer(), mode: 'session' },
			T0,
			{ baselines: countChoices(read(START), saved), path: 'a.md' }
		);
		const changed = `${ WRITTEN }\n\n\`\`\`wordcount\n${ line }\n\`\`\``;

		/**
		 * Builds what the panel and a block show for a note's text.
		 *
		 * @param text - The note's text.
		 * @returns The block's lines and the panel's rows.
		 */
		const show = (text: string) => {
			const note = describeNote(read(text), saved);
			const block = buildBlockLines({
				block: {
					count: note.count,
					selection: null,
					settings: note.settings
				},
				display: ['session-words'],
				session: {
					count: note.count,
					notePath: 'a.md',
					now: T0,
					settings: note.settings,
					timer
				}
			});
			const { rows } = buildPanelModel({
				active: note,
				bound: note,
				now: T0,
				settings: saved,
				timer
			});
			return { block, rows };
		};

		const first = show(WRITTEN);
		const second = show(changed);

		expect(first.rows).toContainEqual({ label: 'Region words', value: before });
		expect(second.rows).toContainEqual({ label: 'Region words', value: after });
		expect(second.rows).toContainEqual({ label: 'Words written', value: '+2' });
		expect(second.block[0]?.text).toBe('2 words this session');
	});
});
