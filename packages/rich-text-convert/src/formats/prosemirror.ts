import { cleanStyle, normalizeInlines, paragraph, type Align, type Block, type Doc, type ImageNode, type Inline, type Link, type Mark, type TableCellNode, type TextStyle } from '../ast';
import { imageBox, parseAlign, parseColor, parseFont, parseSize } from '../css';
import type { Report } from '../report';

/**
 * Tiptap and ProseMirror JSON. `tiptap` uses Tiptap's StarterKit names
 * (bulletList, codeBlock, bold...); `prosemirror` uses prosemirror-schema-basic
 * and -list names (bullet_list, code_block, strong...). Reading accepts both.
 */
export type ProseMirrorFlavor = 'tiptap' | 'prosemirror';

export interface TiptapWriteOptions {
  /**
   * Write text colours, sizes and fonts as `textStyle` marks. Off by default, because Tiptap refuses a document with a
   * mark its schema does not know: turn it on when your editor has TextStyle with Color, FontSize and FontFamily.
   */
  textStyle?: boolean;
}

export interface PMNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PMNode[];
  text?: string;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
}

const READ_MARKS: Record<string, Mark> = {
  bold: 'bold', strong: 'bold', italic: 'italic', em: 'italic', underline: 'underline', strike: 'strike',
  strikethrough: 'strike', code: 'code', subscript: 'subscript', superscript: 'superscript', highlight: 'highlight',
};

const NAMES = {
  tiptap: {
    bulletList: 'bulletList', orderedList: 'orderedList', listItem: 'listItem', taskList: 'taskList', taskItem: 'taskItem',
    codeBlock: 'codeBlock', rule: 'horizontalRule', hardBreak: 'hardBreak', bold: 'bold', italic: 'italic',
  },
  prosemirror: {
    bulletList: 'bullet_list', orderedList: 'ordered_list', listItem: 'list_item', taskList: 'bullet_list', taskItem: 'list_item',
    codeBlock: 'code_block', rule: 'horizontal_rule', hardBreak: 'hard_break', bold: 'strong', italic: 'em',
  },
};

// ---- reading ----------------------------------------------------------------------------

function readInlineContent(nodes: PMNode[] = [], report: Report): Inline[] {
  const out: Inline[] = [];
  for (const node of nodes) {
    if (node.type === 'text') {
      const marks: Mark[] = [];
      let link: Link | undefined;
      let style: TextStyle = {};
      for (const mark of node.marks ?? []) {
        if (mark.type === 'link') link = { href: String(mark.attrs?.href ?? ''), ...(mark.attrs?.title ? { title: String(mark.attrs.title) } : {}) };
        else if (READ_MARKS[mark.type]) {
          marks.push(READ_MARKS[mark.type]);
          if (mark.type === 'highlight' && mark.attrs?.color) style.background = parseColor(mark.attrs.color);
        } else if (mark.type === 'textStyle' || mark.type === 'text_style') {
          const { color, backgroundColor, fontSize, fontFamily } = mark.attrs ?? {};
          style = { ...style, ...cleanStyle({ color: parseColor(color), background: parseColor(backgroundColor), size: parseSize(fontSize), font: parseFont(fontFamily) }) };
        }
        else report.warn(`Unsupported mark "${mark.type}" was dropped`);
      }
      out.push({ type: 'text', text: node.text ?? '', ...(marks.length ? { marks } : {}), ...(cleanStyle(style) ? { style } : {}), ...(link ? { link } : {}) });
    } else if (node.type === 'hardBreak' || node.type === 'hard_break') out.push({ type: 'break' });
    else if (node.type === 'image') out.push(image(node));
    else if (node.type === 'mention') out.push({ type: 'text', text: `@${String(node.attrs?.label ?? node.attrs?.id ?? '')}` });
    else report.warn(`Unsupported inline node "${node.type}" was dropped`);
  }
  return normalizeInlines(out);
}

function alignOf(node: PMNode): { align?: Align } {
  const align = parseAlign(node.attrs?.textAlign ?? node.attrs?.align);
  return align && align !== 'left' ? { align } : {};
}

