import {
  Component, FileView, MarkdownRenderer, Menu, Notice, TFile,
  normalizePath, type App, type WorkspaceLeaf
} from 'obsidian';
import type EffiePlugin from './main';
import { readEffie, writeEffie } from './effie/container';
import { effieToMarkdown } from './effie/from-effie';
import { markdownToEffie, type ImageResolution } from './effie/to-effie';
import { bytesToBase64, posixRelative, safeUrl, type AssetRecord } from './effie/shared';

export const EFFIE_VIEW_TYPE = 'effie-document';
const IMAGE_EXT = /\.(?:png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', avif: 'image/avif'
};

function mimeOf(name: string): string {
  return MIME[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
}

function parentDir(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? '' : path.slice(0, index);
}

function joinPath(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name;
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  return Uint8Array.from(data).buffer;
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
  private component = new Component();
  private currentFile: TFile | null = null;
  private sheetIndex = 0;
  constructor(leaf: WorkspaceLeaf, private plugin: EffiePlugin) { super(leaf); }
  getViewType(): string { return EFFIE_VIEW_TYPE; }
  getDisplayText(): string { return this.file?.basename ?? 'Effie'; }
  getIcon(): string { return 'file-text'; }
  canAcceptExtension(extension: string): boolean { return extension.toLowerCase() === 'effie'; }
  async onOpen(): Promise<void> {
    this.contentEl.addClass('effie-document-view');
  }
  async onLoadFile(file: TFile): Promise<void> {
    this.currentFile = file;
    this.sheetIndex = 0;
    await this.render();
  }
  async onUnloadFile(_file: TFile): Promise<void> {
    this.component.unload();
    this.component = new Component();
    this.contentEl.empty();
    this.currentFile = null;
  }
  async render(): Promise<void> {
    const file = this.currentFile;
    if (!file) return;
    this.component.unload();
    this.component = new Component();
    this.component.load();
    this.contentEl.empty();
    const t = this.plugin.t;
    try {
      const bytes = new Uint8Array(await this.app.vault.readBinary(file));
      const doc = await readEffie(bytes);
      const header = this.contentEl.createDiv({ cls: 'effie-document-header' });
      header.createEl('h3', { text: file.basename, cls: 'effie-document-title' });
      header.createEl('p', { text: t('effieViewHint'), cls: 'setting-item-description' });
      const buttons = header.createDiv({ cls: 'effie-document-actions' });
      buttons.createEl('button', { text: t('effieToMarkdown'), cls: 'mod-cta' })
        .addEventListener('click', () => { void this.plugin.effie.convertEffieToMarkdown(file); });
      if (doc.sheets.length > 1) {
        const select = buttons.createEl('select');
        doc.sheets.forEach((sheet, index) => {
          select.createEl('option', { text: sheet.folderName || `${t('document')} ${index + 1}`, value: String(index) });
        });
        select.value = String(this.sheetIndex);
        select.addEventListener('change', () => { this.sheetIndex = Number(select.value); void this.render(); });
      }
      const body = this.contentEl.createDiv({ cls: 'effie-document-body markdown-rendered' });
      const sheet = doc.sheets[Math.min(this.sheetIndex, doc.sheets.length - 1)];
      const converted = await effieToMarkdown(sheet.content, doc.assets, {
        notePath: file.path,
        attachmentDir: this.plugin.settings.attachmentDir,
        resolveImage: (name, _parts, record) => record
          ? `data:${mimeOf(name)};base64,${bytesToBase64(record.data)}` : null
      });
      await MarkdownRenderer.render(this.app, converted.markdown, body, file.path, this.component);
      if (converted.warnings.length) {
        this.contentEl.createEl('p', { text: converted.warnings.join('\n'), cls: 'effie-document-warnings' });
      }
    } catch (error) {
      this.contentEl.createEl('p', {
        text: `${t('effieConvertError')}：${error instanceof Error ? error.message : String(error)}`,
        cls: 'effie-document-warnings'
      });
    }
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
