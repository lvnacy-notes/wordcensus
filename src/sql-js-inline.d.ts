/** @file Types for the single-file build of sql.js, which the package ships without any. */

declare module 'sql.js/dist/sql-wasm-inline.js' {
	import initSqlJs from 'sql.js';

	export default initSqlJs;
}
