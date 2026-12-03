/**
 * @file The retention periods and the cutoff each one gives, in local time.
 * Imports nothing from Obsidian.
 */

import type { HistoryRetention, RetentionPeriod } from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The period used when none, or an unknown one, is saved. */
export const DEFAULT_RETENTION: HistoryRetention = '90d';

/** Every retention period with its length, shortest first. */
export const RETENTION_PERIODS: Readonly<Record<HistoryRetention, RetentionPeriod>> = Object.freeze({
	'30d': {
		amount: 30,
		label: '30 days',
		unit: 'day'
	},
	'60d': {
		amount: 60,
		label: '60 days',
		unit: 'day'
	},
	'90d': {
		amount: 90,
		label: '90 days',
		unit: 'day'
	},
	'6m': {
		amount: 6,
		label: '6 months',
		unit: 'month'
	},
	'9m': {
		amount: 9,
		label: '9 months',
		unit: 'month'
	},
	'12m': {
		amount: 12,
		label: '12 months',
		unit: 'month'
	}
});

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Tells whether a value names a retention period.
 *
 * @param value - The value to test.
 * @returns `true` when it is one of the stored period values.
 */
export function isRetention(value: unknown): value is HistoryRetention {
	return typeof value === 'string' && Object.keys(RETENTION_PERIODS).includes(value);
}

/**
 * Tells whether one retention period keeps less than another.
 *
 * @param next - The new period.
 * @param previous - The period it replaces.
 * @param now - The current time in milliseconds.
 * @returns `true` when `next` has a later cutoff than `previous`.
 */
export function isShorter(
	next: HistoryRetention,
	previous: HistoryRetention,
	now: number
): boolean {
	return retentionCutoff(now, next) > retentionCutoff(now, previous);
}

/**
 * Computes the oldest end time a session may have and still be kept: the local
 * date and time at `now` minus the period. Days are calendar days. Months are
 * calendar months, using the earlier month's last day when it has no such day.
 *
 * @param now - The current time in milliseconds.
 * @param retention - The retention period.
 * @returns The cutoff in milliseconds.
 */
export function retentionCutoff(now: number, retention: HistoryRetention): number {
	const { amount, unit } = RETENTION_PERIODS[retention];
	const date = new Date(now);
	if (unit === 'day') {
		date.setDate(date.getDate() - amount);
		return date.getTime();
	}
	const day = date.getDate();
	// Moving to the first of the month first means no month can overflow.
	date.setDate(1);
	date.setMonth(date.getMonth() - amount);
	const lastDay = new Date(
		date.getFullYear(),
		date.getMonth() + 1,
		0
	).getDate();
	date.setDate(Math.min(day, lastDay));
	return date.getTime();
}
