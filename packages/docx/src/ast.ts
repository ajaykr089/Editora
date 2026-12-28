/**
 * The document tree @editora/rich-text-convert converts through (its "ast"
 * format). DOCX is read into it and written from it, so a Word file can go to
 * or come from any format rich-text-convert supports. Kept in step with that
 * package's ast.ts.
 */

export type Mark = 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'subscript' | 'superscript' | 'highlight';

export const MARKS: Mark[] = ['bold', 'italic', 'underline', 'strike', 'code', 'subscript', 'superscript', 'highlight'];

export interface Link {
  href: string;
  title?: string;
}

/** How text looks beyond its marks. Colours are `#rrggbb`, sizes are points. */
export interface TextStyle {
  color?: string;
  background?: string;
  size?: number;
  font?: string;
}

/** A comment on some text: the id of its thread, and of the element that marks the text when that is not `<id>-anchor`. */
export interface CommentRef {
  id: string;
  anchor?: string;
}

export type Align = 'left' | 'center' | 'right' | 'justify';

export interface TextNode {
  type: 'text';
  text: string;
  marks?: Mark[];
  style?: TextStyle;
  /** Links are a property of text, so a link can span text with different marks. */
  link?: Link;
  /** Comments on this text. The comments themselves are kept apart from the document. */
  comments?: CommentRef[];
  /** This text stands for a formula, or a part of one: neighbours with the same key are one formula. */
  formula?: Formula;
}

/** A formula as MathML. Its text nodes say the same on one line, for formats that cannot draw it. */
export interface Formula {
  mathml: string;
  key: number;
}

/** How a paragraph or heading sits on its lines. */
export interface BlockLayout {
  /** Space on the side the text starts from, in points. */
  indent?: number;
  /** Extra space before the first line, in points; negative for a hanging indent. */
  firstLine?: number;
  /** A multiple of the text size. */
  lineHeight?: number;
}

export interface BreakNode {
  type: 'break';
}

export interface ImageNode {
  type: 'image';
  src: string;
  alt?: string;
  title?: string;
  /** Size to show it at: CSS pixels, or (width only) a percentage of the space it sits in. Left out: its natural size. */
  width?: number | `${number}%`;
  height?: number;
  /** Position on the line, for an image that is a block of its own. */
  align?: Align;
  link?: Link;
}

export type Inline = TextNode | BreakNode | ImageNode;

export interface ParagraphNode extends BlockLayout {
  type: 'paragraph';
  children: Inline[];
  align?: Align;
  /** Name that links in the document (`#name`) go to. */
  id?: string;
}

export interface HeadingNode extends BlockLayout {
  type: 'heading';
  level: 1 | 2 | 3 | 4 | 5 | 6;
  children: Inline[];
  align?: Align;
  /** Name that links in the document (`#name`) go to. */
  id?: string;
}

export interface BlockquoteNode {
  type: 'blockquote';
  children: Block[];
}

export interface ListItemNode {
  children: Block[];
  /** Task lists: true/false; plain lists: undefined. */
  checked?: boolean;
}

export type ListNumbering = 'lower-alpha' | 'upper-alpha' | 'lower-roman' | 'upper-roman';

export interface ListNode {
  type: 'list';
  ordered: boolean;
  start?: number;
  /** Letters or roman numerals instead of numbers. */
  numbering?: ListNumbering;
  /** A table of contents (links to headings), or the notes that footnote numbers in the text link to. */
  role?: 'contents' | 'footnotes';
  items: ListItemNode[];
}

export interface CodeNode {
  type: 'code';
  text: string;
  language?: string;
}

export interface RuleNode {
  type: 'rule';
}

/** Content after this starts on a new page (print, PDF, Word). */
export interface PageBreakNode {
  type: 'pageBreak';
}

export interface TableCellNode {
  header?: boolean;
  colspan?: number;
  rowspan?: number;
  /** Fill colour, `#rrggbb`. */
  background?: string;
  children: Block[];
}

