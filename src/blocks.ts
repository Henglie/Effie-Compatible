import { markdown, overlaps, protectedSpans, type Span } from './syntax';

export type StructuralBlock =
  | (Span & { kind: 'rule'; lineFrom: number })
  | (Span & { kind: 'bullet' })
  | (Span & { kind: 'task'; lineFrom: number; checkFrom: number; checked: boolean; label: string; prefix?: Span });

export function structuralBlocks(text: string): StructuralBlock[] {
  if (!/(?:^|\n)[ \t>]*(?:[-+*_]|\d+[.)])/.test(text)) return [];
  const tree = markdown.parse(text);
  const protectedRanges = protectedSpans(text, false, false, tree);
  const blocked = (span: Span) => protectedRanges.some(range => overlaps(range, span));
  const lineFrom = (at: number) => text.lastIndexOf('\n', at - 1) + 1;
  const blocks: StructuralBlock[] = [];
  tree.iterate({ enter(node) {
    if (node.name === 'HorizontalRule' && !blocked(node)) {
      blocks.push({ kind: 'rule', from: node.from, to: node.to, lineFrom: lineFrom(node.from) });
    } else if (node.name === 'ListItem') {
      const mark = node.node.getChild('ListMark');
      if (!mark || blocked(mark)) return;
      const task = node.node.getChild('Task')?.getChild('TaskMarker');
      const unordered = /^[-+*]$/.test(text.slice(mark.from, mark.to));
      if (task && !blocked(task)) {
        const sameLine = lineFrom(mark.from) === lineFrom(task.from);
        if (unordered && !sameLine) blocks.push({ kind: 'bullet', from: mark.from, to: mark.to });
        const end = text.indexOf('\n', task.to);
        blocks.push({ kind: 'task', from: task.from, to: task.to, lineFrom: lineFrom(task.from),
          checkFrom: task.from + 1, checked: /[xX]/.test(text[task.from + 1]),
          label: text.slice(task.to, end < 0 ? text.length : end).trim().slice(0, 200),
          prefix: unordered && sameLine ? { from: mark.from, to: task.from } : undefined });
      } else if (unordered) {
        blocks.push({ kind: 'bullet', from: mark.from, to: mark.to });
      }
    }
  } });
  return blocks;
}