function image(node: PMNode): ImageNode {
  const attrs = node.attrs ?? {};
  return { type: 'image', src: String(attrs.src ?? ''), ...(attrs.alt ? { alt: String(attrs.alt) } : {}), ...(attrs.title ? { title: String(attrs.title) } : {}), ...imageBox({}, attrs), ...alignOf(node) };
}

/** `colwidth` on the cells of the first row: one width per column, or null where the user set none. */
function tableWidths(table: PMNode): { widths?: number[] } {
  const widths = (table.content?.[0]?.content ?? []).flatMap((cell) => {
    const set = cell.attrs?.colwidth;
    return Array.from({ length: Math.max(1, Math.min(1000, Number(cell.attrs?.colspan ?? 1) || 1)) }, (_, index) => (Array.isArray(set) ? Math.round(Number(set[index]) || 0) : 0));
  });
  return widths.some((width) => width > 0) ? { widths } : {};
}

function readBlockContent(nodes: PMNode[] = [], report: Report): Block[] {
  const out: Block[] = [];
  for (const node of nodes) {
    switch (node.type) {
      case 'paragraph':
        out.push({ ...paragraph(readInlineContent(node.content, report)), ...alignOf(node) });
        break;
      case 'heading':
        out.push({ type: 'heading', level: Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1))) as 1, children: readInlineContent(node.content, report), ...alignOf(node) });
        break;
      case 'blockquote':
        out.push({ type: 'blockquote', children: readBlockContent(node.content, report) });
        break;
      case 'bulletList':
      case 'bullet_list':
      case 'orderedList':
      case 'ordered_list':
      case 'taskList': {
        const ordered = node.type === 'orderedList' || node.type === 'ordered_list';
        const start = Number(node.attrs?.start ?? node.attrs?.order ?? 1);
        out.push({
          type: 'list',
          ordered,
          ...(ordered && start !== 1 ? { start } : {}),
          items: (node.content ?? []).map((item) => ({
            children: readBlockContent(item.content, report),
            ...(item.type === 'taskItem' || item.attrs?.checked !== undefined ? { checked: Boolean(item.attrs?.checked) } : {}),
          })),
        });
        break;
      }
      case 'codeBlock':
      case 'code_block': {
        const language = node.attrs?.language ?? node.attrs?.params;
        out.push({ type: 'code', text: (node.content ?? []).map((child) => child.text ?? '').join(''), ...(language ? { language: String(language) } : {}) });
        break;
      }
      case 'horizontalRule':
      case 'horizontal_rule':
        out.push({ type: 'rule' });
        break;
      // Not in StarterKit or prosemirror-schema-basic; page-break extensions use these names.
      case 'pageBreak':
      case 'page_break':
        out.push({ type: 'pageBreak' });
        break;
      case 'image':
        out.push(image(node));
        break;
      case 'table':
        out.push({
          type: 'table',
          rows: (node.content ?? []).map((row) => ({
            cells: (row.content ?? []).map((cell) => {
              const result: TableCellNode = { children: readBlockContent(cell.content, report) };
              if (cell.type === 'tableHeader' || cell.type === 'table_header') result.header = true;
              const colspan = Number(cell.attrs?.colspan ?? 1);
              const rowspan = Number(cell.attrs?.rowspan ?? 1);
              if (colspan > 1) result.colspan = colspan;
              if (rowspan > 1) result.rowspan = rowspan;
              const background = parseColor(cell.attrs?.backgroundColor ?? cell.attrs?.background);
              if (background) result.background = background;
              return result;
            }),
          })),
          ...tableWidths(node),
        });
        break;
      default:
        if (node.content?.length) {
          report.warn(`Unsupported block "${node.type}" was unwrapped`);
          out.push(...readBlockContent(node.content, report));
        } else report.warn(`Unsupported block "${node.type}" was dropped`);
    }
  }
  return out;
}

