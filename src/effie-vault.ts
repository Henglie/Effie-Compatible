import {
  FileView, Menu, Notice, TFile,
  normalizePath, type App, type WorkspaceLeaf
} from 'obsidian';
import type EffiePlugin from './main';
import { readEffie, writeEffie, type EffieDocument, type EffieSheet } from './effie/container';
import { effieToMarkdown } from './effie/from-effie';
import { markdownToEffie, type ImageResolution } from './effie/to-effie';
import { posixRelative, safeUrl, type AssetRecord } from './effie/shared';
import { EffieEditor } from './effie-editor';

export const EFFIE_VIEW_TYPE = 'effie-document';
const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const SAVE_DELAY = 900;

function parentDir(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? '' : path.slice(0, index);
}

function joinPath(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name;
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy.buffer;
}

function uniqueName(app: App, path: string): string {
  if (!app.vault.getAbstractFileByPath(path)) return path;
  const dot = path.lastIndexOf('.');
  const stem = dot > 0 ? path.slice(0, dot) : path;
  const ext = dot > 0 ? path.slice(dot) : '';
  let index = 2;
  let candidate = `${stem} (${index})${ext}`;
  while (app.vault.getAbstractFileByPath(candidate)) {
    index++;
    candidate = `${stem} (${index})${ext}`;
  }
  return candidate;
}

export class EffieDocumentView extends FileView {
  private currentFile: TFile | null = null;
  private doc: EffieDocument | null = null;
  private sheetIndex = 0;
  private sheetMarkdown: string[] = [];
  private dirtySheets = new Set<number>();
  private editor: EffieEditor | null = null;
  private bodyEl: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;
  private warningsEl: HTMLElement | null = null;
  private loadWarnings: string[] = [];
  private timer: number | null = null;
  private saveChain: Promise<boolean> | null = null;
  constructor(leaf: WorkspaceLeaf, private plugin: EffiePlugin) { super(leaf); }
  getViewType(): string { return EFFIE_VIEW_TYPE; }
  getDisplayText(): string { return this.file?.basename ?? 'Effie'; }
  getIcon(): string { return 'file-text'; }
  canAcceptExtension(extension: string): boolean { return extension.toLowerCase() === 'effie'; }
  async onOpen(): Promise<void> {
    this.contentEl.addClass('effie-document-view');
  }
  async onLoadFile(file: TFile): Promise<void> {
    await this.flush();
    this.currentFile = file;
    this.sheetIndex = 0;
    await this.render();
  }
  async onUnloadFile(_file: TFile): Promise<void> {
    await this.flush();
    this.destroyEditor();
    this.contentEl.empty();
    this.currentFile = null;
    this.doc = null;
    this.bodyEl = null;
    this.statusEl = null;
    this.warningsEl = null;
    this.dirtySheets.clear();
  }

  private destroyEditor(): void {
    if (this.timer !== null) { window.clearTimeout(this.timer); this.timer = null; }
    this.editor?.destroy();
    this.editor = null;
  }

  private setStatus(text: string): void {
    if (this.statusEl) this.statusEl.setText(text);
  }

  private showWarnings(warnings: string[]): void {
    if (!this.warningsEl) return;
    const all = [...this.loadWarnings, ...warnings];
    this.warningsEl.setText(all.join('\n'));
    this.warningsEl.toggle(all.length > 0);
  }

  private mountEditor(): void {
    this.destroyEditor();
    if (!this.bodyEl || !this.doc) return;
    this.bodyEl.empty();
    const doc = this.doc;
    this.editor = new EffieEditor({
      parent: this.bodyEl,
      text: this.sheetMarkdown[this.sheetIndex] ?? '',
      assets: doc.assets,
      onChange: () => this.onEdit(),
      onSave: () => { void this.flush(true); }
    });
  }

