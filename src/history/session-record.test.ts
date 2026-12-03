/** @file Tests the record built from a session. */

import {
	describe,
	expect,
	it
} from 'vitest';
import { buildSessionRecord } from './session-record';
import { buildSession,buildSnapshot } from '../test/fakes';

const MINUTE = 60_000;
const T0 = 1_000_000;
const DETAILS = {
	at: T0 + 10 * MINUTE,
	deviceId: 'device-1',
	endedAt: null
};

describe('buildSessionRecord', () => {
	it('builds every column from the session', () => {
		const session = buildSession({
			baseline: buildSnapshot(100),
			latest: buildSnapshot(700, { heading: 'Draft',mode: 'heading' }),
			segments: [
				[
					'active',
					T0,
					T0 + 2 * MINUTE
				],
				[
					'unfocused',
					T0 + 2 * MINUTE,
					T0 + 3 * MINUTE
				],
				[
					'background',
					T0 + 5 * MINUTE,
					T0 + 6 * MINUTE
				]
			]
		});

		const record = buildSessionRecord(session, DETAILS);

		expect(record?.session).toEqual({
			background_ms: MINUTE,
			baseline_characters: 500,
			baseline_characters_formatted: 700,
			baseline_characters_formatted_no_spaces: 600,
			baseline_characters_no_spaces: 400,
			baseline_words: 100,
			device_id: 'device-1',
			ended_at: null,
			final_characters: 3500,
			final_characters_formatted: 4900,
			final_characters_formatted_no_spaces: 4200,
			final_characters_no_spaces: 2800,
			final_words: 700,
			flag_reason: null,
			heading: 'Draft',
			id: 'session-1',
			include_code_blocks: 0,
			include_embeds: 0,
			include_footnotes: 1,
			last_active_at: T0 + 6 * MINUTE,
			net_characters: 3000,
			net_characters_formatted: 4200,
			net_characters_formatted_no_spaces: 3600,
			net_characters_no_spaces: 2400,
			net_words: 600,
			note_path: 'Drafts/Chapter.md',
			note_title: 'Chapter',
			pages: 3,
			region_mode: 'heading',
			running_ms: 4 * MINUTE,
			started_at: T0,
			unfocused_ms: MINUTE,
			words_per_minute: 150,
			words_per_page: 250
		});
	});

	it('numbers the segments from one, with each one\'s time and boundary counts', () => {
		const session = buildSession({ segments: [[
			'active',
			T0,
			T0 + 1000
		],[
			'background',
			T0 + 1000,
			T0 + 4000
		]] });

		const record = buildSessionRecord(session, DETAILS);

		expect(record?.segments).toMatchObject([{
			app_state: 'active',
			running_ms: 1000,
			seq: 1,
			session_id: 'session-1'
		},{
			app_state: 'background',
			running_ms: 3000,
			seq: 2,
			start_words: 100,
			end_words: 100
		}]);
	});

	it('takes an open segment to end at the time of the record', () => {
		const session = buildSession({running: T0, segments: [[
			'active',
			T0,
			null
		]]});

		const record = buildSessionRecord(session, DETAILS);

		expect(record?.session.running_ms).toBe(10 * MINUTE);
		expect(record?.session.last_active_at).toBe(DETAILS.at);
		expect(record?.segments).toHaveLength(1);
	});

	it('leaves note and count columns null for a session with no note', () => {
		const session = buildSession({
			baseline: null,
			latest: null,
			path: null
		});

		const record = buildSessionRecord(session, DETAILS);

		expect(record?.session).toMatchObject({
			baseline_words: null,
			final_characters: null,
			final_words: null,
			heading: null,
			net_words: null,
			note_path: null,
			note_title: null,
			pages: null,
			region_mode: null,
			words_per_minute: null
		});
	});

	it('has final and net figures of null when the region is missing at the end', () => {
		const session = buildSession({ latest: buildSnapshot(null, { mode: 'heading' }) });

		const record = buildSessionRecord(session, DETAILS);

		expect(record?.session).toMatchObject({
			baseline_words: 100,
			final_words: null,
			net_characters: null,
			net_words: null,
			pages: null,
			words_per_minute: null
		});
	});

	it('has net figures of null when the region was missing at the start', () => {
		const session = buildSession({ baseline: buildSnapshot(null) });

		const record = buildSessionRecord(session, DETAILS);

		expect(record?.session).toMatchObject({
			baseline_words: null,
			final_words: 100,
			net_words: null
		});
	});

	it('has a rate of zero when words were removed', () => {
		const session = buildSession({ latest: buildSnapshot(40) });

		const record = buildSessionRecord(session, DETAILS);

		expect(record?.session.net_words).toBe(-60);
		expect(record?.session.words_per_minute).toBe(0);
	});

	it('has a rate of zero when no time ran', () => {
		const session = buildSession({ segments: [] });

		const record = buildSessionRecord(session, DETAILS);

		expect(record?.session.running_ms).toBe(0);
		expect(record?.session.words_per_minute).toBe(0);
	});

	it('names the flag reason and the end time', () => {
		const session = buildSession({ flags: { markersAdded: true, markersRemoved: true } });

		const record = buildSessionRecord(session, { ...DETAILS, endedAt: T0 + 7 * MINUTE });

		expect(record?.session.flag_reason).toBe('markers_added,markers_removed');
		expect(record?.session.ended_at).toBe(T0 + 7 * MINUTE);
	});

	it('leaves the counting columns null when the session kept no settings', () => {
		const session = buildSession({ counting: null });

		const record = buildSessionRecord(session, DETAILS);

		expect(record?.session.include_code_blocks).toBeNull();
		expect(record?.session.include_footnotes).toBeNull();
	});

	it('builds nothing for an unrecorded session', () => {
		const session = buildSession({});
		delete session.log;

		expect(buildSessionRecord(session, DETAILS)).toBeNull();
	});
});
