import { editorInfoField, MarkdownView, Notice, Plugin, type Command, type Editor } from 'obsidian';
import type { Extension } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { ACTIONS, runAction, TextModal } from './actions';
import { translator, type MessageKey } from './i18n';
import { EffieSettingsTab, loadSettings, type Settings } from './settings';
import { editorDecorations, inputConversion, shortcutExtension } from './editor';
import { applyEdits, conversionEdits, type ConversionOptions } from './syntax';
import { renderComments } from './render';
import { SlashSuggest } from './suggest';
import { WritingAppearance } from './appearance';
import { mixedBlockExtension } from './block-editor';
import { richInlineExtension } from './rich-editor';
import { EffieFileConverter } from './effie-vault';

export default class EffiePlugin extends Plugin {
  settings!: Settings;
  private extensions: Extension[] = [];
  private localizedCommands: { command: Command; label: MessageKey }[] = [];
  private slashSuggest!: SlashSuggest;
  private appearance!: WritingAppearance;
  effie!: EffieFileConverter;
  get t(): (key: MessageKey) => string { return translator(this.settings.language); }

  async onload(): Promise<void> {
    this.settings = loadSettings(await this.loadData());
    this.appearance = new WritingAppearance(this.app, () => this.settings);
    this.register(() => this.appearance.destroy());
    this.registerEvent(this.app.workspace.on('layout-change', () => { void this.appearance.sync(); }));
    this.registerEvent(this.app.workspace.on('css-change', () => { void this.appearance.sync(); }));
    this.app.workspace.onLayoutReady(() => { void this.appearance.sync(); });
    this.buildExtensions();
    this.registerEditorExtension(this.extensions);
    for (const action of ACTIONS) {
      const command = this.addCommand({ id: action.id, name: this.t(action.id), editorCallback: editor => this.execute(action.id, editor) });
      this.localizedCommands.push({ command, label: action.id });
    }
    this.localizedCommands.push({ command: this.addCommand({ id: 'visible-syntax', name: this.t('toggleVisibleSyntax'), callback: async () => {
      this.settings.visibleSyntax = !this.settings.visibleSyntax;
      await this.saveSettings();
      new Notice(this.t(this.settings.visibleSyntax ? 'visibleSyntaxOn' : 'visibleSyntaxOff'));
    } }), label: 'toggleVisibleSyntax' });
    this.localizedCommands.push({ command: this.addCommand({ id: 'convert-selection', name: this.t('convertSelection'), editorCallback: editor => this.convertSelection(editor) }), label: 'convertSelection' });
    this.localizedCommands.push({ command: this.addCommand({ id: 'help', name: this.t('help'), callback: () => this.showHelp() }), label: 'help' });
    this.effie = new EffieFileConverter(this);
    this.effie.register();
    this.localizedCommands.push({ command: this.addCommand({
      id: 'effie-to-markdown', name: this.t('effieToMarkdown'),
      callback: () => { void this.effie.convertActive(); }
    }), label: 'effieToMarkdown' });
    this.localizedCommands.push({ command: this.addCommand({
      id: 'markdown-to-effie', name: this.t('markdownToEffie'),
      callback: () => { void this.effie.convertActive(); }
    }), label: 'markdownToEffie' });
    this.registerMarkdownPostProcessor((element, ctx) => {
      if (this.settings.renderComments) renderComments(element, ctx);
    });
    this.slashSuggest = new SlashSuggest(this);
    this.registerEditorSuggest(this.slashSuggest);
    this.addSettingTab(new EffieSettingsTab(this.app, this));
  }

  options(): ConversionOptions {
    return { highlights: this.settings.highlights, annotations: this.settings.annotations,
      codeBlocks: this.settings.codeBlocks, noteTitle: this.t('noteTitle') };
  }

  private buildExtensions(): void {
    this.extensions.length = 0;
    this.extensions.push(inputConversion(() => this.settings, () => this.options()));
    this.extensions.push(editorDecorations(() => this.settings, () => this.options(), () => { void this.appearance.sync(); }));
    this.extensions.push(mixedBlockExtension(() => this.settings, () => ({ complete: this.t('completeTask'), incomplete: this.t('incompleteTask') })));
    this.extensions.push(richInlineExtension(() => this.settings, () => this.app));
    if (this.settings.shortcutPreset) {
      this.extensions.push(shortcutExtension(ACTIONS.filter(a => a.key && !this.settings.disabledShortcuts.includes(a.id)).map(action => ({
        key: action.key!,
        run: (cm: EditorView) => {
          const editor = cm.state.field(editorInfoField, false)?.editor;
          if (!editor) return false;
          this.execute(action.id, editor);
          return true;
        }
      }))));
    }
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    for (const { command, label } of this.localizedCommands) command.name = `${this.manifest.name}: ${this.t(label)}`;
    this.buildExtensions();
    this.app.workspace.updateOptions();
    await this.appearance.sync();
    // Re-render only currently open Markdown previews, never rewrite their documents.
    this.app.workspace.iterateAllLeaves(leaf => {
      if (leaf.view instanceof MarkdownView) leaf.view.previewMode.rerender(true);
    });
  }

  execute(id: MessageKey, editor: Editor): void {
    runAction(id, editor, this.app, this.t, () => {
      this.settings.typewriter = !this.settings.typewriter;
      void this.saveSettings();
      new Notice(this.t(this.settings.typewriter ? 'typewriterOn' : 'typewriterOff'));
    });
  }

  convertSelection(editor: Editor): void {
    const from = editor.posToOffset(editor.getCursor('from'));
    const to = editor.posToOffset(editor.getCursor('to'));
    if (from === to) { new Notice(this.t('selectFirst')); return; }
    const text = editor.getValue();
    const edits = conversionEdits(text, [{ from, to }], this.options()).filter(e => e.from >= from && e.to <= to);
    if (!edits.length) { new Notice(this.t('noChanges')); return; }
    editor.transaction({ changes: edits.map(e => ({ from: editor.offsetToPos(e.from), to: editor.offsetToPos(e.to), text: e.insert })) });
    const end = to + applyEdits(text, edits).length - text.length;
    editor.setSelection(editor.offsetToPos(from), editor.offsetToPos(end));
    new Notice(this.t('converted'));
  }

  showHelp(): void { new TextModal(this.app, this.t('help'), this.t('helpText'), this.t('close')).open(); }
}
