import { blockLayout, cleanStyle, normalizeInlines, paragraph, type Align, type Block, type BlockLayout, type CommentRef, type Doc, type ImageNode, type Inline, type Link, type ListNode, type ListNumbering, type Mark, type TableCellNode, type TextStyle } from '../ast';
import { cssOf, declarations, imageBox, parseAlign, parseColor, parseFont, parseLineHeight, parseLength, parseSize, textStyleOf } from '../css';
import { escapeAttr, escapeText, parseHtml, type HElement, type HNode } from '../html-parser';
import { formulaIn, isDisplayFormula, readFormula } from '../mathml';
import type { Report } from '../report';
import { readSvg } from '../svg';

const MARK_TAGS: Record<string, Mark> = {
  strong: 'bold', b: 'bold', em: 'italic', i: 'italic', cite: 'italic', u: 'underline', ins: 'underline',
  s: 'strike', del: 'strike', strike: 'strike', code: 'code', kbd: 'code', samp: 'code', tt: 'code',
  sub: 'subscript', sup: 'superscript', mark: 'highlight',
};
const SKIP = new Set(['script', 'style', 'template', 'noscript', 'head', 'title', 'meta', 'link', 'iframe', 'object', 'embed', 'svg', 'canvas', 'form', 'input', 'button', 'select', 'textarea', 'video', 'audio']);
const BLOCKS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'pre', 'hr', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav', 'figure', 'figcaption', 'dl', 'dt', 'dd', 'address', 'details', 'summary', 'body', 'html', '#root']);

const isElement = (node: HNode): node is HElement => typeof node !== 'string';
const hasClass = (element: HElement, name: string) => (element.attrs.class ?? '').split(/\s+/).includes(name);

// Page breaks: Editora's page-break plugin writes `<div class="rte-page-break" data-type="page-break">`; Word, Google
// Docs and print stylesheets use `page-break-before/after: always` (or the newer `break-before/after: page`).
const BREAK_BEFORE = /(?:^|;)\s*(?:page-break-before\s*:\s*always|break-before\s*:\s*(?:page|always|left|right|recto|verso))\b/i;
const BREAK_AFTER = /(?:^|;)\s*(?:page-break-after\s*:\s*always|break-after\s*:\s*(?:page|always|left|right|recto|verso))\b/i;

/** The HTML written for a page break: what the page-break plugin reads, and a break when printed anywhere else. */
export const PAGE_BREAK_HTML = '<div class="rte-page-break" data-type="page-break" data-page-break="true" contenteditable="false" style="page-break-after: always"></div>';

function hasContent(node: HNode): boolean {
  if (!isElement(node)) return node.trim() !== '';
  return node.tag === 'img' || node.children.some(hasContent);
}

/** An element that is only a page break: the plugin's marker, or an empty element (often `<br>` or `<hr>`) with a break style. */
function isPageBreakMarker(element: HElement): boolean {
  const classes = (element.attrs.class ?? '').split(/\s+/);
  if (classes.includes('rte-page-break') || element.attrs['data-type'] === 'page-break' || element.attrs['data-page-break'] === 'true') return true;
  const style = element.attrs.style ?? '';
  return (BREAK_BEFORE.test(style) || BREAK_AFTER.test(style)) && !hasContent(element);
}

function styleMarks(element: HElement): Mark[] {
  const style = element.attrs.style ?? '';
  const marks: Mark[] = [];
  if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(style)) marks.push('bold');
  if (/font-style\s*:\s*italic/i.test(style)) marks.push('italic');
  if (/text-decoration[^;]*underline/i.test(style)) marks.push('underline');
  if (/text-decoration[^;]*line-through/i.test(style)) marks.push('strike');
  return marks;
}

// ---- reading ----------------------------------------------------------------------------

/** What text takes over from the elements around it. */
interface Inherited {
  style?: TextStyle;
  align?: Align;
  indent?: number;
  lineHeight?: number;
  /** The first list in here is a table of contents, or the footnotes. */
  role?: ListNode['role'];
}