  private async render(): Promise<void> {
    const file = this.currentFile;
    if (!file) return;
    const t = this.plugin.t;
    this.destroyEditor();
    this.contentEl.empty();
    try {
      const bytes = new Uint8Array(await this.app.vault.readBinary(file));
      const doc = await readEffie(bytes);
      const markdowns: string[] = [];
      const warnings: string[] = [];
      for (const sheet of doc.sheets) {
        const converted = await effieToMarkdown(sheet.content, doc.assets, {
          notePath: file.path,
          attachmentDir: this.plugin.settings.attachmentDir,
          resolveImage: (_name, _parts, record) => record ? 'media/' + encodeURIComponent(record.name) : null
        });
        markdowns.push(converted.markdown);
        warnings.push(...converted.warnings);
      }
      this.doc = doc;
      this.sheetMarkdown = markdowns;
      this.loadWarnings = warnings;
      this.dirtySheets.clear();
      this.sheetIndex = Math.min(this.sheetIndex, Math.max(0, doc.sheets.length - 1));

      const header = this.contentEl.createDiv({ cls: 'effie-document-header' });
      header.createEl('h3', { text: file.basename, cls: 'effie-document-title' });
      header.createEl('p', { text: t('effieViewHint'), cls: 'setting-item-description' });
      const buttons = header.createDiv({ cls: 'effie-document-actions' });
      buttons.createEl('button', { text: t('effieSave'), cls: 'mod-cta effie-save-button' })
        .addEventListener('click', () => { void this.flush(true); });
      this.statusEl = buttons.createSpan({ text: t('effieSaved'), cls: 'effie-document-status' });
      buttons.createEl('button', { text: t('effieToMarkdown'), cls: 'effie-convert-button' })
        .addEventListener('click', () => { void this.convertToMarkdown(); });
      if (doc.sheets.length > 1) {
        const select = buttons.createEl('select');
        doc.sheets.forEach((sheet, index) => {
          select.createEl('option', { text: sheet.folderName || `${t('document')} ${index + 1}`, value: String(index) });
        });
        select.value = String(this.sheetIndex);
        select.addEventListener('change', () => {
          if (this.editor) this.sheetMarkdown[this.sheetIndex] = this.editor.getText();
          this.sheetIndex = Number(select.value);
          this.mountEditor();
        });
      }
      this.bodyEl = this.contentEl.createDiv({ cls: 'effie-document-body effie-document-editor' });
      this.warningsEl = this.contentEl.createEl('p', { cls: 'effie-document-warnings' });
      this.mountEditor();
      this.showWarnings([]);
    } catch (error) {
      this.contentEl.createEl('p', {
        text: `${t('effieConvertError')}：${error instanceof Error ? error.message : String(error)}`,
        cls: 'effie-document-warnings'
      });
    }
  }

