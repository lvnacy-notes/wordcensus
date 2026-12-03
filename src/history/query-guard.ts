/** @file Checks that SQL from the query API is a single read statement. Imports nothing from Obsidian. */

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** A quoted string or identifier. */
const QUOTED = /^(?:'[^']*'|"[^"]*"|`[^`]*`|\[[^\]]*\])/;

/** Whitespace or a comment. */
const SKIPPABLE = /^(?:\s+|--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))/;

/** A keyword or bare identifier. */
const WORD = /^[A-Za-z_]+/;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Checks that `sql` is one statement beginning with `SELECT` or `WITH`.
 * Trailing semicolons and comments are allowed. A statement that begins with
 * `WITH` and then writes passes this check, and is refused by the read-only
 * pragma it runs under.
 *
 * @param sql - The statement to check.
 * @returns Why the statement is rejected, or `null` when it is accepted.
 */
export function checkReadOnlySql(sql: string): string | null {
	let rest = sql;
	let first: string | null = null;
	let ended = false;
	while (rest !== '') {
		const skipped = SKIPPABLE.exec(rest);
		if (skipped !== null) {
			rest = rest.slice(skipped[0].length);
			continue;
		}
		if (rest.startsWith(';')) {
			ended = true;
			rest = rest.slice(1);
			continue;
		}
		if (ended) {
			return 'Only one statement is allowed.';
		}
		const word = WORD.exec(rest);
		first ??= word?.[0].toLowerCase() ?? rest.charAt(0);
		const token = QUOTED.exec(rest) ?? word;
		rest = rest.slice(token?.[0].length ?? 1);
	}
	return first === 'select' || first === 'with'
		? null
		: 'Only SELECT and WITH statements are allowed.';
}
