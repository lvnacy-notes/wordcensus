/** @file Tests how window states combine into one app state. */
import {
	describe,
	expect,
	it
} from 'vitest';
import { combineAppState } from './app-state';
import type { AppState, WindowState } from '../types';

const FOCUSED: WindowState = { focused: true, hidden: false };
const VISIBLE: WindowState = { focused: false, hidden: false };
const HIDDEN: WindowState = { focused: false, hidden: true };

describe('combineAppState', () => {
	it.each<[
		string,
		WindowState[],
		AppState
	]>([
		[
			'one focused window',
			[FOCUSED],
			'active'
		],
		[
			'one visible window without focus',
			[VISIBLE],
			'unfocused'
		],
		[
			'one hidden window',
			[HIDDEN],
			'background'
		],
		[
			'a focused popout beside a hidden main window',
			[HIDDEN, FOCUSED],
			'active'
		],
		[
			'a visible popout beside a hidden main window',
			[HIDDEN, VISIBLE],
			'unfocused'
		],
		[
			'every window hidden',
			[HIDDEN, HIDDEN],
			'background'
		],
		[
			'a hidden window that still reports focus',
			[{ focused: true, hidden: true }],
			'background'
		]
	])('judges %s', (
		_name,
		windows,
		state
	) => {
		expect(combineAppState(windows)).toBe(state);
	});
});