/** What starts its own column: an indent outside of it is not one of its paragraphs. */
const OWN_COLUMN = new Set(['li', 'ul', 'ol', 'blockquote', 'table', 'tbody', 'thead', 'tfoot', 'tr', 'td', 'th', 'caption', 'body', 'html']);

function roleOf(element: HElement): ListNode['role'] {
  const named = (...names: string[]) => names.some((name) => hasClass(element, name));
  if (element.attrs['data-type'] === 'toc' || element.attrs.role === 'doc-toc' || named('rte-toc', 'toc', 'table-of-contents')) return 'contents';
  if (element.attrs['data-type'] === 'footnotes' || element.attrs.role === 'doc-endnotes' || element.attrs['data-footnotes'] !== undefined || named('rte-footnotes', 'footnotes')) return 'footnotes';
  return undefined;
}

const NUMBERING: Record<string, ListNumbering> = { a: 'lower-alpha', A: 'upper-alpha', i: 'lower-roman', I: 'upper-roman', 'lower-latin': 'lower-alpha', 'upper-latin': 'upper-alpha' };

function numberingOf(element: HElement): ListNumbering | undefined {
  const css = declarations(element.attrs.style);
  const named = (css['list-style-type'] ?? css['list-style'] ?? '').match(/(lower|upper)-(alpha|latin|roman)/i)?.[0].toLowerCase();
  if (named) return NUMBERING[named] ?? (named as ListNumbering);
  return NUMBERING[element.attrs.type ?? ''];
}

function inherit(element: HElement, from: Inherited): Inherited {
  const css = declarations(element.attrs.style);
  // A block's background is the block's, not its text's.
  const own = textStyleOf(css);
  const style = cleanStyle({ ...from.style, ...own, background: undefined });
  const align = parseAlign(css['text-align'] ?? element.attrs.align) ?? (element.tag === 'center' ? 'center' : from.align);
  const side = css['margin-inline-start'] ?? css['padding-inline-start'];
  const column = OWN_COLUMN.has(element.tag);
  const ownIndent = column ? 0 : side !== undefined ? parseLength(side) : ['left', 'right'].reduce((sum, edge) => {
    // The indent button uses the side the text starts from; on the right that is right-to-left text.
    if (edge === 'right' && element.attrs.dir !== 'rtl' && css.direction !== 'rtl') return sum;
    if (edge === 'left' && css['margin-left'] === 'auto') return sum;
    return sum + parseLength(css[`padding-${edge}`]) + parseLength(css[`margin-${edge}`]);
  }, 0);
  const indent = (column ? 0 : from.indent ?? 0) + Math.max(0, ownIndent);
  const lineHeight = parseLineHeight(css['line-height']) ?? from.lineHeight;
  const role = roleOf(element) ?? from.role;
  return { ...(style ? { style } : {}), ...(align ? { align } : {}), ...(indent > 0 ? { indent } : {}), ...(lineHeight ? { lineHeight } : {}), ...(role ? { role } : {}) };
}

/** The layout a paragraph or heading gets from its own style and the elements around it. */
function layoutOf(element: HElement | undefined, inner: Inherited): BlockLayout {
  const css = declarations(element?.attrs.style);
  return blockLayout({ indent: inner.indent, firstLine: parseLength(css['text-indent']), lineHeight: inner.lineHeight });
}

/** Old markup still pasted from email: <font color="red" size="5" face="Arial">. */
function fontTagStyle(element: HElement): TextStyle | undefined {
  if (element.tag !== 'font') return undefined;
  return cleanStyle({ color: parseColor(element.attrs.color), size: [0, 7.5, 10, 12, 13.5, 18, 24, 36][Number(element.attrs.size)] || undefined, font: parseFont(element.attrs.face) });
}