  private onEdit(): void {
    if (!this.editor) return;
    this.sheetMarkdown[this.sheetIndex] = this.editor.getText();
    this.dirtySheets.add(this.sheetIndex);
    this.setStatus(this.plugin.t('effieUnsaved'));
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = null;
      void this.flush(false);
    }, SAVE_DELAY);
  }

  /** Flush pending edits back into the .effie file. Public so conversions can wait for it. */
  async flush(manual = false): Promise<void> {
    if (this.timer !== null) { window.clearTimeout(this.timer); this.timer = null; }
    if (!this.doc || !this.currentFile) return;
    if (this.saveChain) await this.saveChain.catch(() => false);
    if (!this.dirtySheets.size) {
      if (manual) this.setStatus(this.plugin.t('effieSaved'));
      return;
    }
    const chain = this.saveDirty();
    this.saveChain = chain;
    let saved = false;
    try { saved = await chain; } finally { if (this.saveChain === chain) this.saveChain = null; }
    if (saved && this.dirtySheets.size) {
      if (this.timer !== null) window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => { this.timer = null; void this.flush(false); }, SAVE_DELAY);
    }
  }

  private async resolveImage(src: string, alt: string, assets: Map<string, Uint8Array>): Promise<ImageResolution | null> {
    if (/^(?:https?:|data:|app:|file:)/i.test(src)) return null;
    let link = src;
    try { link = decodeURIComponent(src); } catch { /* keep literal */ }
    if (link.startsWith('media/')) {
      const name = link.slice(6);
      const data = assets.get(name);
      if (data) return { name, displayName: alt || name, data };
    }
    const tail = link.split('/').pop() ?? link;
    if (assets.has(link)) {
      return { name: link, displayName: alt || link, data: assets.get(link)! };
    }
    if (assets.has(tail)) {
      return { name: tail, displayName: alt || tail, data: assets.get(tail)! };
    }
    let target = this.app.metadataCache.getFirstLinkpathDest(link, this.currentFile?.path ?? '');
    if (!(target instanceof TFile)) {
      const relative = joinPath(parentDir(this.currentFile?.path ?? ''), link);
      const byPath = this.app.vault.getAbstractFileByPath(normalizePath(relative));
      if (byPath instanceof TFile) target = byPath;
    }
    if (!(target instanceof TFile) || !IMAGE_EXT.test(target.name)) return null;
    return {
      name: target.name,
      displayName: alt || target.name,
      data: new Uint8Array(await this.app.vault.readBinary(target))
    };
  }

  private async saveDirty(): Promise<boolean> {
    const file = this.currentFile;
    const doc = this.doc;
    if (!file || !doc) return true;
    const t = this.plugin.t;
    this.setStatus(t('effieSaving'));
    try {
      const assets = new Map(doc.assets);
      const sheets: EffieSheet[] = doc.sheets.map(sheet => ({ ...sheet }));
      const warnings: string[] = [];
      const snapshots = new Map<number, string>();
      for (const index of [...this.dirtySheets]) {
        if (index === this.sheetIndex && this.editor) this.sheetMarkdown[index] = this.editor.getText();
        const markdown = this.sheetMarkdown[index] ?? '';
        snapshots.set(index, markdown);
        const converted = await markdownToEffie(markdown, {
          existingAssets: assets,
          resolveImage: (src, alt) => this.resolveImage(src, alt, assets)
        });
        for (const asset of converted.assets) assets.set(asset.name, asset.data);
        sheets[index] = { ...sheets[index], content: converted.content };
        warnings.push(...converted.warnings);
      }
      const bytes = await writeEffie(sheets, assets);
      await this.app.vault.modifyBinary(file, toArrayBuffer(bytes));
      this.doc = { ...doc, sheets, assets };
      for (const [index, markdown] of snapshots) {
        if (this.sheetMarkdown[index] === markdown) this.dirtySheets.delete(index);
      }
      this.showWarnings(warnings);
      this.setStatus(t('effieSaved'));
      return true;
    } catch (error) {
      console.error('[Effie Compatible] Saving .effie failed:', error);
      const message = error instanceof Error ? error.message : String(error);
      this.setStatus(`${t('effieSaveError')}：${message}`);
      new Notice(`${t('effieSaveError')}：${message}`);
      return false;
    }
  }

  private async convertToMarkdown(): Promise<void> {
    const file = this.currentFile;
    if (!file) return;
    await this.flush(true);
    await this.plugin.effie.convertEffieToMarkdown(file);
  }
}

export class EffieFileConverter {
  constructor(private plugin: EffiePlugin) { }

  register(): void {
    const app = this.plugin.app;
    this.plugin.registerView(EFFIE_VIEW_TYPE, leaf => new EffieDocumentView(leaf, this.plugin));
    this.plugin.registerExtensions(['effie'], EFFIE_VIEW_TYPE);
    this.plugin.registerEvent(app.workspace.on('file-menu', (menu: Menu, file) => {
      if (!(file instanceof TFile)) return;
      if (file.extension.toLowerCase() === 'effie') {
        menu.addItem(item => item.setTitle(this.plugin.t('effieToMarkdown')).setIcon('file-code')
          .onClick(() => { void this.convertEffieToMarkdown(file); }));
      } else if (file.extension.toLowerCase() === 'md') {
        menu.addItem(item => item.setTitle(this.plugin.t('markdownToEffie')).setIcon('file-json')
          .onClick(() => { void this.convertMarkdownToEffie(file); }));
      }
    }));
  }

  async convertActive(): Promise<void> {
    const file = this.plugin.app.workspace.getActiveFile();
    if (!file) { new Notice(this.plugin.t('noActiveFile')); return; }
    if (file.extension.toLowerCase() === 'effie') await this.convertEffieToMarkdown(file);
    else if (file.extension.toLowerCase() === 'md') await this.convertMarkdownToEffie(file);
    else new Notice(this.plugin.t('effieUnsupported'));
  }

  private async flushViewsFor(file: TFile): Promise<void> {
    for (const leaf of this.plugin.app.workspace.getLeavesOfType(EFFIE_VIEW_TYPE)) {
      const view = leaf.view;
      if (view instanceof EffieDocumentView && view.file?.path === file.path) await view.flush();
    }
  }

