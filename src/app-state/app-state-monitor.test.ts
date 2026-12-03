/** @file Tests when the app state monitor reports a change. */
import {
	describe,
	expect,
	it
} from 'vitest';
import { BLUR_DELAY_MS, createAppStateMonitor } from './app-state-monitor';
import type { AppState, WindowState } from '../types';

/**
 * Creates a monitor over windows and a delay that the test drives.
 *
 * @param windows - The windows at the start.
 * @returns The monitor with the controls and what it reported.
 */
function buildHarness(windows: WindowState[] = [{ focused: true, hidden: false }]) {
	let current = windows;
	let blur: () => void = () => undefined;
	let change: () => void = () => undefined;
	let waiting: { delayMs: number; run: () => void } | null = null;
	const states: AppState[] = [];
	let blurs = 0;
	const monitor = createAppStateMonitor({
		defer: (run, delayMs) => {
			const deferred = { delayMs, run };
			waiting = deferred;
			return () => {
				if (waiting === deferred) {
					waiting = null;
				}
			};
		},
		onBlur: (handler) => {
			blur = handler;
		},
		onChange: (handler) => {
			change = handler;
		},
		read: () => current
	});
	monitor.onChange((state) => states.push(state));
	monitor.onBlur(() => {
		blurs += 1;
	});
	return {
		blur: () => blur(),
		blurs: () => blurs,
		change: () => change(),
		elapse: () => {
			const due = waiting;
			waiting = null;
			due?.run();
		},
		monitor,
		set: (next: WindowState[]) => {
			current = next;
		},
		states,
		waiting: () => waiting?.delayMs ?? null
	};
}

describe('createAppStateMonitor', () => {
	it('starts in the state the windows are in, reporting nothing', () => {
		const harness = buildHarness([{ focused: false, hidden: false }]);

		expect(harness.monitor.current()).toBe('unfocused');
		expect(harness.states).toEqual([]);
	});

	it('reports a loss of focus at once, and judges the state after the delay', () => {
		const harness = buildHarness();
		harness.set([{ focused: false, hidden: false }]);

		harness.blur();
		const early = [...harness.states];
		const delay = harness.waiting();
		harness.elapse();

		expect(harness.blurs()).toBe(1);
		expect(early).toEqual([]);
		expect(delay).toBe(BLUR_DELAY_MS);
		expect(harness.states).toEqual(['unfocused']);
		expect(harness.monitor.current()).toBe('unfocused');
	});

	it('reports no change when focus moves to another window', () => {
		const harness = buildHarness();
		harness.set([{ focused: false, hidden: false }, { focused: false, hidden: false }]);
		harness.blur();
		harness.set([{ focused: false, hidden: false }, { focused: true, hidden: false }]);

		harness.change();
		harness.elapse();

		expect(harness.states).toEqual([]);
	});

	it('judges a change of visibility at once and drops the waiting judgement', () => {
		const harness = buildHarness();
		harness.set([{ focused: false, hidden: false }]);
		harness.blur();
		harness.set([{ focused: false, hidden: true }]);

		harness.change();

		expect(harness.states).toEqual(['background']);
		expect(harness.waiting()).toBeNull();
	});

	it('reports each state once', () => {
		const harness = buildHarness();
		harness.set([{ focused: false, hidden: true }]);

		harness.change();
		harness.change();
		harness.set([{ focused: true, hidden: false }]);
		harness.change();

		expect(harness.states).toEqual(['background', 'active']);
	});

	it('stops waiting and reporting once disposed', () => {
		const harness = buildHarness();
		harness.set([{ focused: false, hidden: false }]);
		harness.blur();

		harness.monitor.dispose();
		harness.change();
		harness.blur();

		expect(harness.states).toEqual([]);
		expect(harness.blurs()).toBe(1);
	});
});
