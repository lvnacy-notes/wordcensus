/**
 * @file The version 1 contract: a fixed set of queries and helper calls on a
 * database written at the first schema version and brought up by every
 * migration. Column names, their order, types, units and null behaviour must
 * match what is stored here. A failure means a breaking change to the API,
 * which needs a new version.
 */
import initSqlJs from 'sql.js';
import {
	beforeAll,
	describe,
	expect,
	it
} from 'vitest';
import { createApiV1 } from './api-v1';
import { MIGRATIONS, upgradeSchema } from '../schema';
import { createSqliteRepository } from '../sqlite-repository';
import { fakeHistoryFiles, fakeScheduler } from '../../test/history-fakes';
import type {
	ApiV1,
	QueryRow,
	SessionRepository
} from '../../types';

/** Rows as version 1 of the schema holds them, written as literal SQL so that later writers cannot change them. */
const FIRST_SCHEMA_ROWS = `
	INSERT INTO sessions VALUES (
		'complete', 'device-1', 1781524800000, 1781525400000, 1781525400000, 540000, 60000, 120000,
		'Drafts/Chapter.md', 'Chapter', 'heading', 'Draft', 1000, 1090, 90, 10.0,
		5000, 5450, 450, 4000, 4360, 360, 7000, 7630, 630, 6000, 6540, 540,
		250, 4, 0, 1, 0, 'markers_added'
	);
	INSERT INTO session_segments VALUES (
		'complete', 1, 'active', 1781524800000, 1781525160000, 360000, 1000, 1060,
		5000, 5300, 4000, 4240, 7000, 7420, 6000, 6360
	);
	INSERT INTO session_segments VALUES (
		'complete', 2, 'unfocused', 1781525160000, 1781525220000, 60000, 1060, 1070,
		5300, 5350, 4240, 4280, 7420, 7490, 6360, 6420
	);
	INSERT INTO session_segments VALUES (
		'complete', 3, 'background', 1781525220000, 1781525340000, 120000, NULL, NULL,
		NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
	);
	INSERT INTO sessions VALUES (
		'unbound', 'device-1', 1781611200000, NULL, 1781611260000, 60000, 0, 0,
		NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
		NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
		250, NULL, NULL, NULL, NULL, NULL
	);
`;

const SESSION_COMPLETE: QueryRow = {
	id: 'complete',
	device_id: 'device-1',
	started_at: 1781524800000,
	ended_at: 1781525400000,
	last_active_at: 1781525400000,
	running_ms: 540000,
	unfocused_ms: 60000,
	background_ms: 120000,
	note_path: 'Drafts/Chapter.md',
	note_title: 'Chapter',
	region_mode: 'heading',
	heading: 'Draft',
	baseline_words: 1000,
	final_words: 1090,
	net_words: 90,
	words_per_minute: 10,
	baseline_characters: 5000,
	final_characters: 5450,
	net_characters: 450,
	baseline_characters_no_spaces: 4000,
	final_characters_no_spaces: 4360,
	net_characters_no_spaces: 360,
	baseline_characters_formatted: 7000,
	final_characters_formatted: 7630,
	net_characters_formatted: 630,
	baseline_characters_formatted_no_spaces: 6000,
	final_characters_formatted_no_spaces: 6540,
	net_characters_formatted_no_spaces: 540,
	words_per_page: 250,
	pages: 4,
	include_code_blocks: 0,
	include_footnotes: 1,
	include_embeds: 0,
	flag_reason: 'markers_added'
};

/** A session with no note and no end: every column that cannot be determined is null. */
const SESSION_UNBOUND: QueryRow = {
	...Object.fromEntries(Object.keys(SESSION_COMPLETE).map((column) => [column, null])),
	id: 'unbound',
	device_id: 'device-1',
	started_at: 1781611200000,
	last_active_at: 1781611260000,
	running_ms: 60000,
	unfocused_ms: 0,
	background_ms: 0,
	words_per_page: 250
};

const SEGMENT_COLUMNS = [
	'session_id',
	'seq',
	'app_state',
	'started_at',
	'ended_at',
	'running_ms',
	'start_words',
	'end_words',
	'start_characters',
	'end_characters',
	'start_characters_no_spaces',
	'end_characters_no_spaces',
	'start_characters_formatted',
	'end_characters_formatted',
	'start_characters_formatted_no_spaces',
	'end_characters_formatted_no_spaces'
];

