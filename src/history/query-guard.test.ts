/** @file Tests which statements the query API accepts. */

import {
	describe,
	expect,
	it
} from 'vitest';
import { checkReadOnlySql } from './query-guard';

describe('checkReadOnlySql', () => {
	it.each([
		'SELECT 1',
		'  select * from v1_sessions;  ',
		'WITH days AS (SELECT 1) SELECT * FROM days',
		'-- a note\nSELECT 1 -- trailing',
		'/* a note */ SELECT 1; /* and after */ ;',
		'SELECT \';\' AS "a;b", [c;d] FROM t',
		'SELECT 1 /* unterminated'
	])('accepts %s', (sql) => {
		expect(checkReadOnlySql(sql)).toBeNull();
	});

	it.each([
		'INSERT INTO sessions (id) VALUES (1)',
		'UPDATE sessions SET id = 1',
		'DELETE FROM sessions',
		'DROP TABLE sessions',
		'PRAGMA query_only = OFF',
		'ATTACH DATABASE \'x\' AS y',
		'BEGIN',
		'',
		'-- nothing here',
		'(SELECT 1)'
	])('rejects %s', (sql) => {
		expect(checkReadOnlySql(sql)).toBe('Only SELECT and WITH statements are allowed.');
	});

	it.each([
		'SELECT 1; DELETE FROM sessions',
		'SELECT 1;; SELECT 2',
		'SELECT \'a\'; PRAGMA query_only = OFF'
	])('rejects the second statement of %s', (sql) => {
		expect(checkReadOnlySql(sql)).toBe('Only one statement is allowed.');
	});
});
