/** @file Loads the SQLite engine, `sql.js` with its WebAssembly built in, on first use. */
import type { SqlEngine } from '../types';

/******************************************************************************
 * Declared Variables and Constants
******************************************************************************/

/** The engine being loaded or already loaded, or `null` before first use. */
let loading: Promise<SqlEngine> | null = null;

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Gets the engine, loading it the first time. A load that fails is tried again
 * at the next call.
 *
 * @returns The engine.
 */
export function loadEngine(): Promise<SqlEngine> {
	loading ??= startEngine().catch((error: unknown) => {
		loading = null;
		throw error;
	});
	return loading;
}

/**
 * Evaluates the library and compiles its WebAssembly.
 *
 * @returns The engine.
 */
async function startEngine(): Promise<SqlEngine> {
	const { default: initSqlJs } = await import('sql.js/dist/sql-wasm-inline.js');
	return await initSqlJs();
}