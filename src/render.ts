import type { MarkdownPostProcessorContext } from 'obsidian';
import { commentMarkerRoles } from './syntax';

const skip = 'code, pre, a, script, style, textarea, .math, mjx-container, .effie-comment, .frontmatter';

/** Wrap DOM ranges rather than using innerHTML; nested emphasis remains intact. */
export function renderComments(element: HTMLElement, ctx: MarkdownPostProcessorContext): void {
  if (element.closest(skip)) return;
  const info = ctx.getSectionInfo(element);
  if (!info) return;
  const source = info.text.split('\n').slice(info.lineStart, info.lineEnd + 1).join('\n');
  const roles = commentMarkerRoles(source);
  if (!roles.includes('open')) return;
  const doc = element.ownerDocument;
  const walker = doc.createTreeWalker(element, 4 /* SHOW_TEXT */);
  const nodes: { node: Text; from: number; to: number }[] = [];
  let flat = '';
  let current: Node | null;
  while ((current = walker.nextNode())) {
    if (current.parentElement?.closest(skip)) continue;
    const value = current.nodeValue ?? '';
    nodes.push({ node: current as Text, from: flat.length, to: flat.length + value.length });
    flat += value;
  }
  const tokens = [...flat.matchAll(/\+\+/g)];
  // Source/DOM mismatch (e.g. another plugin changed the section): keep it literal.
  if (tokens.length !== roles.length) return;
  const pairs: { from: number; to: number }[] = [];
  let start: number | null = null;
  roles.forEach((role, i) => {
    if (role === 'open') start = tokens[i].index;
    else if (role === 'close' && start !== null) { pairs.push({ from: start, to: tokens[i].index + 2 }); start = null; }
  });
  const point = (pos: number, end = false) => nodes.find(n => end ? n.from < pos && n.to >= pos : n.from <= pos && n.to > pos);
  for (const pair of pairs.reverse()) {
    const first = point(pair.from);
    const last = point(pair.to, true);
    if (!first || !last) continue;
    const range = doc.createRange();
    range.setStart(first.node, pair.from - first.from);
    range.setEnd(last.node, pair.to - last.from);
    const span = doc.createElement('span');
    span.className = 'effie-comment';
    span.append(range.extractContents());
    // Keep punctuation out of the visible content without interpreting any HTML.
    const contentWalker = doc.createTreeWalker(span, 4);
    const textNodes: Text[] = [];
    while ((current = contentWalker.nextNode())) textNodes.push(current as Text);
    if (textNodes.length) {
      const firstText = textNodes[0];
      firstText.data = firstText.data.slice(2);
      const lastText = textNodes[textNodes.length - 1];
      lastText.data = lastText.data.slice(0, -2);
    }
    range.insertNode(span);
  }
}