/** `<figure data-align="center">` (Editora's media manager), or an image centred with margins or floated. */
function imageAlign(element: HElement, css: Record<string, string>): Align | undefined {
  const named = parseAlign(element.attrs['data-align']);
  if (named) return named;
  if (css['margin-left'] === 'auto' || /^\S+ auto\b/.test(css.margin ?? '')) return css['margin-right'] && css['margin-right'] !== 'auto' ? 'right' : 'center';
  return css.float === 'right' ? 'right' : undefined;
}

function readImage(element: HElement, link?: Link): ImageNode {
  const css = declarations(element.attrs.style);
  const align = imageAlign(element, css);
  return {
    type: 'image',
    src: element.attrs.src,
    ...(element.attrs.alt ? { alt: element.attrs.alt } : {}),
    ...(element.attrs.title ? { title: element.attrs.title } : {}),
    ...imageBox(css, element.attrs),
    ...(align ? { align } : {}),
    ...(link ? { link } : {}),
  };
}

const withAlign = <T extends object>(block: T, align?: Align): T => (align && align !== 'left' ? { ...block, align } : block);

function innerStyle(element: HElement, outer?: TextStyle): TextStyle | undefined {
  if (!element.attrs.style && element.tag !== 'font') return outer;
  return cleanStyle({ ...outer, ...fontTagStyle(element), ...textStyleOf(declarations(element.attrs.style)) });
}

/** `<span data-comment-id>`: how Editora's comments plugin marks the text a comment is about. */
function commented(element: HElement, outer?: CommentRef[]): CommentRef[] | undefined {
  const id = element.attrs['data-comment-id'];
  if (!id || outer?.some((one) => one.id === id)) return outer;
  return [...(outer ?? []), { id, ...(element.attrs.id ? { anchor: element.attrs.id } : {}) }];
}

/** Says what of a skipped element is missed. */
function dropped(element: HElement, report: Report): void {
  if (['iframe', 'video', 'audio', 'embed', 'object'].includes(element.tag)) report.warn(`Embedded <${element.tag}> was dropped`);
}


/** The arrow after a footnote that leads back to the text: of use on a screen only. */
const isBackLink = (element: HElement) => element.attrs.role === 'doc-backlink' || element.attrs['data-footnote-backref'] !== undefined || hasClass(element, 'rte-footnote-backref');

/** Inline content of `nodes`; whitespace collapses as a browser would show it. */
export function readInlines(nodes: HNode[], report: Report, marks: Mark[] = [], link?: Link, pre = false, style?: TextStyle, comments?: CommentRef[]): Inline[] {
  const out: Inline[] = [];
  for (const node of nodes) {
    if (!isElement(node)) {
      const value = pre ? node : node.replace(/[\t\n\r ]+/g, ' ');
      if (value) out.push({ type: 'text', text: value, ...(marks.length ? { marks: [...marks] } : {}), ...(style ? { style } : {}), ...(link ? { link } : {}), ...(comments ? { comments } : {}) });
      continue;
    }
    const tag = node.tag;
    if (tag === 'svg') {
      const drawing = readSvg(node, link);
      if (drawing) out.push(drawing);
      continue;
    }
    if (SKIP.has(tag)) {
      dropped(node, report);
      continue;
    }
    if (isBackLink(node)) continue;
    const formula = formulaIn(node);
    if (formula) {
      const own = innerStyle(node, style);
      out.push(...readFormula(formula, report, { ...(marks.length ? { marks } : {}), ...(own ? { style: own } : {}), ...(link ? { link } : {}), ...(comments ? { comments } : {}) }));
      continue;
    }
    if (tag === 'br') out.push({ type: 'break' });
    else if (tag === 'img') {
      if (node.attrs.src) out.push(readImage(node, link));
    } else if (tag === 'a' && node.attrs.href) {
      const next: Link = { href: node.attrs.href, ...(node.attrs.title ? { title: node.attrs.title } : {}) };
      out.push(...readInlines(node.children, report, marks, next, pre, innerStyle(node, style), comments));
    } else {
      const added = [...(MARK_TAGS[tag] ? [MARK_TAGS[tag]] : []), ...styleMarks(node)];
      // Editora's footnote numbers go to their note by script; elsewhere they need a link.
      const note = hasClass(node, 'rte-footnote-ref') && node.attrs['data-footnote-id'];
      out.push(...readInlines(node.children, report, [...new Set([...marks, ...added])], note ? { href: `#${note}` } : link, pre, innerStyle(node, style), commented(node, comments)));
    }
  }
  return out;
}