export interface TableNode {
  type: 'table';
  rows: Array<{ cells: TableCellNode[] }>;
  /** Column widths in CSS pixels, one per grid column; 0 where it is not known. */
  widths?: number[];
}

export type Block = ParagraphNode | HeadingNode | BlockquoteNode | ListNode | CodeNode | RuleNode | PageBreakNode | ImageNode | TableNode;

export interface Doc {
  type: 'doc';
  children: Block[];
}

// ---- helpers ------------------------------------------------------------------------

export const text = (value: string, marks?: Mark[], link?: Link): TextNode => {
  const node: TextNode = { type: 'text', text: value };
  if (marks && marks.length) node.marks = sortMarks(marks);
  if (link) node.link = link;
  return node;
};

export const paragraph = (children: Inline[] = []): ParagraphNode => ({ type: 'paragraph', children });

export function sortMarks(marks: Mark[]): Mark[] {
  return MARKS.filter((mark) => marks.includes(mark));
}

const sameLink = (a?: Link, b?: Link) => (a?.href ?? null) === (b?.href ?? null) && (a?.title ?? null) === (b?.title ?? null);
const STYLE_KEYS = ['color', 'background', 'size', 'font'] as const;
const sameStyle = (a?: TextStyle, b?: TextStyle) => STYLE_KEYS.every((key) => (a?.[key] ?? null) === (b?.[key] ?? null));

/** The style with a fixed key order and nothing empty, or undefined when nothing is left. */
export function cleanStyle(style?: TextStyle): TextStyle | undefined {
  const out: TextStyle = {};
  if (style?.color) out.color = style.color;
  if (style?.background) out.background = style.background;
  if (style?.size) out.size = style.size;
  if (style?.font) out.font = style.font;
  return Object.keys(out).length ? out : undefined;
}

const sameComments = (a?: CommentRef[], b?: CommentRef[]) => (a ?? []).map((one) => one.id).join('\n') === (b ?? []).map((one) => one.id).join('\n');
const sameMarks = (a?: Mark[], b?: Mark[]) => (a ?? []).join() === (b ?? []).join();

/** Merge neighbouring text with the same formatting and drop empty text. */
export function normalizeInlines(inlines: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const node of inlines) {
    if (node.type === 'text') {
      if (!node.text) continue;
      const previous = out[out.length - 1];
      if (previous?.type === 'text' && sameMarks(previous.marks, node.marks) && sameStyle(previous.style, node.style) && sameLink(previous.link, node.link) && sameComments(previous.comments, node.comments) && previous.formula?.key === node.formula?.key) {
        previous.text += node.text;
        continue;
      }
      const copy: TextNode = { type: 'text', text: node.text };
      if (node.marks?.length) copy.marks = sortMarks(node.marks);
      const style = cleanStyle(node.style);
      if (style) copy.style = style;
      if (node.link) copy.link = { ...node.link };
      if (node.comments?.length) copy.comments = node.comments.map(({ id, anchor }) => (anchor && anchor !== `${id}-anchor` ? { id, anchor } : { id }));
      if (node.formula) copy.formula = { ...node.formula };
      out.push(copy);
    } else {
      out.push({ ...node });
    }
  }
  return out;
}

/** The layout of a block without what changes nothing. */
export function blockLayout({ indent, firstLine, lineHeight }: BlockLayout): BlockLayout {
  return { ...(indent && indent > 0 ? { indent } : {}), ...(firstLine ? { firstLine } : {}), ...(lineHeight && lineHeight > 0 ? { lineHeight } : {}) };
}

