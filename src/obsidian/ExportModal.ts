import {
	Modal,
	Notice,
	Setting,
	type App,
	type ButtonComponent
} from 'obsidian';
import { FolderSuggest } from './FolderSuggest';
import { exportFileNames } from '../history/export';
import type {
	ExportController,
	ExportFiles,
	ExportRequest
} from '../types';

/** A file an export can write, and its label. */
interface FileRow { kind: keyof ExportFiles; label: string; }

/** Each file an export can write, in the order shown. */
const FILE_ROWS: readonly FileRow[] = [
	{ kind: 'sqlite', label: 'SQLite database' },
	{ kind: 'sessions', label: 'Sessions as CSV' },
	{ kind: 'segments', label: 'Segments as CSV' }
];

/** The dialog that asks where to export the history and which files to write. */
export class ExportModal extends Modal {
	private readonly controller: ExportController;
	private readonly done: () => void;
	private readonly initial: ExportRequest;

	/**
	 * @param app - The Obsidian application instance.
	 * @param controller - Runs the export.
	 * @param initial - The choices the dialog starts with.
	 * @param done - Called after an export has run.
	 */
	constructor(
		app: App,
		controller: ExportController,
		initial: ExportRequest,
		done: () => void
	) {
		super(app);
		this.controller = controller;
		this.done = done;
		this.initial = initial;
	}

	/** Empties the dialog. */
	onClose(): void {
		this.contentEl.empty();
	}

	/** Builds the folder and name fields, a toggle for each file and the Export button. */
	onOpen(): void {
		const request: ExportRequest = { ...this.initial, files: { ...this.initial.files } };
		let button: ButtonComponent | null = null;
		let busy = false;
		/** Enables the button while there is something to export. */
		const refresh = (): void => {
			button?.setDisabled(busy || !Object.values(request.files).includes(true));
		};
		this.setTitle('Export history');

		new Setting(this.contentEl)
			.setName('Folder')
			.setDesc('A new folder is created when you export.')
			.addText((text) => {
				text.setPlaceholder('Vault root')
					.setValue(request.folder)
					.onChange((value) => {
						request.folder = value;
					});
				new FolderSuggest(
					this.app,
					text.inputEl,
					this.controller.folders()
				);
			});
		new Setting(this.contentEl)
			.setName('Name')
			.addText((text) => text.setValue(request.name).onChange((value) => {
				request.name = value;
			}));
		for (const { kind, label } of FILE_ROWS) {
			const [file] = exportFileNames('<name>', {
				segments: kind === 'segments',
				sessions: kind === 'sessions',
				sqlite: kind === 'sqlite'
			});
			new Setting(this.contentEl)
				.setName(label)
				.setDesc(file?.name ?? '')
				.addToggle((toggle) => toggle.setValue(request.files[kind]).onChange((value) => {
					request.files[kind] = value;
					refresh();
				}));
		}
		const problem = this.contentEl.createEl('p', { cls: 'wordcensus-export-problem' });

		/** Runs the export, showing why when it is refused. */
		const submit = async (): Promise<void> => {
			busy = true;
			refresh();
			try {
				const refusal = await this.controller.submit(request);
				if (refusal === null) {
					this.close();
					this.done();
					return;
				}
				problem.setText(refusal);
			} finally {
				busy = false;
				refresh();
			}
		};

		new Setting(this.contentEl).addButton((component) => {
			button = component
				.setButtonText('Export')
				.setCta()
				.onClick(() => {
					submit().catch((error: unknown) => {
						console.error('Word Census: the export failed', error);
						new Notice('Word Census: the export failed.');
					});
				});
			refresh();
		});
	}
}