function trimInlines(inlines: Inline[]): Inline[] {
  const out = normalizeInlines(inlines);
  while (out[0]?.type === 'text' && !out[0].text.trim() && out.length > 1) out.shift();
  while (out.length && out[out.length - 1].type === 'break') out.pop();
  const first = out[0];
  if (first?.type === 'text') first.text = first.text.replace(/^\s+/, '');
  const last = out[out.length - 1];
  if (last?.type === 'text') last.text = last.text.replace(/\s+$/, '');
  return out.filter((node) => node.type !== 'text' || node.text !== '');
}

function textOf(node: HNode): string {
  // Lexical and others write code lines as spans separated by <br>.
  if (isElement(node)) return node.tag === 'br' ? '\n' : node.children.map(textOf).join('');
  return node;
}

/** Block content of `nodes`: runs of inline content become paragraphs. */
export function readBlocks(nodes: HNode[], report: Report, inherited: Inherited = {}): Block[] {
  const out: Block[] = [];
  let pending: HNode[] = [];
  // Breaks that meet (one element's "after" and the next one's "before") are one break, as when printed.
  const pageBreak = () => {
    if (out[out.length - 1]?.type !== 'pageBreak') out.push({ type: 'pageBreak' });
  };
  const flush = () => {
    if (pending.length === 0) return;
    const inlines = trimInlines(readInlines(pending, report, [], undefined, false, inherited.style));
    pending = [];
    if (inlines.length === 0) return;
    // A lone image is a block image.
    if (inlines.length === 1 && inlines[0].type === 'image') out.push(withAlign(inlines[0], inlines[0].align ?? inherited.align));
    else out.push({ ...withAlign(paragraph(inlines), inherited.align), ...layoutOf(undefined, inherited) });
  };

  for (const node of nodes) {
    if (isElement(node) && !SKIP.has(node.tag) && isPageBreakMarker(node)) {
      flush();
      pageBreak();
      continue;
    }
    if (!isElement(node) || !BLOCKS.has(node.tag)) {
      if (isElement(node) && SKIP.has(node.tag) && node.tag !== 'svg') {
        dropped(node, report);
        continue;
      }
      pending.push(node);
      continue;
    }
    flush();
    const tag = node.tag;
    const style = node.attrs.style ?? '';
    const inner = inherit(node, inherited);
    const id = node.attrs.id ? { id: node.attrs.id } : {};
    if (BREAK_BEFORE.test(style)) pageBreak();
    if (tag === 'summary' && !node.children.some((child) => isElement(child) && BLOCKS.has(child.tag))) {
      const inlines = trimInlines(readInlines(node.children, report, ['bold'], undefined, false, inner.style));
      if (inlines.length) out.push(withAlign({ ...paragraph(inlines), ...id }, inner.align));
    } else if (tag === 'p' || tag === 'dt' || tag === 'dd' || tag === 'address' || tag === 'figcaption') {
      const inlines = trimInlines(readInlines(node.children, report, [], undefined, false, inner.style));
      if (inlines.length === 1 && inlines[0].type === 'image') out.push(withAlign(inlines[0], inlines[0].align ?? inner.align));
      else if (inlines.length) out.push({ ...withAlign({ ...paragraph(inlines), ...id }, inner.align), ...layoutOf(node, inner) });
    } else if (/^h[1-6]$/.test(tag)) {
      out.push({ type: 'heading', level: Number(tag[1]) as 1, children: trimInlines(readInlines(node.children, report, [], undefined, false, inner.style)), ...(inner.align && inner.align !== 'left' ? { align: inner.align } : {}), ...id, ...layoutOf(node, inner) });
    } else if (tag === 'blockquote') {
      out.push({ type: 'blockquote', children: readBlocks(node.children, report, inner) });
    } else if (tag === 'ul' || tag === 'ol') {
      const checks = node.children.filter(isElement).some((item) => item.attrs['data-checked'] !== undefined || item.children.some((child) => isElement(child) && child.tag === 'input'));
      const items = node.children.filter(isElement).filter((item) => item.tag === 'li').map((item) => {
        const box = findInput(item);
        const checked = item.attrs['data-checked'] !== undefined ? item.attrs['data-checked'] === 'true' : box ? 'checked' in box.attrs : undefined;
        const children = readBlocks(item.children.filter((child) => !(isElement(child) && child.tag === 'input')), report, { ...inherit(item, inner), role: undefined });
        // Links to the item (from a footnote number, say) go to its first paragraph.
        if (item.attrs.id && children[0]?.type === 'paragraph' && !children[0].id) children[0] = { ...children[0], id: item.attrs.id };
        return { children: children.length ? children : [paragraph()], ...(checks && checked !== undefined ? { checked } : {}) };
      });
      const start = Number(node.attrs.start);
      out.push({ type: 'list', ordered: tag === 'ol', ...(tag === 'ol' && Number.isFinite(start) && start !== 1 ? { start } : {}), ...(tag === 'ol' && numberingOf(node) ? { numbering: numberingOf(node) } : {}), ...(inner.role ? { role: inner.role } : {}), items });
    } else if (tag === 'li') {
      out.push({ type: 'list', ordered: false, items: [{ children: readBlocks(node.children, report, inner) }] });
    } else if (tag === 'pre') {
      const code = node.children.find((child): child is HElement => isElement(child) && child.tag === 'code');
      const language = (code?.attrs.class ?? node.attrs.class ?? '').match(/(?:language|lang)-([\w+#-]+)/)?.[1] ?? code?.attrs['data-language'] ?? node.attrs['data-language'];
      out.push({ type: 'code', text: textOf(code ?? node).replace(/\n$/, ''), ...(language ? { language } : {}) });
    } else if (tag === 'hr') {
      out.push({ type: 'rule' });
    } else if (tag === 'table') {
      const caption = node.children.find((child): child is HElement => isElement(child) && child.tag === 'caption');
      if (caption) out.push(...readBlocks(caption.children, report, { ...inherit(caption, inherited), align: inherit(caption, {}).align ?? 'center' }));
      out.push(readTable(node, report, inherited));
    } else {
      // figure, div, section, body...: transparent.
      // Editora's media manager aligns the figure, not the image in it.
      const align = tag === 'figure' ? imageAlign(node, declarations(style)) : undefined;
      for (const block of readBlocks(node.children, report, isDisplayFormula(node) ? { ...inner, align: 'center' } : inner)) {
        if (block.type === 'pageBreak') pageBreak();
        else if (align && block.type === 'image') out.push({ ...imageInFigure(block, node), align });
        else out.push(block);
      }
    }
    if (BREAK_AFTER.test(style)) pageBreak();
  }
  flush();
  return out;
}

/** A resized figure carries the width; the image inside just fills it. */
function imageInFigure(image: ImageNode, figure: HElement): ImageNode {
  const box = imageBox(declarations(figure.attrs.style), {});
  return box.width && (!image.width || image.width === '100%') ? { ...image, ...box } : image;
}

function findInput(item: HElement): HElement | undefined {
  for (const child of item.children) {
    if (!isElement(child)) continue;
    if (child.tag === 'input' && (child.attrs.type ?? '').toLowerCase() === 'checkbox') return child;
    if (child.tag === 'label' || child.tag === 'p') {
      const nested = findInput(child);
      if (nested) return nested;
    }
  }
  return undefined;
}

function readTable(table: HElement, report: Report, outer: Inherited): Block {
  const rows: Array<{ cells: TableCellNode[] }> = [];
  const widths: number[] = [];
  const pixels = (element: HElement) => {
    const { width } = imageBox(declarations(element.attrs.style), element.attrs);
    return typeof width === 'number' ? width : 0;
  };
  const walk = (element: HElement, from: Inherited) => {
    const inherited = inherit(element, from);
    for (const child of element.children) {
      if (!isElement(child)) continue;
      if (child.tag === 'colgroup') {
        for (const col of child.children.filter(isElement)) for (let span = Math.max(1, Math.min(1000, Number(col.attrs.span) || 1)); span > 0; span -= 1) widths.push(pixels(col));
      } else if (child.tag === 'tr') {
        const row = inherit(child, inherited);
        const fill = parseColor(declarations(child.attrs.style)['background-color'] ?? child.attrs.bgcolor);
        // Column widths can also sit on the cells of the first row (resizing a column in Editora sets them there).
        if (!rows.length && !widths.some((width) => width > 0)) {
          widths.length = 0;
          for (const cell of child.children.filter(isElement)) {
            const span = Math.max(1, Math.min(1000, Number(cell.attrs.colspan) || 1));
            for (let index = 0; index < span; index += 1) widths.push(Math.round(pixels(cell) / span));
          }
        }
        rows.push({
          cells: child.children.filter(isElement).filter((cell) => cell.tag === 'td' || cell.tag === 'th').map((cell) => {
            const blocks = readBlocks(cell.children, report, inherit(cell, row));
            const node: TableCellNode = { children: blocks.length ? blocks : [paragraph()] };
            if (cell.tag === 'th') node.header = true;
            const colspan = Number(cell.attrs.colspan);
            const rowspan = Number(cell.attrs.rowspan);
            if (colspan > 1) node.colspan = colspan;
            if (rowspan > 1) node.rowspan = rowspan;
            const css = declarations(cell.attrs.style);
            const background = parseColor(css['background-color'] ?? css.background ?? cell.attrs.bgcolor) ?? fill;
            if (background) node.background = background;
            return node;
          }),
        });
      } else if (['thead', 'tbody', 'tfoot'].includes(child.tag)) walk(child, inherited);
    }
  };
  walk(table, outer);
  return { type: 'table', rows, ...(widths.some((width) => width > 0) ? { widths } : {}) };
}

export function readHtml(html: string, report: Report): Doc {
  return { type: 'doc', children: readBlocks(parseHtml(html).children, report) };
}

// ---- writing ----------------------------------------------------------------------------

const MARK_HTML: Record<Mark, string> = {
  bold: 'strong', italic: 'em', underline: 'u', strike: 's', code: 'code', subscript: 'sub', superscript: 'sup', highlight: 'mark',
};

export interface InlineHtmlOptions {
  /** Tag (and attributes) to use for each mark, e.g. Editor.js uses <b> and <i>. */
  markTags?: Partial<Record<Mark, string>>;
  /** Leave out colours, sizes and fonts, for formats that have no place for them. */
  plainText?: boolean;
}

function imageHtml(image: ImageNode, block = false): string {
  const css = [
    image.width && `width: ${typeof image.width === 'number' ? `${image.width}px` : image.width}`,
    image.width && !image.height && 'height: auto',
    image.height && `height: ${image.height}px`,
    block && image.align === 'center' && 'display: block; margin-left: auto; margin-right: auto',
    block && image.align === 'right' && 'display: block; margin-left: auto; margin-right: 0',
  ].filter(Boolean).join('; ');
  const html = `<img src="${escapeAttr(image.src)}" alt="${escapeAttr(image.alt ?? '')}"${image.title ? ` title="${escapeAttr(image.title)}"` : ''}${css ? ` style="${escapeAttr(css)}"` : ''}>`;
  return image.link ? `<a href="${escapeAttr(image.link.href)}"${image.link.title ? ` title="${escapeAttr(image.link.title)}"` : ''}>${html}</a>` : html;
}

const px = (points: number) => `${Math.round((points / 0.75) * 100) / 100}px`;

function blockAttrs(block: { align?: Align; id?: string } & BlockLayout): string {
  const css = [
    block.align && block.align !== 'left' && `text-align: ${block.align}`,
    block.indent && `padding-left: ${px(block.indent)}`,
    block.firstLine && `text-indent: ${px(block.firstLine)}`,
    block.lineHeight && `line-height: ${block.lineHeight}`,
  ].filter(Boolean).join('; ');
  return `${block.id ? ` id="${escapeAttr(block.id)}"` : ''}${css ? ` style="${css}"` : ''}`;
}

export function writeInlines(inlines: Inline[], options: InlineHtmlOptions = {}): string {
  let html = '';
  let index = 0;
  while (index < inlines.length) {
    const node = inlines[index];
    if (node.type === 'text' && node.comments?.length && !options.plainText) {
      const [comment] = node.comments;
      // One mark around everything the comment covers here, breaks and images in between included.
      const covered = (item: Inline) => item.type === 'text' && !!item.comments?.some((one) => one.id === comment.id);
      let end = index + 1;
      for (let next = end; next < inlines.length && (inlines[next].type !== 'text' || covered(inlines[next])); next += 1) if (covered(inlines[next])) end = next + 1;
      const group = inlines.slice(index, end).map((item) => (item.type === 'text' ? { ...item, comments: item.comments?.filter((one) => one.id !== comment.id) } : item));
      html += `<span id="${escapeAttr(comment.anchor ?? `${comment.id}-anchor`)}" class="rte-comment-anchor" data-comment-id="${escapeAttr(comment.id)}">${writeInlines(group, options)}</span>`;
      index = end;
      continue;
    }
    if (node.type === 'text' && node.link) {
      // Group neighbours that share the link into one <a>.
      const group: Inline[] = [];
      while (index < inlines.length) {
        const next = inlines[index];
        if (next.type !== 'text' || next.link?.href !== node.link.href || next.link?.title !== node.link.title) break;
        group.push({ ...next, link: undefined });
        index += 1;
      }
      html += `<a href="${escapeAttr(node.link.href)}"${node.link.title ? ` title="${escapeAttr(node.link.title)}"` : ''}>${writeInlines(group, options)}</a>`;
      continue;
    }
    if (node.type === 'text' && node.formula && !options.plainText) {
      const { key, mathml } = node.formula;
      while (index < inlines.length) {
        const next = inlines[index];
        if (next.type !== 'text' || next.formula?.key !== key) break;
        index += 1;
      }
      html += mathml;
      continue;
    }
    index += 1;
    if (node.type === 'break') html += '<br>';
    else if (node.type === 'image') html += imageHtml(node);
    else {
      let value = escapeText(node.text);
      // A highlight's colour goes on the <mark>; without a mark it is the span's background.
      const highlighted = node.marks?.includes('highlight') && node.style?.background && !options.markTags?.highlight;
      const css = options.plainText ? '' : cssOf(highlighted ? { ...node.style, background: undefined } : node.style);
      if (css) value = `<span style="${escapeAttr(css)}">${value}</span>`;
      for (const mark of [...(node.marks ?? [])].reverse()) {
        const tag = options.markTags?.[mark] ?? MARK_HTML[mark];
        const name = tag.split(/\s/)[0];
        const fill = mark === 'highlight' && highlighted ? ` style="background-color: ${escapeAttr(node.style!.background!)}"` : '';
        value = `<${tag}${fill}>${value}</${name}>`;
      }
      html += value;
    }
  }
  return html;
}

export function writeBlocks(blocks: Block[]): string {
  // Bare images next to each other would share a line, and read back as one paragraph.
  const image = (index: number) => blocks[index]?.type === 'image';
  return blocks.map((block, index) => (image(index) && (image(index - 1) || image(index + 1)) ? `<p>${writeBlock(block)}</p>` : writeBlock(block))).join('');
}

function writeBlock(block: Block): string {
  switch (block.type) {
    case 'paragraph':
      return `<p${blockAttrs(block)}>${writeInlines(block.children)}</p>`;
    case 'heading':
      return `<h${block.level}${blockAttrs(block)}>${writeInlines(block.children)}</h${block.level}>`;
    case 'blockquote':
      return `<blockquote>${writeBlocks(block.children)}</blockquote>`;
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul';
      const start = block.ordered && block.start && block.start !== 1 ? ` start="${block.start}"` : '';
      const items = block.items
        .map((item) => {
          const check = item.checked === undefined ? '' : ` data-checked="${item.checked}"`;
          // A single paragraph renders without <p>, as most editors do.
          const target = block.role === 'footnotes' && item.children[0]?.type === 'paragraph' ? item.children[0].id : undefined;
          if (target) return `<li id="${escapeAttr(target)}"${check}>${writeBlocks([{ ...item.children[0], id: undefined } as Block, ...item.children.slice(1)])}</li>`;
          const inner = item.children.length === 1 && item.children[0].type === 'paragraph' && !blockAttrs(item.children[0]) ? writeInlines(item.children[0].children) : writeBlocks(item.children);
          return `<li${check}>${inner}</li>`;
        })
        .join('');
      const type = block.ordered && block.numbering ? ` style="list-style-type: ${block.numbering}"` : '';
      const html = `<${tag}${start}${type}>${items}</${tag}>`;
      if (block.role === 'contents') return `<div class="rte-toc" data-type="toc">${html}</div>`;
      return block.role === 'footnotes' ? `<section class="rte-footnotes" data-type="footnotes">${html}</section>` : html;
    }
    case 'code':
      return `<pre><code${block.language ? ` class="language-${escapeAttr(block.language)}"` : ''}>${escapeText(block.text)}</code></pre>`;
    case 'rule':
      return '<hr>';
    case 'pageBreak':
      return PAGE_BREAK_HTML;
    case 'image':
      return imageHtml(block, true);
    case 'table': {
      const widths = block.widths?.some((width) => width > 0) ? block.widths : undefined;
      // Widths go on the first row's cells, as editors themselves write them; many drop <colgroup>. Merged cells there leave no other place.
      const first = block.rows[0]?.cells ?? [];
      const onCells = widths && first.length === widths.length && first.every((cell) => !cell.colspan || cell.colspan === 1);
      const rows = block.rows.map((row, rowIndex) => `<tr>${row.cells
        .map((cell, index) => {
          const tag = cell.header ? 'th' : 'td';
          const spans = `${cell.colspan ? ` colspan="${cell.colspan}"` : ''}${cell.rowspan ? ` rowspan="${cell.rowspan}"` : ''}`;
          const only = cell.children.length === 1 && cell.children[0].type === 'paragraph' && !cell.children[0].id && !Object.keys(blockLayout(cell.children[0])).length ? cell.children[0] : undefined;
          const width = onCells && rowIndex === 0 && widths[index] > 0 ? `width: ${widths[index]}px` : '';
          const css = [width, cell.background && `background-color: ${cell.background}`, only?.align && only.align !== 'left' && `text-align: ${only.align}`].filter(Boolean).join('; ');
          const inner = only ? writeInlines(only.children) : writeBlocks(cell.children);
          return `<${tag}${spans}${css ? ` style="${escapeAttr(css)}"` : ''}>${inner}</${tag}>`;
        })
        .join('')}</tr>`);
      const cols = widths && !onCells ? `<colgroup>${widths.map((width) => (width > 0 ? `<col style="width: ${width}px">` : '<col>')).join('')}</colgroup>` : '';
      return `<table>${cols}<tbody>${rows.join('')}</tbody></table>`;
    }
  }
}

export function writeHtml(doc: Doc): string {
  // A comment that runs over several paragraphs has a mark in each; only the first may have the id.
  const ids = new Set<string>();
  return writeBlocks(doc.children).replace(/<span id="([^"]*)" (?=class="rte-comment-anchor")/g, (match, id: string) => {
    if (ids.has(id)) return '<span ';
    ids.add(id);
    return match;
  });
}
