/**
 * @file Tests the retention cutoff. The test runner pins the time zone to
 * America/New_York, which the daylight saving cases rely on.
 */

import {
	describe,
	expect,
	it
} from 'vitest';
import {
	isRetention,
	isShorter,
	retentionCutoff
} from './retention';
import type { HistoryRetention } from '../types';

const HOUR = 60 * 60 * 1000;

/**
 * Gets the time of a local date.
 *
 * @param year - The year.
 * @param month - The month, 1 to 12.
 * @param day - The day of the month.
 * @param hour - The hour.
 * @returns Milliseconds since the epoch.
 */
function local(
	year: number,
	month: number,
	day: number,
	hour = 12
): number {
	return new Date(
		year,
		month - 1,
		day,
		hour,
		30
	).getTime();
}

describe('retentionCutoff', () => {
	it.each<[HistoryRetention, number]>([
		['30d', local(
			2026,
			10,
			29
		)],
		['60d', local(
			2026,
			9,
			29
		)],
		['90d', local(
			2026,
			8,
			30
		)],
		['6m', local(
			2026,
			5,
			28
		)],
		['9m', local(
			2026,
			2,
			28
		)],
		['12m', local(
			2025,
			11,
			28
		)]
	])('goes back %s from the local date and time', (retention, expected) => {
		const result = retentionCutoff(local(
			2026,
			11,
			28
		), retention);

		expect(result).toBe(expected);
	});

	it.each<[
		string,
		number,
		HistoryRetention,
		number
	]>([
		[
			'31 August to the end of February',
			local(
				2027,
				8,
				31
			),
			'6m',
			local(
				2027,
				2,
				28
			)
		],
		[
			'31 August to a leap day',
			local(
				2028,
				8,
				31
			),
			'6m',
			local(
				2028,
				2,
				29
			)
		],
		[
			'a leap day to 28 February',
			local(
				2028,
				2,
				29
			),
			'12m',
			local(
				2027,
				2,
				28
			)
		],
		[
			'31 December to the end of March',
			local(
				2026,
				12,
				31
			),
			'9m',
			local(
				2026,
				3,
				31
			)
		],
		[
			'31 October to the end of April',
			local(
				2026,
				10,
				31
			),
			'6m',
			local(
				2026,
				4,
				30
			)
		]
	])('moves %s when the earlier month has no such day', (
		_name,
		now,
		retention,
		expected
	) => {
		expect(retentionCutoff(now, retention)).toBe(expected);
	});

	it('keeps the clock time across a daylight saving change', () => {
		const now = local(
			2027,
			4,
			1
		);

		const result = retentionCutoff(now, '30d');

		expect(result).toBe(local(
			2027,
			3,
			2
		));
		expect(now - result).toBe(30 * 24 * HOUR - HOUR);
	});
});

describe('isRetention', () => {
	it('accepts a stored period and nothing else', () => {
		expect(isRetention('6m')).toBe(true);
		expect(isRetention('constructor')).toBe(false);
		expect(isRetention(6)).toBe(false);
	});
});

describe('isShorter', () => {
	const now = local(
		2026,
		11,
		28
	);

	it('is true when less is kept', () => {
		expect(isShorter(
			'30d',
			'6m',
			now
		)).toBe(true);
	});

	it('is false when the same or more is kept', () => {
		expect(isShorter(
			'6m',
			'6m',
			now
		)).toBe(false);
		expect(isShorter(
			'12m',
			'90d',
			now
		)).toBe(false);
	});
});