/** Deep-normalize a document so documents that mean the same thing compare equal. */
export function normalize(doc: Doc): Doc {
  const block = (node: Block): Block => {
    switch (node.type) {
      case 'paragraph': {
        const children = normalizeInlines(node.children);
        // A paragraph holding only an image is a block image: formats disagree on which they write.
        if (children.length === 1 && children[0].type === 'image') return block(node.align && !children[0].align ? { ...children[0], align: node.align } : children[0]);
        const copy: ParagraphNode = { type: 'paragraph', children };
        if (node.align && node.align !== 'left') copy.align = node.align;
        if (node.id) copy.id = node.id;
        return Object.assign(copy, blockLayout(node));
      }
      case 'heading': {
        const copy: HeadingNode = { type: 'heading', level: node.level, children: normalizeInlines(node.children) };
        if (node.align && node.align !== 'left') copy.align = node.align;
        if (node.id) copy.id = node.id;
        return Object.assign(copy, blockLayout(node));
      }
      case 'blockquote':
        return { type: 'blockquote', children: node.children.map(block) };
      case 'list': {
        const list: ListNode = { type: 'list', ordered: node.ordered, items: node.items.map((item) => {
          const copy: ListItemNode = { children: item.children.map(block) };
          if (item.checked !== undefined) copy.checked = item.checked;
          return copy;
        }) };
        if (node.ordered && node.start !== undefined && node.start !== 1) list.start = node.start;
        if (node.ordered && node.numbering) list.numbering = node.numbering;
        if (node.role) list.role = node.role;
        return list;
      }
      case 'table': {
        const table: TableNode = {
          type: 'table',
          rows: node.rows.map((row) => ({
            cells: row.cells.map((cell) => {
              const copy: TableCellNode = { children: cell.children.map(block) };
              if (cell.header) copy.header = true;
              if (cell.colspan && cell.colspan > 1) copy.colspan = cell.colspan;
              if (cell.rowspan && cell.rowspan > 1) copy.rowspan = cell.rowspan;
              if (cell.background) copy.background = cell.background;
              return copy;
            }),
          })),
        };
        if (node.widths?.some((width) => width > 0)) table.widths = [...node.widths];
        return table;
      }
      case 'code': {
        const code: CodeNode = { type: 'code', text: node.text };
        if (node.language) code.language = node.language;
        return code;
      }
      case 'image': {
        const image: ImageNode = { type: 'image', src: node.src };
        if (node.alt) image.alt = node.alt;
        if (node.title) image.title = node.title;
        if (node.width) image.width = node.width;
        if (node.height) image.height = node.height;
        if (node.align && node.align !== 'left') image.align = node.align;
        if (node.link) image.link = { ...node.link };
        return image;
      }
      default:
        return { ...node };
    }
  };
  return { type: 'doc', children: doc.children.map(block) };
}

/** Plain text of inline content (for formats that cannot hold structure there). */
export function inlineText(inlines: Inline[]): string {
  return inlines.map((node) => (node.type === 'text' ? node.text : node.type === 'break' ? '\n' : node.alt ?? '')).join('');
}

/** Inline content of a block list, joining paragraphs with line breaks (for cells and items of flat formats). */
export function flattenToInlines(blocks: Block[]): { inlines: Inline[]; lossy: boolean } {
  const inlines: Inline[] = [];
  let lossy = false;
  blocks.forEach((child, index) => {
    if (index > 0) inlines.push({ type: 'break' });
    if (child.type === 'paragraph' || child.type === 'heading') {
      inlines.push(...child.children);
      if (child.type === 'heading') lossy = true;
    } else if (child.type === 'image') {
      inlines.push(child);
    } else {
      lossy = true;
      const flat = child.type === 'code' ? [text(child.text, ['code'])] : child.type === 'rule' || child.type === 'pageBreak' ? [] : flattenToInlines(blockChildren(child)).inlines;
      inlines.push(...flat);
    }
  });
  return { inlines, lossy };
}

function blockChildren(block: Block): Block[] {
  if (block.type === 'blockquote') return block.children;
  if (block.type === 'list') return block.items.flatMap((item) => item.children);
  if (block.type === 'table') return block.rows.flatMap((row) => row.cells.flatMap((cell) => cell.children));
  return [];
}