export function readProseMirror(input: PMNode, report: Report): Doc {
  if (input?.type !== 'doc') throw new Error('Expected ProseMirror/Tiptap JSON with type "doc".');
  return { type: 'doc', children: readBlockContent(input.content, report) };
}

// ---- writing ----------------------------------------------------------------------------

const WRITE_MARKS: Record<ProseMirrorFlavor, Record<Mark, string | null>> = {
  tiptap: { bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strike', code: 'code', subscript: 'subscript', superscript: 'superscript', highlight: 'highlight' },
  prosemirror: { bold: 'strong', italic: 'em', underline: null, strike: null, code: 'code', subscript: null, superscript: null, highlight: null },
};

// Unknown attributes are ignored by ProseMirror, so these are safe whether or not the editor has the extension.
const imageAttrs = (node: ImageNode) => ({ src: node.src, alt: node.alt ?? null, title: node.title ?? null, ...(node.width ? { width: node.width } : {}), ...(node.height ? { height: node.height } : {}) });
const alignAttrs = (block: { align?: Align }) => (block.align ? { textAlign: block.align } : undefined);

function styleMarks(node: Extract<Inline, { type: 'text' }>): NonNullable<PMNode['marks']> {
  const { color, size, font } = node.style ?? {};
  const background = node.marks?.includes('highlight') ? undefined : node.style?.background;
  const attrs = { ...(color ? { color } : {}), ...(background ? { backgroundColor: background } : {}), ...(size ? { fontSize: `${size}pt` } : {}), ...(font ? { fontFamily: font } : {}) };
  return Object.keys(attrs).length ? [{ type: 'textStyle', attrs }] : [];
}

function writeInlineContent(inlines: Inline[], flavor: ProseMirrorFlavor, report: Report, options: TiptapWriteOptions): PMNode[] {
  const names = NAMES[flavor];
  return inlines.map((node): PMNode => {
    if (node.type === 'break') return { type: names.hardBreak };
    if (node.type === 'image') return { type: 'image', attrs: imageAttrs(node) };
    const marks: NonNullable<PMNode['marks']> = [];
    for (const mark of node.marks ?? []) {
      const name = WRITE_MARKS[flavor][mark];
      if (name) marks.push(mark === 'highlight' && node.style?.background ? { type: name, attrs: { color: node.style.background } } : { type: name });
      else report.warn(`The basic ProseMirror schema has no "${mark}" mark; it was dropped`);
    }
    if (flavor === 'tiptap' && options.textStyle) marks.push(...styleMarks(node));
    if (node.link) marks.push({ type: 'link', attrs: { href: node.link.href, title: node.link.title ?? null } });
    return { type: 'text', text: node.text, ...(marks.length ? { marks } : {}) };
  });
}

function textBlock(type: string, inlines: Inline[], flavor: ProseMirrorFlavor, report: Report, options: TiptapWriteOptions, attrs?: Record<string, unknown>): PMNode {
  const content = writeInlineContent(inlines, flavor, report, options);
  return { type, ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) };
}

/** The widths of the columns a cell of the first row covers, as Tiptap and prosemirror-tables store them. */
function colwidth(table: Extract<Block, { type: 'table' }>, row: { cells: TableCellNode[] }, cell: TableCellNode): number[] | null {
  if (!table.widths || row !== table.rows[0]) return null;
  const at = row.cells.slice(0, row.cells.indexOf(cell)).reduce((sum, before) => sum + (before.colspan ?? 1), 0);
  const widths = table.widths.slice(at, at + (cell.colspan ?? 1));
  return widths.length && widths.every((width) => width > 0) ? widths : null;
}

