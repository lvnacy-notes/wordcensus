/** @file Tests export names, folder paths and CSV text. */

import {
	describe,
	expect,
	it
} from 'vitest';
import {
	MAX_NAME_LENGTH,
	buildCsv,
	checkExportFolder,
	checkExportName,
	defaultExportName,
	exportFileNames,
	normalizeExportFolder
} from './export';
import { V1_SEGMENT_COLUMNS, V1_SESSION_COLUMNS } from './schema';

describe('checkExportName', () => {
	it.each([
		'history',
		'wordcensus-history-2026-06-15',
		'a.b c',
		'Écrits 🖋',
		'x'.repeat(MAX_NAME_LENGTH)
	])('accepts %j', (name) => {
		expect(checkExportName(name)).toBeNull();
	});

	it.each([
		'',
		'a\\b',
		'a/b',
		'a:b',
		'a*b',
		'a?b',
		'a"b',
		'a<b',
		'a>b',
		'a|b',
		'.hidden',
		'trailing.',
		' leading',
		'trailing ',
		'x'.repeat(MAX_NAME_LENGTH + 1)
	])('rejects %j', (name) => {
		expect(checkExportName(name)).not.toBeNull();
	});
});

describe('export folders', () => {
	it.each([
		['', ''],
		['/', ''],
		['Exports/', 'Exports'],
		['/a//b/', 'a/b'],
		['a\\b', 'a/b']
	])('tidies %j to %j', (typed, tidy) => {
		expect(normalizeExportFolder(typed)).toBe(tidy);
	});

	it.each([
		'',
		'Exports',
		'a/b c/d.e'
	])('accepts %j', (folder) => {
		expect(checkExportFolder(folder)).toBeNull();
	});

	it.each([
		'..',
		'a/../b',
		'.config',
		'a/.hidden',
		'a:b',
		'a/b.',
		'a/ b',
		'a /b'
	])('rejects %j', (folder) => {
		expect(checkExportFolder(folder)).not.toBeNull();
	});
});

describe('exportFileNames', () => {
	it('names each chosen file, in a fixed order', () => {
		expect(exportFileNames('h', {
			segments: true,
			sessions: true,
			sqlite: true
		}).map((file) => file.name)).toEqual([
			'h.sqlite',
			'h-sessions.csv',
			'h-segments.csv'
		]);
	});

	it('names nothing when nothing is chosen', () => {
		expect(exportFileNames('h', {
			segments: false,
			sessions: false,
			sqlite: false
		})).toEqual([]);
	});
});

describe('defaultExportName', () => {
	it('uses the local date', () => {
		// 03:00 UTC on 1 July is 30 June in the pinned time zone.
		expect(defaultExportName(Date.UTC(
			2026,
			6,
			1,
			3
		))).toBe('wordcensus-history-2026-06-30');
	});
});

describe('buildCsv', () => {
	/**
	 * Builds a one-column view.
	 *
	 * @param value - The cell.
	 * @returns The CSV line of the cell.
	 */
	function cell(value: number | string | null): string {
		return buildCsv({ columns: ['c'], rows: [[value]] }).split('\r\n')[1] ?? '';
	}

	it('writes a header row, and only that for no rows', () => {
		expect(buildCsv({ columns: ['a', 'b'], rows: [] })).toBe('a,b\r\n');
	});

	it.each([
		['plain', 'plain'],
		['a,b', '"a,b"'],
		['say "hi"', '"say ""hi"""'],
		['two\nlines', '"two\nlines"'],
		['two\rlines', '"two\rlines"'],
		['', '']
	])('writes %j as %j', (value, written) => {
		expect(cell(value)).toBe(written);
	});

	it.each([
		['=1+1', "'=1+1"],
		['+1', "'+1"],
		['-draft', "'-draft"],
		['@sum', "'@sum"],
		['=A1,B1', '"\'=A1,B1"'],
		['a=b', 'a=b']
	])('guards the text %j as %j', (value, written) => {
		expect(cell(value)).toBe(written);
	});

	it('leaves negative numbers and fractions as they are', () => {
		expect(cell(-12)).toBe('-12');
		expect(cell(10.5)).toBe('10.5');
		expect(cell(0)).toBe('0');
	});

	it('writes an empty cell for null', () => {
		expect(buildCsv({ columns: ['a', 'b'], rows: [[null, 1]] })).toBe('a,b\r\n,1\r\n');
	});

	it('adds ISO columns after the session time columns, empty for a null time', () => {
		const row = V1_SESSION_COLUMNS.map((column) => {
			if (column === 'started_at') {
				return 0;
			}
			return column === 'last_active_at' ? 1_781_524_800_000 : null;
		});

		const [header, line] = buildCsv({ columns: [...V1_SESSION_COLUMNS], rows: [row] }).split('\r\n');

		expect(header?.split(',').slice(0, 9)).toEqual([
			'id',
			'device_id',
			'started_at',
			'ended_at',
			'last_active_at',
			'started_at_iso',
			'ended_at_iso',
			'last_active_at_iso',
			'running_ms'
		]);
		expect(line?.split(',').slice(2, 8)).toEqual([
			'0',
			'',
			'1781524800000',
			'1970-01-01T00:00:00.000Z',
			'',
			'2026-06-15T12:00:00.000Z'
		]);
		expect(header?.split(',')).toHaveLength(V1_SESSION_COLUMNS.length + 3);
		expect(line?.split(',')).toHaveLength(V1_SESSION_COLUMNS.length + 3);
	});

	it('adds two ISO columns to segments', () => {
		const header = buildCsv({ columns: [...V1_SEGMENT_COLUMNS], rows: [] }).trim().split(',');

		expect(header.slice(3, 8)).toEqual([
			'started_at',
			'ended_at',
			'started_at_iso',
			'ended_at_iso',
			'running_ms'
		]);
		expect(header).toHaveLength(V1_SEGMENT_COLUMNS.length + 2);
	});

	it('leaves a time that is out of range empty', () => {
		expect(buildCsv({ columns: ['started_at'], rows: [[9e18]] })).toBe('started_at,started_at_iso\r\n9000000000000000000,\r\n');
	});
});
