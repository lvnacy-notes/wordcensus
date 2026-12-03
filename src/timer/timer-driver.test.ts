import {
	describe,
	expect,
	it
} from 'vitest';
import { createStore } from '../settings/store';
import { freezeTimer, isCountdownFinished } from './timer';
import { createTimerDriver } from './timer-driver';
import type {
	SessionEvent,
	SessionStart,
	Store,
	TimerDriver
} from '../types';
import {
	buildSnapshot,
	fakeEnvironment,
	fakePersistence
} from '../test/fakes';
import { DEFAULT_COUNTING, type FakeEnvironment } from '../test/test-types';

const ONE_MINUTE = 60_000;

interface Harness {
	driver: TimerDriver;
	environment: FakeEnvironment;
	saved: unknown[];
	store: Store;
}

async function buildHarness(initial: unknown = undefined): Promise<Harness> {
	const { persistence, saved } = fakePersistence(initial);
	const environment = fakeEnvironment();
	const store = createStore(persistence, () => environment.time);
	await store.load();
	const driver = createTimerDriver(store, environment);
	driver.begin();
	return {
		driver,
		environment,
		saved,
		store
	};
}

describe('createTimerDriver', () => {
	describe('ticking', () => {
		it('ticks only while a run is running', async () => {
			const { driver, environment } = await buildHarness();

			driver.start();
			driver.pause();

			expect(environment.scheduled).toBe(1);
			expect(environment.cancelled).toBe(1);
		});

		it('keeps ticking when the selected mode changes away from a running run', async () => {
			const { driver, environment } = await buildHarness();
			driver.start();

			driver.selectMode('countdown');

			expect(environment.cancelled).toBe(0);
		});

		it('tells subscribers about every tick, and stops once they unsubscribe', async () => {
			const { driver, environment } = await buildHarness();
			let calls = 0;
			const unsubscribe = driver.subscribe(() => {
				calls += 1;
			});
			driver.start();
			const afterStart = calls;

			environment.tick();
			environment.tick();
			unsubscribe();
			environment.tick();

			expect(calls - afterStart).toBe(2);
		});
	});

	describe('countdown reaching zero', () => {
		it('stops the countdown, notifies once and stops ticking', async () => {
			const {
				driver,
				environment,
				store
			} = await buildHarness();
			driver.setCountdownDuration(ONE_MINUTE);
			driver.selectMode('countdown');
			driver.start();

			environment.time += ONE_MINUTE;
			environment.tick();
			environment.tick();

			expect(isCountdownFinished(store.timer.countdown)).toBe(true);
			expect(environment.notices).toEqual(['Word Census: countdown finished.']);
			expect(environment.cancelled).toBe(1);
		});

		it('lands on zero when the app returns to the foreground long after the end', async () => {
			const {
				driver,
				environment,
				store
			} = await buildHarness();
			driver.setCountdownDuration(ONE_MINUTE);
			driver.selectMode('countdown');
			driver.start();

			environment.time += 10 * ONE_MINUTE;
			environment.returnToForeground();

			expect(store.timer.countdown.accumulatedMs).toBe(ONE_MINUTE);
			expect(environment.notices).toEqual(['Word Census: countdown finished.']);
		});
	});

	describe('saving', () => {
		it('saves the timer after a user action when the timer is being kept', async () => {
			const {
				driver,
				environment,
				saved,
				store
			} = await buildHarness({ keepTimerState: true });

			driver.start();

			expect(saved).toEqual([{ ...store.settings, timer: freezeTimer(store.timer, environment.time) }]);
		});

		it('saves the elapsed time of a running timer when the app goes to the background', async () => {
			const {
				driver,
				environment,
				saved
			} = await buildHarness({ keepTimerState: true });
			driver.start();

			environment.time += 5000;
			environment.goToBackground();

			const lastSave = saved[saved.length - 1] as { timer: { stopwatch: { accumulatedMs: number; startedAt: number | null } } };
			expect(lastSave.timer.stopwatch).toEqual({ accumulatedMs: 5000, startedAt: null });
		});

		it('tells the user when saving fails', async () => {
			const {
				driver,
				environment,
				store
			} = await buildHarness();
			store.save = () => Promise.reject(new Error('disk full'));

			driver.start();
			await Promise.resolve();

			expect(environment.notices).toEqual(['Word Census: failed to save the timer.']);
		});
	});

	describe('a note being moved or deleted', () => {
		const NOTE: SessionStart = {
			counting: DEFAULT_COUNTING,
			path: 'Drafts/Draft.md',
			snapshot: buildSnapshot(100)
		};

		it('follows the session\'s note when its folder is renamed, and saves', async () => {
			const {
				driver,
				saved,
				store
			} = await buildHarness({ keepTimerState: true });
			driver.selectMode('session');
			driver.start(NOTE);
			const savesBefore = saved.length;

			driver.rebind('Drafts', 'Novel');

			expect(store.timer.session.binding).toMatchObject({ baselineWords: 100, path: 'Novel/Draft.md' });
			expect(saved.length).toBe(savesBefore + 1);
		});

		it('does nothing, and saves nothing, when another note is moved', async () => {
			const { driver, saved } = await buildHarness({ keepTimerState: true });
			driver.selectMode('session');
			driver.start(NOTE);
			const savesBefore = saved.length;

			driver.rebind('Other.md', 'Moved.md');

			expect(saved.length).toBe(savesBefore);
		});

		it('ends the session when its note is deleted: paused, unbound, figures kept, user told', async () => {
			const {
				driver,
				environment,
				store
			} = await buildHarness();
			driver.selectMode('session');
			driver.start(NOTE);
			environment.time += 2 * ONE_MINUTE;
			environment.notes.set('Drafts/Draft.md', buildSnapshot(160));

			driver.endSession('Drafts/Draft.md');

			expect(store.timer.session).toEqual({
				accumulatedMs: 2 * ONE_MINUTE,
				binding: null,
				result: {
					path: 'Drafts/Draft.md',
					wordsPerMinute: 30,
					wordsWritten: 60
				},
				startedAt: null
			});
			expect(environment.notices).toEqual(['Word Census: the session\'s note was deleted, so the session has ended.']);
			expect(environment.cancelled).toBe(1);
		});

		it('tells subscribers when the session ends', async () => {
			const { driver } = await buildHarness();
			driver.selectMode('session');
			driver.start(NOTE);
			let calls = 0;
			driver.subscribe(() => {
				calls += 1;
			});

			driver.endSession('Drafts');

			expect(calls).toBe(1);
		});

		it('says nothing when the deleted note is not the session\'s', async () => {
			const { driver, environment } = await buildHarness();
			driver.selectMode('session');
			driver.start(NOTE);

			driver.endSession('Other.md');

			expect(environment.notices).toEqual([]);
		});
	});

	describe('a recorded session', () => {
		const NOTE: SessionStart = {
			counting: DEFAULT_COUNTING,
			path: 'Draft.md',
			snapshot: buildSnapshot(100)
		};

		/** A harness with recording on, the session mode selected and every event noted. */
		async function buildRecording(initial: unknown = undefined): Promise<Harness & { events: SessionEvent[] }> {
			const harness = await buildHarness(initial);
			harness.environment.recording = true;
			harness.environment.notes.set(NOTE.path, NOTE.snapshot);
			harness.driver.selectMode('session');
			const events: SessionEvent[] = [];
			harness.driver.onSession((event) => events.push(event));
			return { ...harness, events };
		}

		describe('starting', () => {
			it('gets an id, its counting settings, its baselines and an open segment', async () => {
				const {
					driver,
					environment,
					events,
					store
				} = await buildRecording();

				driver.start(NOTE);

				expect(store.timer.session.log?.id).toBe('session-1');
				expect(store.timer.session.counting).toEqual(DEFAULT_COUNTING);
				expect(store.timer.session.binding).toEqual({
					baselineCharacters: {
						characters: 500,
						charactersFormatted: 700,
						charactersFormattedNoSpaces: 600,
						charactersNoSpaces: 400
					},
					baselineWords: 100,
					path: 'Draft.md'
				});
				expect(store.timer.session.log?.segments).toMatchObject([{
					appState: 'active',
					endedAt: null,
					startedAt: environment.time
				}]);
				expect(events.map((event) => event.kind)).toEqual(['start']);
			});

			it('starts with null baselines when the region is missing', async () => {
				const { driver, store } = await buildRecording();

				driver.start({ ...NOTE, snapshot: buildSnapshot(null) });

				expect(store.timer.session.binding).toEqual({ baselineWords: null, path: 'Draft.md' });
				expect(store.timer.session.log?.baseline?.counts).toBeNull();
			});

			it('has no id and no record while sessions are not being recorded', async () => {
				const {
					driver,
					environment,
					store
				} = await buildRecording();
				environment.recording = false;

				driver.start(NOTE);

				expect(store.timer.session.log).toBeUndefined();
				expect(store.timer.session.counting).toEqual(DEFAULT_COUNTING);
			});

			it('records a session with no note', async () => {
				const { driver, store } = await buildRecording();

				driver.start();

				expect(store.timer.session.binding).toBeNull();
				expect(store.timer.session.log?.baseline).toBeNull();
				expect(store.timer.session.log?.segments).toHaveLength(1);
			});

			it('does not start a record for a session that began unrecorded', async () => {
				const {
					driver,
					environment,
					store
				} = await buildRecording();
				environment.recording = false;
				driver.start(NOTE);
				environment.time += 1000;
				driver.pause();
				environment.recording = true;

				driver.start(NOTE);

				expect(store.timer.session.log).toBeUndefined();
			});

			it('keeps its id, note and counting settings on resume', async () => {
				const {
					driver,
					environment,
					store
				} = await buildRecording();
				driver.start(NOTE);
				environment.time += 1000;
				driver.pause();

				driver.start({
					counting: { ...DEFAULT_COUNTING, heading: 'Changed' },
					path: 'Other.md',
					snapshot: buildSnapshot(5)
				});

				expect(store.timer.session.log?.id).toBe('session-1');
				expect(store.timer.session.binding?.path).toBe('Draft.md');
				expect(store.timer.session.counting).toEqual(DEFAULT_COUNTING);
			});

			it('opens the resumed segment with the note\'s latest figures', async () => {
				const {
					driver,
					environment,
					store
				} = await buildRecording();
				driver.start(NOTE);
				environment.time += 1000;
				driver.pause();
				environment.notes.set('Draft.md', buildSnapshot(120));
				environment.time += 1000;

				driver.start();

				expect(store.timer.session.log?.segments[1]?.startCounts?.words).toBe(120);
			});

			it('records nothing for the other modes', async () => {
				const { driver, events } = await buildRecording();
				driver.selectMode('stopwatch');

				driver.start();
				driver.pause();
				driver.reset();

				expect(events).toEqual([]);
			});
		});

		describe('events', () => {
			it('reports a pause with the segment closed at the latest counts', async () => {
				const {
					driver,
					environment,
					events
				} = await buildRecording();
				driver.start(NOTE);
				environment.notes.set('Draft.md', buildSnapshot(130));
				environment.time += 5000;

				driver.pause();

				const event = events[1];
				expect(event?.kind).toBe('pause');
				expect(event?.at).toBe(environment.time);
				expect(event?.after.log?.segments[0]?.endCounts?.words).toBe(130);
			});

			it('reports nothing when a paused session is paused', async () => {
				const {
					driver,
					environment,
					events
				} = await buildRecording();
				driver.start(NOTE);
				environment.time += 5000;
				driver.pause();

				driver.pause();

				expect(events).toHaveLength(2);
			});

			it('reports a reset with the session as it was, holding the latest counts', async () => {
				const {
					driver,
					environment,
					events,
					store
				} = await buildRecording();
				driver.start(NOTE);
				environment.notes.set('Draft.md', buildSnapshot(130));
				environment.time += 5000;

				driver.reset();

				const event = events[1];
				expect(event?.kind).toBe('reset');
				expect(event?.before.log?.latest?.counts?.words).toBe(130);
				expect(event?.before.startedAt).not.toBeNull();
				expect(store.timer.session.log).toBeUndefined();
			});

			it('reports no reset for a session that never started', async () => {
				const { driver, events } = await buildRecording();

				driver.reset();

				expect(events).toEqual([]);
			});

			it('reports a deletion with the final counts', async () => {
				const {
					driver,
					environment,
					events
				} = await buildRecording();
				driver.start(NOTE);
				environment.notes.set('Draft.md', buildSnapshot(160));
				environment.time += ONE_MINUTE;

				driver.endSession('Draft.md');

				const event = events[1];
				expect(event?.kind).toBe('deleted');
				expect(event?.before.log?.latest?.counts?.words).toBe(160);
				expect(event?.after.result?.wordsWritten).toBe(60);
			});

			it('keeps no words in the result when the region is missing at the end', async () => {
				const {
					driver,
					environment,
					store
				} = await buildRecording();
				driver.start(NOTE);
				environment.notes.set('Draft.md', buildSnapshot(null));

				driver.endSession('Draft.md');

				expect(store.timer.session.result?.wordsWritten).toBeNull();
			});
		});

		describe('app state', () => {
			it('splits the running session at each change, without pausing it', async () => {
				const {
					driver,
					environment,
					events,
					store
				} = await buildRecording();
				driver.start(NOTE);

				environment.time += 1000;
				environment.changeState('unfocused');
				environment.time += 2000;
				environment.changeState('background');
				environment.time += 4000;
				environment.changeState('active');
				environment.time += 8000;
				driver.pause();

				const { session } = store.timer;
				expect(session.accumulatedMs).toBe(15_000);
				expect(session.log?.segments.map((segment) => [segment.appState, (segment.endedAt ?? 0) - segment.startedAt])).toEqual([
					['active',1000],
					['unfocused',2000],
					['background',4000],
					['active',8000]
				]);
				expect(events.map((event) => event.kind)).toEqual([
					'start',
					'state',
					'state',
					'state',
					'pause'
				]);
			});

			it('starts the next segment in the state the app is in', async () => {
				const {
					driver,
					environment,
					store
				} = await buildRecording();
				environment.changeState('unfocused');

				driver.start(NOTE);

				expect(store.timer.session.log?.segments[0]?.appState).toBe('unfocused');
			});

			it('adds no segment to a paused session, and still saves on going to the background', async () => {
				const {
					driver,
					environment,
					events,
					saved,
					store
				} = await buildRecording();
				driver.start(NOTE);
				environment.time += 1000;
				driver.pause();
				const savesBefore = saved.length;

				environment.goToBackground();

				expect(store.timer.session.log?.segments).toHaveLength(1);
				expect(events).toHaveLength(2);
				expect(saved.length).toBe(savesBefore + 1);
			});

			it('saves once when a split also takes the app to the background', async () => {
				const {
					driver,
					environment,
					saved
				} = await buildRecording();
				driver.start(NOTE);
				environment.time += 1000;
				const savesBefore = saved.length;

				environment.goToBackground();

				expect(saved.length).toBe(savesBefore + 1);
			});
		});

		describe('checkpoints', () => {
			/** Runs `seconds` ticks, one second apart. */
			function runFor(environment: FakeEnvironment, seconds: number): void {
				for (let second = 0; second < seconds; second += 1) {
					environment.time += 1000;
					environment.tick();
				}
			}

			it('reports one every sixty seconds while running, without saving the timer', async () => {
				const {
					driver,
					environment,
					events,
					saved,
					store
				} = await buildRecording();
				driver.start(NOTE);
				const savesBefore = saved.length;

				runFor(environment, 150);

				expect(events.filter((event) => event.kind === 'checkpoint')).toHaveLength(2);
				expect(store.timer.session.log?.lastActiveAt).toBe(environment.time - 30_000);
				expect(saved.length).toBe(savesBefore);
			});

			it('reports none while paused', async () => {
				const {
					driver,
					environment,
					events
				} = await buildRecording();
				driver.start(NOTE);
				environment.time += 1000;
				driver.pause();
				driver.selectMode('stopwatch');
				driver.start();

				runFor(environment, 150);

				expect(events.filter((event) => event.kind === 'checkpoint')).toEqual([]);
			});

			it('reports none for an unrecorded session', async () => {
				const {
					driver,
					environment,
					events
				} = await buildRecording();
				environment.recording = false;
				driver.start(NOTE);

				runFor(environment, 150);

				expect(events.filter((event) => event.kind === 'checkpoint')).toEqual([]);
			});

			it('stores the latest figures and flags when asked for one', async () => {
				const {
					driver,
					environment,
					store
				} = await buildRecording();
				driver.start(NOTE);
				environment.notes.set('Draft.md', buildSnapshot(140, { markers: { ends: 1, starts: 1 },mode: 'sentinel' }));
				environment.time += 5000;

				driver.checkpoint();

				expect(store.timer.session.log?.latest?.counts?.words).toBe(140);
				expect(store.timer.session.log?.lastActiveAt).toBe(environment.time);
				expect(store.timer.session.log?.flags.markersAdded).toBe(true);
			});

			it('does not move the last active time of a paused session', async () => {
				const {
					driver,
					environment,
					store
				} = await buildRecording();
				driver.start(NOTE);
				environment.time += 1000;
				driver.pause();
				const pausedAt = environment.time;
				environment.time += 5000;

				driver.checkpoint();

				expect(store.timer.session.log?.lastActiveAt).toBe(pausedAt);
			});
		});

		describe('a paused session', () => {
			/** Starts a session, pauses it, then edits the note and adds markers. */
			async function buildPaused() {
				const harness = await buildRecording();
				harness.driver.start(NOTE);
				harness.environment.time += 1000;
				harness.driver.pause();
				harness.environment.time += 5000;
				harness.environment.notes.set('Draft.md', buildSnapshot(900, { markers: { ends: 1, starts: 1 }, mode: 'sentinel' }));
				return harness;
			}

			it('keeps the figures of its pause at a checkpoint, and still flags its markers', async () => {
				const { driver, store } = await buildPaused();

				driver.checkpoint();

				expect(store.timer.session.log?.latest?.counts?.words).toBe(100);
				expect(store.timer.session.log?.flags).toEqual({ markersAdded: true, markersRemoved: false });
			});

			it('keeps them when another mode is paused or reset', async () => {
				const { driver, store } = await buildPaused();
				driver.selectMode('stopwatch');

				driver.start();
				driver.pause();
				driver.reset();

				expect(store.timer.session.log?.latest?.counts?.words).toBe(100);
			});

			it.each([['reset', (driver: TimerDriver) => driver.reset()],['its note being deleted', (driver: TimerDriver) => driver.endSession('Draft.md')]])('ends with the figures and flags of that moment on %s', async (_name, end) => {
				const { driver, events } = await buildPaused();

				end(driver);

				const ended = events[events.length - 1]?.before.log;
				expect(ended?.latest?.counts?.words).toBe(900);
				expect(ended?.flags.markersAdded).toBe(true);
			});

			it('hands over the figures and flags of the moment its record is taken', async () => {
				const { driver } = await buildPaused();

				const taken = driver.takeRecord();

				expect(taken?.log?.latest?.counts?.words).toBe(900);
				expect(taken?.log?.flags.markersAdded).toBe(true);
			});
		});

		describe('taking the record', () => {
			it('hands over the session closed as of now and lets it carry on unrecorded', async () => {
				const {
					driver,
					environment,
					store
				} = await buildRecording();
				driver.start(NOTE);
				environment.time += 3000;

				const taken = driver.takeRecord();

				expect(taken?.startedAt).toBeNull();
				expect(taken?.log?.segments).toMatchObject([{ endedAt: environment.time }]);
				expect(store.timer.session.log).toBeUndefined();
				expect(store.timer.session.startedAt).not.toBeNull();
				expect(store.timer.mode).toBe('session');
			});

			it('leaves the selected mode as it was', async () => {
				const { driver, store } = await buildRecording();
				driver.start(NOTE);
				driver.selectMode('countdown');

				driver.takeRecord();

				expect(store.timer.mode).toBe('countdown');
			});

			it('gives nothing for an unrecorded session', async () => {
				const { driver, environment } = await buildRecording();
				environment.recording = false;
				driver.start(NOTE);

				expect(driver.takeRecord()).toBeNull();
			});
		});

		describe('restarting', () => {
			it('records a running unrecorded session from now, in the selected mode as it was', async () => {
				const {
					driver,
					environment,
					events,
					store
				} = await buildRecording();
				environment.recording = false;
				driver.start(NOTE);
				driver.selectMode('countdown');
				environment.recording = true;
				environment.time += 5000;

				driver.restartSession({ ...NOTE, snapshot: buildSnapshot(130) });

				expect(store.timer.mode).toBe('countdown');
				expect(store.timer.session).toMatchObject({ accumulatedMs: 0, startedAt: environment.time });
				expect(store.timer.session.binding?.baselineWords).toBe(130);
				expect(store.timer.session.log).toMatchObject({ id: 'session-1', startedAt: environment.time });
				expect(events.map((event) => event.kind)).toEqual(['start', 'start']);
			});

			it('only resets a paused session', async () => {
				const {
					driver,
					environment,
					store
				} = await buildRecording();
				environment.recording = false;
				driver.start(NOTE);
				environment.time += 5000;
				driver.pause();
				environment.recording = true;

				driver.restartSession(NOTE);

				expect(store.timer.session).toEqual({
					accumulatedMs: 0,
					binding: null,
					result: null,
					startedAt: null
				});
			});

			it('starts without a note when none is given', async () => {
				const {
					driver,
					environment,
					store
				} = await buildRecording();
				environment.recording = false;
				driver.start(NOTE);
				environment.recording = true;

				driver.restartSession();

				expect(store.timer.session.binding).toBeNull();
				expect(store.timer.session.log?.id).toBe('session-1');
			});

			it('reports the reset of a recorded session before the new start', async () => {
				const { driver, events } = await buildRecording();
				driver.start(NOTE);

				driver.restartSession(NOTE);

				expect(events.map((event) => event.kind)).toEqual([
					'start',
					'reset',
					'start'
				]);
				expect(events[1]?.before.log?.id).toBe('session-1');
				expect(events[2]?.after.log?.id).toBe('session-2');
			});

			it('does nothing when there is no session', async () => {
				const { driver, store } = await buildRecording();
				const before = store.timer;

				driver.restartSession(NOTE);

				expect(store.timer).toBe(before);
			});
		});
	});

	describe('end', () => {
		it('stops ticking and drops subscribers', async () => {
			const { driver, environment } = await buildHarness();
			let calls = 0;
			driver.start();
			driver.subscribe(() => {
				calls += 1;
			});

			driver.end();
			driver.pause();

			expect(environment.cancelled).toBe(1);
			expect(calls).toBe(0);
		});
	});
});