function writeBlockContent(blocks: Block[], flavor: ProseMirrorFlavor, report: Report, options: TiptapWriteOptions): PMNode[] {
  const names = NAMES[flavor];
  const out: PMNode[] = [];
  for (const block of blocks) {
    switch (block.type) {
      case 'paragraph': {
        if (flavor === 'tiptap' && block.children.some((node) => node.type === 'image')) {
          // Tiptap's Image node is a block: split the paragraph around it.
          let run: Inline[] = [];
          const flush = () => {
            if (run.length) out.push(textBlock('paragraph', run, flavor, report, options, alignAttrs(block)));
            run = [];
          };
          for (const node of block.children) {
            if (node.type === 'image') {
              flush();
              out.push({ type: 'image', attrs: imageAttrs(node) });
            } else run.push(node);
          }
          flush();
        } else out.push(textBlock('paragraph', block.children, flavor, report, options, alignAttrs(block)));
        break;
      }
      case 'heading':
        out.push(textBlock('heading', block.children, flavor, report, options, { level: block.level, ...alignAttrs(block) }));
        break;
      case 'blockquote':
        out.push({ type: 'blockquote', content: writeBlockContent(block.children, flavor, report, options) });
        break;
      case 'list': {
        const task = block.items.some((item) => item.checked !== undefined);
        if (task && flavor === 'prosemirror') report.warn('The basic ProseMirror schema has no task lists; checkboxes were dropped');
        const type = task && flavor === 'tiptap' ? names.taskList : block.ordered ? names.orderedList : names.bulletList;
        const attrs = block.ordered && !task ? (flavor === 'tiptap' ? { start: block.start ?? 1 } : { order: block.start ?? 1 }) : undefined;
        out.push({
          type,
          ...(attrs ? { attrs } : {}),
          content: block.items.map((item) => ({
            type: task && flavor === 'tiptap' ? names.taskItem : names.listItem,
            ...(task && flavor === 'tiptap' ? { attrs: { checked: Boolean(item.checked) } } : {}),
            content: writeBlockContent(item.children.length ? item.children : [paragraph()], flavor, report, options),
          })),
        });
        break;
      }
      case 'code':
        out.push({ type: names.codeBlock, attrs: flavor === 'tiptap' ? { language: block.language ?? null } : { params: block.language ?? '' }, ...(block.text ? { content: [{ type: 'text', text: block.text }] } : {}) });
        break;
      case 'rule':
        out.push({ type: names.rule });
        break;
      case 'pageBreak':
        report.warn(`Page breaks were dropped; ${flavor === 'tiptap' ? 'Tiptap' : 'ProseMirror'} has no built-in page-break node`);
        break;
      case 'image':
        if (flavor === 'tiptap') out.push({ type: 'image', attrs: imageAttrs(block) });
        else out.push({ type: 'paragraph', content: [{ type: 'image', attrs: imageAttrs(block) }] });
        break;
      case 'table':
        if (flavor === 'prosemirror') {
          // prosemirror-tables uses snake_case names.
          out.push({
            type: 'table',
            content: block.rows.map((row) => ({
              type: 'table_row',
              content: row.cells.map((cell) => ({
                type: cell.header ? 'table_header' : 'table_cell',
                attrs: { colspan: cell.colspan ?? 1, rowspan: cell.rowspan ?? 1, colwidth: colwidth(block, row, cell), ...(cell.background ? { backgroundColor: cell.background } : {}) },
                content: writeBlockContent(cell.children.length ? cell.children : [paragraph()], flavor, report, options),
              })),
            })),
          });
        } else {
          out.push({
            type: 'table',
            content: block.rows.map((row) => ({
              type: 'tableRow',
              content: row.cells.map((cell) => ({
                type: cell.header ? 'tableHeader' : 'tableCell',
                attrs: { colspan: cell.colspan ?? 1, rowspan: cell.rowspan ?? 1, colwidth: colwidth(block, row, cell), ...(cell.background ? { backgroundColor: cell.background } : {}) },
                content: writeBlockContent(cell.children.length ? cell.children : [paragraph()], flavor, report, options),
              })),
            })),
          });
        }
        break;
    }
  }
  return out;
}

export function writeProseMirror(doc: Doc, report: Report, flavor: ProseMirrorFlavor = 'tiptap', options: TiptapWriteOptions = {}): PMNode {
  const content = writeBlockContent(doc.children, flavor, report, options);
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}
