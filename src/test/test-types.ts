/**
 * Exported types and interfaces used only by tests.
 */

import type {
	DriverEnvironment,
	Persistence,
	RegionSnapshot
} from '../types';

export interface FakeEnvironment extends DriverEnvironment {
	cancelled: number;
	goToBackground(): void;
	/** The figures held for each note, as `snapshot` gives them. */
	notes: Map<string, RegionSnapshot>;
	notices: string[];
	returnToForeground(): void;
	scheduled: number;
	tick(): void;
	time: number;
}

export interface FakePersistence {
	persistence: Persistence;
	saved: unknown[];
}