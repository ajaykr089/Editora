import type { Block, Doc, Inline, Link } from '../../rich-text-convert/src/ast';

const LINK = /^(https?|mailto|tel|sms|ftp):/i;
const PICTURE = /^(https?:|file:|content:|data:image\/(?!svg))/i;
const SVG = /^data:image\/svg\+xml[;,]/i;
const SCHEME = /^[a-z][a-z\d+.-]*:/i;
// Browsers skip control characters and spaces in a scheme, so it is looked at without them.
// eslint-disable-next-line no-control-regex
const bare = (address: string) => address.replace(/[\u0000-\u0020\u007f-\u00a0]/g, '');
const isLink = (href: string) => LINK.test(bare(href)) || !SCHEME.test(bare(href));
// A picture that is SVG cannot run a script: that only happens when it is opened as a page.
const isPicture = (src: string) => PICTURE.test(bare(src)) || SVG.test(bare(src)) || !SCHEME.test(bare(src));

/** The document without links and pictures that could run something. */
export function cleanDoc(doc: Doc): Doc {
  const keep = (node: { link?: Link }) => {
    if (node.link && !isLink(node.link.href)) delete node.link;
  };
  const inlines = (nodes: Inline[]) =>
    nodes.filter((node) => {
      if (node.type !== 'break') keep(node);
      return node.type !== 'image' || isPicture(node.src);
    });
  const blocks = (list: Block[]): Block[] =>
    list.filter((block) => {
      if (block.type === 'paragraph' || block.type === 'heading') block.children = inlines(block.children);
      else if (block.type === 'blockquote') block.children = blocks(block.children);
      else if (block.type === 'list') block.items.forEach((item) => (item.children = blocks(item.children)));
      else if (block.type === 'table') block.rows.forEach((row) => row.cells.forEach((cell) => (cell.children = blocks(cell.children))));
      else if (block.type === 'image') {
        keep(block);
        return isPicture(block.src);
      }
      return true;
    });
  doc.children = blocks(doc.children);
  return doc;
}

/** With the marks of the editor's own checklists. Text and attributes hold no "<", so these are always tags. */
export const toEditorHtml = (html: string): string =>
  html
    .replace(/<ul>(?=<li data-checked=)/g, '<ul data-type="checklist">')
    .replace(/<li data-checked=/g, '<li data-type="checklist-item" data-checked=')
    .trim() || '<p><br></p>';
