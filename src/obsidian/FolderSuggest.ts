import { AbstractInputSuggest, type App } from 'obsidian';

/** Suggests the vault's folders as one is typed. The vault root is shown as `/`. */
export class FolderSuggest extends AbstractInputSuggest<string> {
	private readonly folders: readonly string[];
	private readonly input: HTMLInputElement;

	/**
	 * @param app - The Obsidian application instance.
	 * @param input - The field the folder is typed into.
	 * @param folders - The folder paths, blank for the vault root.
	 */
	constructor(
		app: App,
		input: HTMLInputElement,
		folders: readonly string[]
	) {
		super(app, input);
		this.folders = folders;
		this.input = input;
	}

	/** Shows one folder. */
	renderSuggestion(folder: string, el: HTMLElement): void {
		el.setText(folder === '' ? '/' : folder);
	}

	/** Puts the folder in the field and reports the change. */
	selectSuggestion(folder: string): void {
		this.setValue(folder === '' ? '/' : folder);
		this.input.dispatchEvent(new Event('input'));
		this.close();
	}

	/** The folders containing what has been typed. */
	protected getSuggestions(query: string): string[] {
		const wanted = query.toLowerCase();
		return this.folders.filter((folder) => (folder === '' ? '/' : folder).toLowerCase().includes(wanted));
	}
}