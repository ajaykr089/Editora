/**
 * The text of the document in runs that read as one: a word may be spread over several text nodes ("mis<b>take</b>"),
 * and two words in neighbouring paragraphs are never one.
 */
export interface TextRun {
  text: string;
  nodes: Array<{ node: Text; start: number }>;
}

/** Text that is not the author's prose, or cannot be changed in place. */
const SKIP =
  'code, pre, kbd, samp, var, script, style, [spellcheck="false"], [translate="no"], .rte-merge-tag, [data-merge-tag], [data-track-change="delete"]';
/** Locked pieces (mentions, embeds) are skipped, except tracked insertions, whose text is new and needs checking most. */
const LOCKED = '[contenteditable="false"]:not([data-track-change="insert"])';
const INLINE = /^(?:A|ABBR|ACRONYM|B|BDI|BDO|BIG|CITE|DEL|DFN|EM|FONT|I|INS|LABEL|MARK|Q|S|SMALL|SPAN|STRIKE|STRONG|SUB|SUP|TIME|TT|U|WBR)$/;

export function textRuns(content: HTMLElement, language: string): TextRun[] {
  const runs: TextRun[] = [];
  let run: TextRun = { text: '', nodes: [] };
  const end = () => {
    if (run.text.trim()) runs.push(run);
    run = { text: '', nodes: [] };
  };
  const wanted = language.toLowerCase().split('-')[0];
  const walk = (parent: Node) => {
    for (let node = parent.firstChild; node; node = node.nextSibling) {
      if (node instanceof Text) {
        if (!node.data) continue;
        run.nodes.push({ node, start: run.text.length });
        run.text += node.data;
        continue;
      }
      if (!(node instanceof HTMLElement)) continue;
      const lang = node.getAttribute('lang');
      const foreign = lang !== null && lang !== '' && lang.toLowerCase().split('-')[0] !== wanted;
      const skipped = foreign || node.matches(SKIP) || node.matches(LOCKED);
      const inline = INLINE.test(node.tagName) && !(node.tagName === 'SPAN' && skipped);
      if (!inline || skipped) end();
      if (!skipped) walk(node);
      if (!inline || skipped) end();
    }
  };
  walk(content);
  end();
  return runs;
}

/** The part of the document that shows characters `start` to `end` of a run. */
export function rangeIn(run: TextRun, start: number, end: number): Range {
  const range = document.createRange();
  const at = (offset: number, isEnd: boolean) => {
    let found = run.nodes[0];
    for (const entry of run.nodes) if (isEnd ? entry.start < offset : entry.start <= offset) found = entry;
    return [found.node, offset - found.start] as const;
  };
  range.setStart(...at(start, false));
  range.setEnd(...at(end, true));
  return range;
}

/** Puts `text` in place of what the range covers, in the formatting of its first letter. */
export function replaceRange(range: Range, text: string): void {
  const { startContainer, startOffset, endContainer, endOffset } = range;
  if (!(startContainer instanceof Text) || !(endContainer instanceof Text)) return;
  if (startContainer === endContainer) {
    startContainer.replaceData(startOffset, endOffset - startOffset, text);
    return;
  }
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if (range.intersectsNode(node)) nodes.push(node as Text);
  endContainer.replaceData(0, endOffset, '');
  nodes.forEach((node) => {
    if (node !== startContainer && node !== endContainer) node.data = '';
  });
  startContainer.replaceData(startOffset, startContainer.length - startOffset, text);
  // "<b>take</b>" whose letters all went is not left behind empty.
  nodes.forEach((node) => {
    let empty: Node = node;
    while (!empty.textContent && empty.parentNode && INLINE.test((empty.parentNode as Element).tagName) && empty.parentNode.childNodes.length === 1) {
      empty = empty.parentNode;
    }
    if (!empty.textContent && node !== startContainer) (empty as ChildNode).remove();
  });
}
