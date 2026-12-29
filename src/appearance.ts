import { MarkdownView, type App } from 'obsidian';
import palettes from './palettes.json';

import { paletteFor, type ColorTheme } from './themes';

interface AppearanceSettings { visibleSyntax: boolean; colorTheme: ColorTheme }
interface ViewRecord { originalSource?: boolean; forced: boolean; palette: unknown }

export class WritingAppearance {
  private views = new Map<MarkdownView, ViewRecord>();
  private observers = new Map<Document, MutationObserver>();
  private pending: Promise<void> = Promise.resolve();
  private disposed = false;
  constructor(private app: App, private getSettings: () => AppearanceSettings) {}

  sync(): Promise<void> {
    this.pending = this.pending.then(() => this.reconcile()).catch(error => console.error('Effie appearance:', error));
    return this.pending;
  }

  private async reconcile(): Promise<void> {
    if (this.disposed) return;
    const settings = this.getSettings();
    const open = new Set<MarkdownView>();
    this.app.workspace.iterateAllLeaves(leaf => {
      if (leaf.view instanceof MarkdownView) open.add(leaf.view);
    });
    for (const [view, record] of this.views) {
      if (!open.has(view)) {
        this.cleanStyle(view);
        this.views.delete(view);
        // A closed leaf no longer has an editor mode to restore.
        record.forced = false;
      }
    }
    for (const view of open) {
      if (this.disposed) return;
      let record = this.views.get(view);
      if (!record) {
        record = { forced: false, palette: null };
        this.views.set(view, record);
      }
      const root = view.contentEl;
      const doc = root.ownerDocument;
      if (!this.observers.has(doc)) {
        const observer = new MutationObserver(() => { void this.sync(); });
        observer.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
        this.observers.set(doc, observer);
      }
      const palette = paletteFor(settings.colorTheme, doc.body.classList.contains('theme-dark'));
      if (record.palette !== palette) {
        this.cleanStyle(view);
        if (palette) {
          for (const [role, color] of Object.entries(palette)) root.style.setProperty(`--effie-${role.replace(/_/g, '-')}`, color);
          root.classList.add('effie-colors');
        }
        record.palette = palette;
      }
      root.classList.toggle('effie-visible-syntax', settings.visibleSyntax);
      const state = view.getState();
      if (settings.visibleSyntax && view.getMode() === 'source' && !state.source) {
        if (!record.forced) record.originalSource = state.source;
        record.forced = true;
        // Source mode prevents host widgets from removing tokens from the document layout.
        await view.setState({ ...state, source: true }, { history: false });
      } else if (!settings.visibleSyntax && record.forced) {
        await this.restore(view, record);
      }
    }
    const documents = new Set([...open].map(view => view.contentEl.ownerDocument));
    for (const [doc, observer] of this.observers) {
      if (!documents.has(doc)) { observer.disconnect(); this.observers.delete(doc); }
    }
  }

  private cleanStyle(view: MarkdownView): void {
    view.contentEl.classList.remove('effie-colors', 'effie-visible-syntax');
    for (const role of Object.keys(palettes.light)) view.contentEl.style.removeProperty(`--effie-${role.replace(/_/g, '-')}`);
  }

  private async restore(view: MarkdownView, record: ViewRecord): Promise<void> {
    if (!record.forced) return;
    record.forced = false;
    const state = view.getState();
    if (state.source) await view.setState({ ...state, source: record.originalSource }, { history: false });
  }

  destroy(): void {
    this.disposed = true;
    for (const observer of this.observers.values()) observer.disconnect();
    this.observers.clear();
    for (const view of this.views.keys()) this.cleanStyle(view);
    void this.pending.catch(() => {}).then(async () => {
      for (const [view, record] of this.views) await this.restore(view, record);
      this.views.clear();
    });
  }
}
