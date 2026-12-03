/** @file The questions the history asks. */
import type { App } from 'obsidian';
import { ChoiceModal } from './ChoiceModal';
import type {
	ChoiceQuestion,
	ClearChoice,
	RunningChoice
} from '../types';

/******************************************************************************
 * Functions
******************************************************************************/

/**
 * Opens a dialog and waits for its answer.
 *
 * @param app - The Obsidian application instance.
 * @param question - The title, explanation and choices.
 * @returns The choice made.
 */
function ask<T>(app: App, question: ChoiceQuestion<T>): Promise<T> {
	return new Promise((resolve) => {
		new ChoiceModal(
			app,
			question,
			resolve
		).open();
	});
}

/**
 * Asks for confirmation before the history is cleared.
 *
 * @param app - The Obsidian application instance.
 * @param offerRunning - Whether a session is being recorded, which may be kept.
 * @returns The choice; dismissing the dialog cancels.
 */
export function askClear(app: App, offerRunning: boolean): Promise<ClearChoice> {
	const message = 'This permanently deletes the sessions recorded on this device. History recorded on other devices stays until it is cleared there.';
	return ask<ClearChoice>(app, {
		choices: [...(offerRunning
			? [{
				label: 'Clear everything except the running session',
				style: 'mod-cta',
				value: 'keep-running' as const
			}, {
				label: 'Clear everything, including the running session',
				style: 'mod-warning',
				value: 'all' as const
			}]
			: [{
				label: 'Clear history',
				style: 'mod-warning',
				value: 'all' as const
			}]), { label: 'Cancel', value: 'cancel' }],
		dismissed: 'cancel',
		message,
		title: 'Clear history'
	});
}

/**
 * Asks what to do with a session that started before recording was on.
 *
 * @param app - The Obsidian application instance.
 * @returns The choice; dismissing the dialog leaves the session as it is.
 */
export function askRunning(app: App): Promise<RunningChoice> {
	return ask<RunningChoice>(app, {
		choices: [{ label: 'Restart the session', value: 'restart' }, {
			label: 'Record from the next session',
			style: 'mod-cta',
			value: 'next'
		}],
		dismissed: 'next',
		message: 'The running session started before recording was on, so it cannot be recorded. Restarting resets it, and starts it again if it was running.',
		title: 'Session recording'
	});
}