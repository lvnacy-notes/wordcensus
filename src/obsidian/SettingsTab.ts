import {
	Notice,
	PluginSettingTab,
	debounce,
	type App,
	type Debouncer,
	type Plugin,
	type SettingDefinitionItem
} from 'obsidian';
import { usesCharacterChoices } from '../settings/settings';
import {
	MAX_COUNTDOWN_MINUTES,
	MIN_COUNTDOWN_MINUTES,
	type Store,
	type WordCensusSettings
} from '../types';

/** The settings whose edits are debounced before they are saved. */
const DEBOUNCED_KEYS: ReadonlySet<keyof WordCensusSettings> = new Set(['heading']);

/**
 * The plugin's settings tab. Edits to the heading are debounced; every other
 * edit is saved immediately through the store.
 */
export class WordCensusSettingTab extends PluginSettingTab {
	/** Saves a pending settings change after a pause in editing. */
	private readonly debouncedUpdate: Debouncer<[Partial<WordCensusSettings>], void>;
	private readonly store: Store;

	/**
	 * @param app - The Obsidian application instance.
	 * @param plugin - The plugin that owns the tab.
	 * @param store - The settings store the controls read and write.
	 */
	constructor(
		app: App,
		plugin: Plugin,
		store: Store
	) {
		super(app, plugin);
		this.store = store;
		this.debouncedUpdate = debounce(
			(change: Partial<WordCensusSettings>) => {
				void this.updateSettings(change);
			},
			500,
			true
		);
	}

	/**
	 * Reads a setting's current value from the store.
	 *
	 * @param key - The setting to read.
	 * @returns The setting's value.
	 */
	getControlValue(key: keyof WordCensusSettings): WordCensusSettings[keyof WordCensusSettings] {
		return this.store.settings[key];
	}

	/**
	 * Describes the controls shown on the tab.
	 *
	 * @returns The setting definitions, with the timer and display settings grouped.
	 */
	getSettingDefinitions(): SettingDefinitionItem<keyof WordCensusSettings>[] {
		return [
			{
				name: 'Heading',
				desc: 'Count only the words under this heading when a note has no start and end markers. Leave blank to count the whole note.',
				control: {
					type: 'text',
					key: 'heading',
					placeholder: 'Draft'
				}
			},
			{
				name: 'Include code blocks',
				desc: 'Count words inside fenced code blocks.',
				control: { type: 'toggle', key: 'includeCodeBlocks' }
			},
			{
				name: 'Include inline code',
				desc: 'Count the code in inline code spans.',
				control: { type: 'toggle', key: 'includeInlineCode' }
			},
			{
				name: 'Include comments',
				desc: 'Count the text of HTML and %% comments. Start and end markers are never counted.',
				control: { type: 'toggle', key: 'includeComments' }
			},
			{
				name: 'Include footnotes',
				desc: 'Count the text of footnote definitions.',
				control: { type: 'toggle', key: 'includeFootnotes' }
			},
			{
				name: 'Include embeds',
				desc: 'Count the embed links themselves as words.',
				control: { type: 'toggle', key: 'includeEmbeds' }
			},
			{
				type: 'group',
				heading: 'Timer',
				items: [{
					name: 'Default countdown',
					desc: 'Minutes the countdown starts from.',
					control: {
						type: 'number',
						key: 'defaultCountdownMinutes',
						min: MIN_COUNTDOWN_MINUTES,
						max: MAX_COUNTDOWN_MINUTES,
						step: 1
					}
				}, {
					name: 'Keep timer across restarts',
					desc: 'Save the timer and bring it back, paused, when Obsidian reopens.',
					control: { type: 'toggle', key: 'keepTimerState' }
				}]
			},
			{
				type: 'group',
				heading: 'Display',
				items: [
					{
						name: 'Show status bar item',
						desc: 'Show the count in the status bar. Desktop only.',
						control: { type: 'toggle', key: 'showStatusBar' }
					},
					{
						name: 'Show character count',
						desc: 'Show characters in the status bar and sidebar panel. Frontmatter, link URLs, link reference definitions, wordcount blocks and whatever the counting settings exclude are never counted. A run of whitespace counts as one space, leading and trailing whitespace is dropped, and an emoji is one character.',
						control: { type: 'toggle', key: 'showCharacters' }
					},
					{
						name: 'Include spaces in character count',
						desc: 'Count the spaces between words. Off counts no whitespace at all.',
						visible: () => usesCharacterChoices(this.store.settings),
						control: { type: 'toggle', key: 'includeSpacesInCharacterCount' }
					},
					{
						name: 'Include formatting in character count',
						desc: 'Count Markdown syntax and HTML tags, such as heading and list markers, emphasis, link brackets and table pipes.',
						visible: () => usesCharacterChoices(this.store.settings),
						control: { type: 'toggle', key: 'includeFormattingInCharacterCount' }
					},
					{
						name: 'Show page count',
						desc: 'Show an estimated page count in the status bar and sidebar panel.',
						control: { type: 'toggle', key: 'showPages' }
					},
					{
						name: 'Page unit',
						desc: 'What a page is measured in.',
						control: {
							type: 'dropdown',
							key: 'pageUnit',
							options: { characters: 'Characters', words: 'Words' }
						}
					},
					{
						name: 'Words per page',
						desc: 'The default of 250 is the mass market standard.',
						visible: () => this.store.settings.pageUnit === 'words',
						control: {
							type: 'number',
							key: 'wordsPerPage',
							min: 1,
							step: 1
						}
					},
					{
						name: 'Characters per page',
						desc: 'Spaces and formatting are counted as chosen for the character count.',
						visible: () => this.store.settings.pageUnit === 'characters',
						control: {
							type: 'number',
							key: 'charactersPerPage',
							min: 1,
							step: 1
						}
					},
					{
						name: 'Reveal whitespace',
						desc: 'Draw a mark for each space, tab and line break in the editor.',
						control: { type: 'toggle', key: 'revealWhitespace' }
					},
					{
						name: 'Whitespace reveal scope',
						desc: 'Where the marks are drawn.',
						visible: () => this.store.settings.revealWhitespace,
						control: {
							type: 'dropdown',
							key: 'whitespaceRevealScope',
							options: { note: 'Whole note', region: 'Counted region' }
						}
					}
				]
			}
		];
	}

	/** Applies any pending debounced edit, then closes the tab. */
	hide(): void {
		this.debouncedUpdate.run();
		super.hide();
	}

	/**
	 * Writes a value through the store, which normalizes it and saves. Edits to
	 * debounced settings are deferred.
	 *
	 * @param key - The setting to change.
	 * @param value - The new value.
	 * @returns A promise for the save, or nothing when the edit is debounced.
	 */
	setControlValue(key: keyof WordCensusSettings, value: boolean | number | string): void | Promise<void> {
		const change = { [key]: value } as Partial<WordCensusSettings>;
		if (DEBOUNCED_KEYS.has(key)) {
			this.debouncedUpdate(change);
			return;
		}
		return this.updateSettings(change);
	}

	/**
	 * Saves a settings change through the store and shows or hides the rows
	 * that depend on it. A failure is logged and reported in a notice.
	 *
	 * @param change - The settings to change.
	 */
	private async updateSettings(change: Partial<WordCensusSettings>): Promise<void> {
		try {
			const saved = this.store.updateSettings(change);
			// The store holds the new value before the save finishes.
			this.refreshDomState();
			await saved;
		} catch (error) {
			console.error('Word Census: failed to save settings', error);
			new Notice('Word Census: failed to save your settings. Please try again.');
		}
	}
}