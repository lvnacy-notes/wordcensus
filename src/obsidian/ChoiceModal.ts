import {
	ButtonComponent,
	Modal,
	type App
} from 'obsidian';
import type { ChoiceQuestion } from '../types';

/** A dialog that asks for one of a few choices. */
export class ChoiceModal<T> extends Modal {
	private readonly answer: (choice: T) => void;
	private chosen: T;
	private readonly question: ChoiceQuestion<T>;

	/**
	 * @param app - The Obsidian application instance.
	 * @param question - The title, explanation and choices.
	 * @param answer - Called once, when the dialog closes, with the choice made.
	 */
	constructor(
		app: App,
		question: ChoiceQuestion<T>,
		answer: (choice: T) => void
	) {
		super(app);
		this.answer = answer;
		this.chosen = question.dismissed;
		this.question = question;
	}

	/** Gives the answer: the dismissed value when no button was pressed. */
	onClose(): void {
		this.contentEl.empty();
		this.answer(this.chosen);
	}

	/** Shows the explanation and a button for each choice. */
	onOpen(): void {
		this.setTitle(this.question.title);
		this.contentEl.createEl('p', { text: this.question.message });
		const buttons = this.contentEl.createDiv({ cls: 'wordcensus-choices' });
		for (const {
			label,
			style,
			value
		} of this.question.choices) {
			const button = new ButtonComponent(buttons)
				.setButtonText(label)
				.onClick(() => {
					this.chosen = value;
					this.close();
				});
			if (style !== undefined) {
				button.buttonEl.addClass(style);
			}
		}
	}
}