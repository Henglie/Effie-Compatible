import { Transaction, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { editorLivePreviewField } from 'obsidian';
import { structuralBlocks } from './blocks';

class RuleWidget extends WidgetType {
  eq(): boolean { return true; }
  toDOM(view: EditorView): HTMLElement {
    const span = view.dom.ownerDocument.createElement('span');
    span.className = 'effie-rule-widget';
    const rule = span.appendChild(view.dom.ownerDocument.createElement('hr'));
    rule.className = 'effie-rule';
    return span;
  }
}

class BulletWidget extends WidgetType {
  eq(): boolean { return true; }
  toDOM(view: EditorView): HTMLElement {
    const span = view.dom.ownerDocument.createElement('span');
    span.className = 'effie-list-bullet';
    span.setAttribute('aria-hidden', 'true');
    span.textContent = '•';
    return span;
  }
}

class TaskWidget extends WidgetType {
  constructor(private checked: boolean, private label: string, private disabled: boolean) { super(); }
  eq(other: TaskWidget): boolean {
    return this.checked === other.checked && this.label === other.label && this.disabled === other.disabled;
  }
  private apply(input: HTMLInputElement): void {
    input.checked = this.checked;
    input.disabled = this.disabled;
    input.setAttribute('aria-label', this.label);
    input.title = this.label;
  }
  toDOM(view: EditorView): HTMLElement {
    const input = view.dom.ownerDocument.createElement('input');
    input.type = 'checkbox';
    input.className = 'task-list-item-checkbox effie-task-checkbox';
    this.apply(input);
    input.addEventListener('mousedown', event => event.preventDefault());
    input.addEventListener('change', () => {
      if (!view.dom.contains(input)) return;
      const at = view.posAtDOM(input);
      const task = structuralBlocks(view.state.doc.toString()).find(block => block.kind === 'task' && at >= block.from && at <= block.to);
      if (!task || task.kind !== 'task') return;
      if (view.state.readOnly) { input.checked = task.checked; return; }
      const checked = input.checked;
      if (checked === task.checked) return;
      view.dispatch({
        changes: { from: task.checkFrom, to: task.checkFrom + 1, insert: checked ? 'x' : ' ' },
        annotations: Transaction.userEvent.of('input.effie-task')
      });
    });
    return input;
  }
  updateDOM(dom: HTMLElement): boolean { this.apply(dom as HTMLInputElement); return true; }
}

const ruleWidget = new RuleWidget();
const bulletWidget = new BulletWidget();

export function mixedBlockExtension(
  getSettings: () => { visibleSyntax: boolean },
  getLabels: () => { complete: string; incomplete: string }
): Extension {
  const plugin = ViewPlugin.fromClass(class {
    decorations: DecorationSet = Decoration.none;
    atoms: DecorationSet = Decoration.none;
    private parsedDoc: EditorView['state']['doc'] | null = null;
    private blocks: ReturnType<typeof structuralBlocks> = [];
    constructor(private view: EditorView) { this.build(); }
    update(update: ViewUpdate): void {
      if (update.docChanged || update.viewportChanged || update.startState.readOnly !== update.state.readOnly
        || update.startState.field(editorLivePreviewField, false) !== update.state.field(editorLivePreviewField, false)) this.build();
    }
    private build(): void {
      if (!getSettings().visibleSyntax || this.view.state.field(editorLivePreviewField, false) !== false) {
        this.decorations = this.atoms = Decoration.none;
        return;
      }
      if (this.parsedDoc !== this.view.state.doc) {
        this.parsedDoc = this.view.state.doc;
        this.blocks = structuralBlocks(this.parsedDoc.toString());
      }
      const marks: Range<Decoration>[] = [];
      const atoms: Range<Decoration>[] = [];
      const labels = getLabels();
      for (const block of this.blocks) {
        if (!this.view.visibleRanges.some(range => block.from <= range.to && block.to >= range.from)) continue;
        if (block.kind === 'rule') {
          marks.push(Decoration.line({ class: 'effie-rule-line' }).range(block.lineFrom));
          atoms.push(Decoration.replace({ widget: ruleWidget }).range(block.from, block.to));
        } else if (block.kind === 'bullet') {
          atoms.push(Decoration.replace({ widget: bulletWidget }).range(block.from, block.to));
        } else {
          marks.push(Decoration.line({ class: block.checked ? 'effie-task-line effie-task-complete' : 'effie-task-line' }).range(block.lineFrom));
          if (block.prefix) atoms.push(Decoration.replace({}).range(block.prefix.from, block.prefix.to));
          const label = `${block.checked ? labels.incomplete : labels.complete}${block.label ? `: ${block.label}` : ''}`;
          atoms.push(Decoration.replace({ widget: new TaskWidget(block.checked, label, this.view.state.readOnly) }).range(block.from, block.to));
        }
      }
      this.atoms = Decoration.set(atoms, true);
      this.decorations = Decoration.set([...marks, ...atoms], true);
    }
  }, { decorations: value => value.decorations });
  return [plugin, EditorView.atomicRanges.of(view => view.plugin(plugin)?.atoms ?? Decoration.none)];
}
