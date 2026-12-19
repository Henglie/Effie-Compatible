import { EditorSuggest, type Editor, type EditorPosition, type EditorSuggestContext, type EditorSuggestTriggerInfo, type TFile } from 'obsidian';
import { ACTIONS, type Action } from './actions';
import type EffiePlugin from './main';
import { protectedSpans } from './syntax';

export class SlashSuggest extends EditorSuggest<Action> {
  constructor(private plugin: EffiePlugin) { super(plugin.app); }
  onTrigger(cursor: EditorPosition, editor: Editor, _file: TFile | null): EditorSuggestTriggerInfo | null {
    if (!this.plugin.settings.slashMenu) return null;
    const before = editor.getLine(cursor.line).slice(0, cursor.ch);
    const match = /(?:^|\s)\/([^\s/]*)$/.exec(before);
    if (!match) return null;
    const ch = before.length - match[1].length - 1;
    const pos = editor.posToOffset({ line: cursor.line, ch });
    if (protectedSpans(editor.getValue()).some(s => pos >= s.from && pos < s.to)) return null;
    return { start: { line: cursor.line, ch }, end: cursor, query: match[1] };
  }
  getSuggestions(context: EditorSuggestContext): Action[] {
    const query = context.query.toLowerCase();
    return ACTIONS.filter(a => !['leftSidebar', 'rightSidebar', 'statistics', 'typewriter', 'fold', 'redo'].includes(a.id)
      && `${this.plugin.t(a.id)} ${a.id}`.toLowerCase().includes(query));
  }
  renderSuggestion(action: Action, element: HTMLElement): void {
    element.createDiv({ text: this.plugin.t(action.id) });
    if (action.key) element.createDiv({ text: action.key.replace('Mod', 'Ctrl/Cmd'), cls: 'effie-suggestion-key' });
  }
  selectSuggestion(action: Action): void {
    if (!this.context) return;
    const { editor, start, end } = this.context;
    editor.replaceRange('', start, end);
    editor.setCursor(start);
    this.close();
    this.plugin.execute(action.id, editor);
  }
}
