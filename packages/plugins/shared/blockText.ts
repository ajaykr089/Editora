/** Elements that start a new line of text. */
export const BLOCK_ELEMENTS =
  'p,div,li,td,th,h1,h2,h3,h4,h5,h6,pre,blockquote,section,article,figure,figcaption,dt,dd,summary,caption,address,header,footer,aside,main,ul,ol,table,tr';

/** The text of one block, with the nodes it comes from: words are read across bold, links and other formatting. */
export interface TextBlock {
  text: string;
  nodes: Text[];
}

/** The document as blocks of text, in reading order. `skip` leaves elements out. */
export function readTextBlocks(root: Node, skip = ''): TextBlock[] {
  const blocks: TextBlock[] = [];
  let nodes: Text[] = [];
  const flush = () => {
    const text = nodes.map((node) => node.data).join('');
    if (text.trim()) blocks.push({ text, nodes });
    nodes = [];
  };
  const read = (parent: Node) => {
    parent.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) nodes.push(child as Text);
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const element = child as Element;
      if (skip && element.matches(skip)) return;
      const block = element.tagName === 'BR' || element.matches(BLOCK_ELEMENTS);
      if (block) flush();
      read(element);
      if (block) flush();
    });
  };
  read(root);
  flush();
  return blocks;
}

/** The place of `length` characters from `start` in a block. */
export function rangeInBlock({ nodes }: TextBlock, start: number, length: number): Range {
  const range = document.createRange();
  let offset = 0;
  nodes.forEach((node) => {
    const end = offset + node.data.length;
    if (start >= offset && start < end) range.setStart(node, start - offset);
    if (start + length > offset && start + length <= end) range.setEnd(node, start + length - offset);
    offset = end;
  });
  return range;
}
