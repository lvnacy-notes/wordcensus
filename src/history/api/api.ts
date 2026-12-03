/** @file The plugin's public API: one namespace for each exposed version. Imports nothing from Obsidian. */
import { createApiV1 } from './api-v1';
import type { PluginApi, SessionRepository } from '../../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Creates the API.
 *
 * @param repository - The history every version reads.
 * @returns The exposed version names and each version.
 */
export function createApi(repository: SessionRepository): PluginApi {
	return Object.freeze({ v1: createApiV1(repository), versions: Object.freeze(['v1']) });
}