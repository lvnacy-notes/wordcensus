/** @file Exported interfaces of the running plugin. */

/******************************************************************************
 * Interfaces
 *****************************************************************************/

/** The running plugin, as `main.ts` sees it. */
export interface Runtime {
	/** Stops the timer and saves state. Everything registered with Obsidian is released by Obsidian itself. */
	stop(): Promise<void>;
}