let api: ApiV1;
let repository: SessionRepository;

beforeAll(async () => {
	const engine = await initSqlJs();
	const first = new engine.Database();
	upgradeSchema(first, MIGRATIONS.slice(0, 1));
	first.run(FIRST_SCHEMA_ROWS);
	const files = fakeHistoryFiles();
	files.contents.set('history-device-1.db', first.export());
	first.close();
	const scheduler = fakeScheduler();
	repository = createSqliteRepository({
		cutoff: () => 0,
		deviceId: 'device-1',
		files,
		loadEngine: () => Promise.resolve(engine),
		notify: () => undefined,
		now: () => 0,
		schedule: (handler, delayMs) => scheduler.schedule(handler, delayMs)
	});
	api = createApiV1(repository);
});

describe('the version 1 contract', () => {
	it('has the two methods', () => {
		expect(Object.keys(api).sort()).toEqual(['query', 'sessions']);
	});

	it('gives v1_sessions its columns, in order, with their types, units and nulls', async () => {
		const rows = await api.query('SELECT * FROM v1_sessions ORDER BY started_at');

		expect(rows).toStrictEqual([SESSION_COMPLETE, SESSION_UNBOUND]);
		expect(Object.keys(rows[0] ?? {})).toEqual(Object.keys(SESSION_COMPLETE));
	});

	it('stores words_per_minute as a real number and the rest of the numbers as integers', async () => {
		const [types] = await api.query("SELECT typeof(words_per_minute) AS rate, typeof(net_words) AS words, typeof(started_at) AS time, typeof(include_footnotes) AS flag, typeof(id) AS id FROM v1_sessions WHERE id = 'complete'");

		expect(types).toEqual({
			flag: 'integer',
			id: 'text',
			rate: 'real',
			time: 'integer',
			words: 'integer'
		});
	});

	it('gives v1_segments its columns, in order, with their types, units and nulls', async () => {
		const rows = await api.query('SELECT * FROM v1_segments ORDER BY session_id, seq');

		expect(Object.keys(rows[0] ?? {})).toEqual(SEGMENT_COLUMNS);
		expect(rows.map((row) => Object.values(row))).toStrictEqual([[
			'complete',
			1,
			'active',
			1781524800000,
			1781525160000,
			360000,
			1000,
			1060,
			5000,
			5300,
			4000,
			4240,
			7000,
			7420,
			6000,
			6360
		], [
			'complete',
			2,
			'unfocused',
			1781525160000,
			1781525220000,
			60000,
			1060,
			1070,
			5300,
			5350,
			4240,
			4280,
			7420,
			7490,
			6360,
			6420
		], [
			'complete',
			3,
			'background',
			1781525220000,
			1781525340000,
			120000,
			...Array.from({ length: 10 }, () => null)
		]]);
	});

	it('answers a fixed query over both views', async () => {
		const rows = await api.query("SELECT date(s.started_at / 1000, 'unixepoch') AS day, SUM(g.running_ms) AS ms FROM v1_sessions s JOIN v1_segments g ON g.session_id = s.id WHERE g.app_state = ? GROUP BY day", ['active']);

		expect(rows).toEqual([{ day: '2026-06-15', ms: 360000 }]);
	});

	it.each([
		[undefined, ['complete', 'unbound']],
		[{ path: 'Drafts/Chapter.md' }, ['complete']],
		[{ path: 'Drafts/chapter.md' }, []],
		// `from` and `to` are inclusive, on the end, or the last active time of an open session.
		[{ from: 1781525400000 }, ['complete', 'unbound']],
		[{ from: 1781525400001 }, ['unbound']],
		[{ to: 1781525400000 }, ['complete']],
		[{ to: 1781525399999 }, []],
		[{ from: 1781611260000, to: 1781611260000 }, ['unbound']]
	])('answers sessions(%j) oldest first', async (filter, ids) => {
		const rows = await api.sessions(filter);

		expect(rows.map((row) => row.id)).toEqual(ids);
		expect(rows.every((row) => Object.keys(row).length === Object.keys(SESSION_COMPLETE).length)).toBe(true);
	});
});