  private async writeAsset(app: App, record: AssetRecord): Promise<string> {
    const dir = parentDir(record.targetPath);
    if (dir && !await app.vault.adapter.exists(dir)) await app.vault.createFolder(dir);
    const existing = app.vault.getAbstractFileByPath(record.targetPath);
    if (existing instanceof TFile) {
      const bytes = new Uint8Array(await app.vault.readBinary(existing));
      if (bytes.length === record.data.length && bytes.every((b, index) => b === record.data[index])) {
        return record.targetPath;
      }
    }
    const path = uniqueName(app, record.targetPath);
    await app.vault.createBinary(path, toArrayBuffer(record.data));
    return path;
  }

  async convertEffieToMarkdown(file: TFile): Promise<void> {
    const app = this.plugin.app;
    const t = this.plugin.t;
    try {
      await this.flushViewsFor(file);
      const bytes = new Uint8Array(await app.vault.readBinary(file));
      const doc = await readEffie(bytes);
      const dir = parentDir(file.path);
      const results: TFile[] = [];
      let totalImages = 0;
      const warnings: string[] = [];
      for (let index = 0; index < doc.sheets.length; index++) {
        const sheet = doc.sheets[index];
        const stem = doc.sheets.length > 1 && index > 0 ? `${file.basename}~${index + 1}` : file.basename;
        const target = uniqueName(app, joinPath(dir, stem + '.md'));
        const attachmentDir = this.plugin.settings.attachmentDir;
        const planned = await effieToMarkdown(sheet.content, doc.assets, {
          notePath: target, attachmentDir, resolveImage: () => null
        });
        const saved = new Map<string, string>();
        for (const asset of planned.assets) {
          saved.set(asset.name, await this.writeAsset(app, asset));
          totalImages++;
        }
        const final = await effieToMarkdown(sheet.content, doc.assets, {
          notePath: target, attachmentDir,
          resolveImage: (name, _parts, record) => record && saved.has(name)
            ? safeUrl(posixRelative(parentDir(target), saved.get(name)!)) : null
        });
        const targetDir = parentDir(target);
        if (targetDir && !await app.vault.adapter.exists(targetDir)) await app.vault.createFolder(targetDir);
        results.push(await app.vault.create(target, final.markdown));
        warnings.push(...final.warnings);
      }
      if (results.length) await app.workspace.getLeaf(false).openFile(results[0]);
      new Notice(`${t('effieImportDone')}：${results.length} 篇，${totalImages} 张图片${warnings.length ? '，' + warnings.length + ' 条提示' : ''}`);
      if (warnings.length) console.warn('[Effie Compatible]', warnings.join('\n'));
    } catch (error) {
      console.error('[Effie Compatible] Effie conversion failed:', error);
      new Notice(`${t('effieConvertError')}：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async convertMarkdownToEffie(file: TFile): Promise<void> {
    const app = this.plugin.app;
    const t = this.plugin.t;
    try {
      const source = await app.vault.read(file);
      const back = await markdownToEffie(source, {
        resolveImage: async (src, alt): Promise<ImageResolution | null> => {
          if (/^(?:https?:|data:|app:|file:)/i.test(src)) return null;
          let link = src.split(/[?#]/)[0];
          try { link = decodeURIComponent(link); } catch { /* keep literal */ }
          let target = app.metadataCache.getFirstLinkpathDest(link, file.path);
          if (!(target instanceof TFile)) {
            const relative = joinPath(parentDir(file.path), link);
            const byPath = app.vault.getAbstractFileByPath(normalizePath(relative));
            if (byPath instanceof TFile) target = byPath;
          }
          if (!(target instanceof TFile) || !IMAGE_EXT.test(target.name)) return null;
          return { name: target.name, displayName: alt || target.name, data: new Uint8Array(await app.vault.readBinary(target)) };
        }
      });
      const assets = new Map<string, Uint8Array>(back.assets.map(asset => [asset.name, asset.data]));
      const bytes = await writeEffie([{
        content: back.content,
        folder: '',
        folderName: file.basename
      }], assets);
      const path = uniqueName(app, joinPath(parentDir(file.path), file.basename + '.effie'));
      await app.vault.createBinary(path, toArrayBuffer(bytes));
      new Notice(`${t('effieExportDone')}：${assets.size} 张图片${back.warnings.length ? '，' + back.warnings.length + ' 条提示' : ''}`);
      if (back.warnings.length) console.warn('[Effie Compatible]', back.warnings.join('\n'));
    } catch (error) {
      console.error('[Effie Compatible] Effie conversion failed:', error);
      new Notice(`${t('effieConvertError')}：${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
