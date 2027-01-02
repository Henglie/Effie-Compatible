import { PluginSettingTab, Setting, type App } from 'obsidian';
import { ACTIONS } from './actions';
import type EffiePlugin from './main';
import type { Language, MessageKey } from './i18n';
import { isColorTheme, PALETTE_NAMES, type ColorTheme } from './themes';

export interface Settings {
  language: Language;
  highlights: boolean;
  annotations: boolean;
  codeBlocks: boolean;
  convertPaste: boolean;
  renderComments: boolean;
  slashMenu: boolean;
  shortcutPreset: boolean;
  disabledShortcuts: string[];
  typewriter: boolean;
  visibleSyntax: boolean;
  colorTheme: ColorTheme;
  attachmentDir: string;
}
export const DEFAULT_SETTINGS: Settings = {
  language: 'auto', highlights: true, annotations: true, codeBlocks: true,
  convertPaste: false, renderComments: true, slashMenu: true,
  shortcutPreset: true, disabledShortcuts: [], typewriter: false,
  visibleSyntax: false, colorTheme: 'host', attachmentDir: '_attachments/effie'
};

export function loadSettings(data: unknown): Settings {
  const result = { ...DEFAULT_SETTINGS, disabledShortcuts: [] as string[] };
  if (!data || typeof data !== 'object') return result;
  const raw = data as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    if (typeof DEFAULT_SETTINGS[key] === 'boolean' && typeof raw[key] === 'boolean') (result as unknown as Record<string, unknown>)[key] = raw[key];
  }
  if (isColorTheme(raw.colorTheme)) result.colorTheme = raw.colorTheme;
  if (typeof raw.attachmentDir === 'string' && raw.attachmentDir.trim()) {
    result.attachmentDir = raw.attachmentDir.trim().replace(/^\/+|\/+$/g, '');
  }
  if (raw.language === 'auto' || raw.language === 'zh' || raw.language === 'en') result.language = raw.language;
  if (Array.isArray(raw.disabledShortcuts)) result.disabledShortcuts = raw.disabledShortcuts.filter((id): id is string => typeof id === 'string' && ACTIONS.some(a => a.id === id));
  return result;
}

export class EffieSettingsTab extends PluginSettingTab {
  constructor(app: App, private plugin: EffiePlugin) { super(app, plugin); }
  display(): void {
    const { containerEl: container, plugin } = this;
    const t = plugin.t;
    container.empty();
    new Setting(container).setName(t('settings')).setHeading();
    new Setting(container).setName(t('language')).addDropdown(drop => drop
      .addOptions({ auto: t('automatic'), zh: '简体中文', en: 'English' })
      .setValue(plugin.settings.language).onChange(async value => {
        plugin.settings.language = value as Language;
        await plugin.saveSettings();
        this.display();
      }));
    new Setting(container).setName(t('writing')).setHeading();
    new Setting(container).setName(t('visibleSyntax')).setDesc(t('visibleSyntaxDesc'))
      .addToggle(toggle => toggle.setValue(plugin.settings.visibleSyntax).onChange(async value => {
        plugin.settings.visibleSyntax = value;
        await plugin.saveSettings();
      }));
    new Setting(container).setName(t('colorTheme')).setDesc(t('colorThemeDesc'))
      .addDropdown(drop => drop.addOptions({ host: t('hostColors'), auto: t('effieAuto'), ...PALETTE_NAMES })
        .setValue(plugin.settings.colorTheme).onChange(async value => {
          if (!isColorTheme(value)) return;
          plugin.settings.colorTheme = value;
          await plugin.saveSettings();
        }));
    new Setting(container).setName(t('typewriter')).setDesc(t('typewriterDesc'))
      .addToggle(toggle => toggle.setValue(plugin.settings.typewriter).onChange(async value => {
        plugin.settings.typewriter = value;
        await plugin.saveSettings();
      }));
    new Setting(container).setName(t('conversion')).setHeading();
    container.createEl('p', { text: t('conversionDesc'), cls: 'setting-item-description' });
    const toggles: [keyof Settings, MessageKey, MessageKey?][] = [
      ['highlights', 'highlights', 'highlightsDesc'],
      ['annotations', 'annotations', 'annotationsDesc'],
      ['codeBlocks', 'codeBlocks', 'codeBlocksDesc'],
      ['convertPaste', 'convertPaste', 'convertPasteDesc'],
      ['renderComments', 'comments', 'commentsDesc'],
      ['slashMenu', 'slash', 'slashDesc']
    ];
    for (const [key, name, desc] of toggles) {
      const row = new Setting(container).setName(t(name));
      if (desc) row.setDesc(t(desc));
      row.addToggle(toggle => toggle.setValue(Boolean(plugin.settings[key])).onChange(async value => {
        (plugin.settings as unknown as Record<string, unknown>)[key] = value;
        await plugin.saveSettings();
      }));
    }
    new Setting(container).setName(t('shortcuts')).setHeading();
    new Setting(container).setName(t('shortcuts')).setDesc(t('shortcutsDesc')).addToggle(toggle => toggle
      .setValue(plugin.settings.shortcutPreset).onChange(async value => {
        plugin.settings.shortcutPreset = value;
        await plugin.saveSettings();
        this.display();
      }));
    container.createEl('p', { text: t('shortcutScope'), cls: 'setting-item-description' });
    const items = container.createDiv({ cls: 'effie-shortcut-items' });
    new Setting(items).setName(t('shortcutItems'))
      .addButton(button => button.setButtonText(t('enableAll')).onClick(async () => {
        plugin.settings.disabledShortcuts = [];
        await plugin.saveSettings(); this.display();
      }))
      .addButton(button => button.setButtonText(t('disableAll')).onClick(async () => {
        plugin.settings.disabledShortcuts = ACTIONS.filter(a => a.key).map(a => a.id);
        await plugin.saveSettings(); this.display();
      }));
    for (const action of ACTIONS.filter(a => a.key)) {
      new Setting(items).setName(t(action.id)).setDesc(action.key!.replace('Mod', 'Ctrl / Cmd').replace(/-/g, ' + '))
        .addToggle(toggle => toggle.setValue(!plugin.settings.disabledShortcuts.includes(action.id))
          .setDisabled(!plugin.settings.shortcutPreset).onChange(async value => {
            plugin.settings.disabledShortcuts = plugin.settings.disabledShortcuts.filter(id => id !== action.id);
            if (!value) plugin.settings.disabledShortcuts.push(action.id);
            await plugin.saveSettings();
          }));
    }
    new Setting(container).setName(t('effieDocuments')).setHeading();
    new Setting(container).setName(t('attachmentDir')).setDesc(t('attachmentDirDesc'))
      .addText(text => text.setPlaceholder('_attachments/effie')
        .setValue(plugin.settings.attachmentDir).onChange(async value => {
          plugin.settings.attachmentDir = value.trim().replace(/^\/+|\/+$/g, '') || '_attachments/effie';
          await plugin.saveSettings();
        }));
    new Setting(container).setName(t('effieConvert')).setDesc(t('effieConvertDesc'))
      .addButton(button => button.setButtonText(t('effieToMarkdown')).onClick(() => { void plugin.effie.convertActive(); }));
    new Setting(container).setName(t('help')).addButton(button => button.setButtonText(t('help')).onClick(() => plugin.showHelp()));
  }
}
