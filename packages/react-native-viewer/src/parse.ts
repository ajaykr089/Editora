import { acceptChanges } from './changes';
import { parseColor, parseStyle, toPercent, toPixels, type Declarations } from './css';
import { parseHtml, type HtmlElement, type HtmlNode } from './html';
import type { Align, Block, Change, Direction, ListItem, Marks, Picture, Run, TableBlock, TableCell, Target, TextBlock } from './model';
import { safeLink, safeSource } from './urls';

export interface ParseOptions {
  /** The address that links and pictures without a site of their own, such as "/files/cat.png", belong to. */
  baseUrl?: string;
  /**
   * Suggestions from track changes: `show` marks them as the editor does, `accept` shows the text as it is once all of
   * them are accepted. Default `show`.
   */
  changes?: 'show' | 'accept';
}

/** What a piece of text takes from the elements around it. */
interface Context {
  marks: Marks;
  target?: Target;
  /** The size of the text here, in pixels, for the sizes given in em. */
  size: number;
  dir?: Direction;
  align?: Align;
  lineHeight?: number;
  pre: boolean;
}
type TextProps = Pick<TextBlock, 'level' | 'indent' | 'change'>;

const SKIPPED = new Set(
  'script style template noscript head title meta link object embed applet param source track svg canvas select textarea button input colgroup col area map dialog'.split(' ')
);
const BLOCKS = new Set('p div section article aside header footer main nav address center h1 h2 h3 h4 h5 h6 dt dd fieldset form summary legend figcaption tr td th tbody thead tfoot caption li'.split(' '));
const HEADING_SIZES = [16, 32, 24, 18.72, 16, 13.28, 10.72];
const FONT_TAG_SIZES = [10, 13, 16, 18, 24, 32, 48];
/** Elements that say nothing about their text when they have no attributes. */
const NEUTRAL = new Set('p div span ul ol li section article table thead tbody tfoot tr td th figure figcaption caption blockquote dl dd details'.split(' '));
const PLAIN: TextProps = { level: 0 };

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]|\ud83a|\ud802|\ud803/;
const LETTER = /[\u0900-\u1fffA-Za-z\u00aa\u00b5\u00ba\u00c0-\u02b8\u0370-\u0589\u2c00-\ud7ff\uf900-\ufb12]/;
/** The direction of the first letter that has one, which is how a browser reads `dir="auto"`. */
export function textDirection(text: string): Direction | undefined {
  for (const char of text) {
    if (char < '\u0080') {
      if (/[A-Za-z]/.test(char)) return 'ltr';
      continue;
    }
    if (RTL.test(char)) return 'rtl';
    if (LETTER.test(char)) return 'ltr';
  }
  return undefined;
}

const isElement = (node: HtmlNode): node is HtmlElement => typeof node !== 'string';
const hasAny = (attrs: object) => {
  for (const _ in attrs) return true;
  return false;
};
const hasClass = (node: HtmlElement, name: string) => !!node.attrs.class && node.attrs.class.split(/\s+/).includes(name);

function find(node: HtmlElement, test: (element: HtmlElement) => boolean): HtmlElement | undefined {
  for (const child of node.children) {
    if (!isElement(child)) continue;
    const found = test(child) ? child : find(child, test);
    if (found) return found;
  }
  return undefined;
}

export function rawText(node: HtmlNode): string {
  if (!isElement(node)) return node;
  if (node.tag === 'br') return '\n';
  return SKIPPED.has(node.tag) ? '' : node.children.map(rawText).join('');
}

function changeOf(node: HtmlElement): Change | undefined {
  switch (node.attrs['data-track-change']) {
    case 'insert':
      return 'insert';
    case 'delete':
    case 'block-delete':
      return 'delete';
    case 'format':
    case 'block':
      return hasClass(node, 'rte-track-block--insert') ? 'insert' : 'change';
    default:
      return undefined;
  }
}

const runText = (runs: Run[]) => runs.map((run) => (run.type === 'text' ? run.text : run.formula)).join('');

/** The text of blocks, for a preview, a search or a screen reader. */
export function blocksToText(blocks: Block[]): string {
  const lines = (block: Block): string => {
    switch (block.type) {
      case 'text':
        return runText(block.runs);
      case 'quote':
        return blocksToText(block.blocks);
      case 'list':
        return block.items
          .map((item) => {
            const marker = item.checked === undefined ? item.marker : item.checked ? '☑' : '☐';
            return `${marker}${marker && ' '}${blocksToText(item.blocks)}`;
          })
          .join('\n');
      case 'code':
        return block.text;
      case 'formula':
        return block.formula;
      case 'image':
      case 'gallery':
      case 'media':
        return block.caption ? runText(block.caption) : '';
      case 'table': {
        const rows: string[][] = Array.from({ length: block.rows }, () => []);
        for (const cell of block.cells) rows[cell.row].push(blocksToText(cell.blocks));
        return rows.map((row) => row.join('\t')).join('\n');
      }
      default:
        return '';
    }
  };
  return blocks.map(lines).filter((text) => text.trim()).join('\n');
}

function dirOf(node: HtmlElement, style: Declarations): Direction | undefined {
  const dir = (style.direction ?? node.attrs.dir ?? '').toLowerCase();
  return dir === 'rtl' || dir === 'ltr' ? dir : undefined;
}

function alignOf(value: string | undefined, dir: Direction | undefined): Align | undefined {
  switch (value?.toLowerCase()) {
    case 'left':
    case 'center':
    case 'right':
    case 'justify':
      return value.toLowerCase() as Align;
    case '-webkit-center':
      return 'center';
    case 'end':
      return dir === 'rtl' ? 'left' : 'right';
    default:
      return undefined;
  }
}

/** The number of an ordered list's item as its type writes it. */
export function listMarker(type: string, number: number): string {
  const letters = (value: number): string => (value > 0 ? letters(Math.floor((value - 1) / 26)) + String.fromCharCode(97 + ((value - 1) % 26)) : '');
  const roman = (value: number) =>
    ([[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as Array<[number, string]>).reduce(
      (text, [amount, letter]) => {
        while (value >= amount) {
          text += letter;
          value -= amount;
        }
        return text;
      },
      ''
    );
  switch (type) {
    case 'a':
    case 'lower-alpha':
    case 'lower-latin':
      return number > 0 ? `${letters(number)}.` : `${number}.`;
    case 'A':
    case 'upper-alpha':
    case 'upper-latin':
      return number > 0 ? `${letters(number).toUpperCase()}.` : `${number}.`;
    case 'i':
    case 'lower-roman':
      return number > 0 && number < 4000 ? `${roman(number)}.` : `${number}.`;
    case 'I':
    case 'upper-roman':
      return number > 0 && number < 4000 ? `${roman(number).toUpperCase()}.` : `${number}.`;
    case 'decimal-leading-zero':
      return `${number >= 0 && number < 10 ? '0' : ''}${number}.`;
    default:
      return `${number}.`;
  }
}
// The last character asks for the plain square: an iPhone would draw an emoji.
const SQUARE = '▪\ufe0e';
const BULLETS: Record<string, string> = { disc: '•', circle: '◦', square: SQUARE, none: '' };

interface Piece {
  text?: string;
  formula?: { formula: string; format: 'latex' | 'mathml' };
  context: Context;
  verbatim: boolean;
}

/** Reads nodes into blocks. One reader per container: the document, a list item, a quote, a table cell. */
class Reader {
  readonly blocks: Block[] = [];
  /** The box ticked or not that a checklist from another editor starts its items with. */
  checkbox?: boolean;
  private pieces: Piece[] = [];
  private props: TextProps = PLAIN;
  private bulletDepth: number;

  constructor(private readonly options: ParseOptions, bulletDepth = 0) {
    this.bulletDepth = bulletDepth;
  }

  read(nodes: HtmlNode[], context: Context): this {
    this.walk(nodes, context);
    this.flush(context);
    return this;
  }

  private child(nodes: HtmlNode[], context: Context, deeper = false): Reader {
    return new Reader(this.options, this.bulletDepth + (deeper ? 1 : 0)).read(nodes, context);
  }

  /** The runs of a caption: its paragraphs, one per line. */
  private caption(node: HtmlElement | undefined, context: Context): Run[] | undefined {
    if (!node) return undefined;
    const runs: Run[] = [];
    for (const block of this.child(node.children, this.enter(node, parseStyle(node.attrs.style), context)).blocks) {
      if (block.type !== 'text' || !block.runs.length) continue;
      if (runs.length) runs.push({ type: 'text', text: '\n', marks: {} });
      runs.push(...block.runs);
    }
    return runs.length ? runs : undefined;
  }

  private walk(nodes: HtmlNode[], context: Context): void {
    for (const node of nodes) {
      if (isElement(node)) this.element(node, context);
      else if (node) this.pieces.push({ text: node, context, verbatim: context.pre });
    }
  }

  private element(node: HtmlElement, context: Context): void {
    const { tag, attrs } = node;
    if (tag === 'input' && attrs.type?.toLowerCase() === 'checkbox') {
      this.checkbox ??= 'checked' in attrs;
      return;
    }
    if (SKIPPED.has(tag) || 'hidden' in attrs || hasClass(node, 'rte-footnote-backref')) return;
    const style = parseStyle(attrs.style);
    if (style.display === 'none' || style.visibility === 'hidden') return;
    if (attrs['data-page-break'] !== undefined || attrs['data-type'] === 'page-break') return this.flush(context);

    if (attrs['data-track-change'] === 'split' || attrs['data-track-change'] === 'join') {
      if (this.options.changes === 'accept') return;
      const change: Change = attrs['data-track-change'] === 'split' ? 'insert' : 'delete';
      this.pieces.push({ text: '¶', context: { ...context, marks: { ...context.marks, change } }, verbatim: true });
      return;
    }

    const formula = attrs['data-math-formula'];
    if (formula) {
      const format = attrs['data-math-format'] === 'mathml' ? 'mathml' : 'latex';
      if (hasClass(node, 'math-block') || tag === 'div') {
        this.flush(context);
        this.blocks.push({ type: 'formula', formula, format, dir: 'ltr', change: this.shownChange(node) });
      } else {
        this.pieces.push({ formula: { formula, format }, context: this.enter(node, {}, context), verbatim: true });
      }
      return;
    }

    switch (tag) {
      case 'br':
        this.pieces.push({ text: '\n', context, verbatim: true });
        return;
      case 'wbr':
        return;
      case 'hr':
        this.flush(context);
        this.blocks.push({ type: 'rule', dir: context.dir ?? 'ltr', change: this.shownChange(node) });
        return;
      case 'img':
        if (/emoji/i.test(attrs.class ?? '') && attrs.alt) this.pieces.push({ text: attrs.alt, context, verbatim: true });
        else this.image(node, context);
        return;
      case 'video':
      case 'audio':
      case 'iframe':
        this.media(node, context);
        return;
      case 'figure':
        this.figure(node, this.enter(node, style, context), style);
        return;
      case 'pre':
        this.code(node, context);
        return;
      case 'blockquote':
        this.container(node, style, context, (inner) => {
          const { blocks } = this.child(node.children, inner);
          if (blocks.length) this.blocks.push({ type: 'quote', blocks, dir: inner.dir ?? textDirection(blocksToText(blocks)) ?? 'ltr', ...this.placed(node, style, inner) });
        });
        return;
      case 'ul':
      case 'ol':
        this.list(node, style, context);
        return;
      case 'table':
        this.table(node, style, context);
        return;
      case 'details':
      case 'dl':
        this.flush(context);
        this.walk(node.children, this.enter(node, style, context));
        this.flush(context);
        return;
    }

    const inner = this.enter(node, style, context);
    const isBlock = BLOCKS.has(tag) || style.display === 'block';
    if (!isBlock) return this.walk(node.children, inner);

    this.flush(context);
    if (hasClass(node, 'rte-footnotes') && this.blocks.length) this.blocks.push({ type: 'rule', dir: context.dir ?? 'ltr' });
    const outer = this.props;
    const level = /^h[1-6]$/.test(tag) ? (Number(tag[1]) as TextProps['level']) : outer.level;
    const placed = this.placed(node, style, inner);
    this.props = {
      level,
      indent: (outer.indent ?? 0) + (placed.indent ?? 0) + (tag === 'dd' ? 32 : 0) || undefined,
      change: placed.change ?? outer.change,
    };
    this.walk(node.children, inner);
    this.flush(inner);
    this.props = outer;
  }

  private container(node: HtmlElement, style: Declarations, context: Context, read: (inner: Context) => void): void {
    this.flush(context);
    read(this.enter(node, style, context));
  }

  private shownChange(node: HtmlElement): Change | undefined {
    return this.options.changes === 'accept' ? undefined : changeOf(node);
  }

  /** Where a block stands: its indent, and whether a suggestion made or removed it. */
  private placed(node: HtmlElement, style: Declarations, context: Context): Pick<TextBlock, 'indent' | 'change'> {
    const side = context.dir === 'rtl' ? 'right' : 'left';
    const spaces = [style[`padding-${side}`] ?? style['padding-inline-start'], style[`margin-${side}`] ?? style['margin-inline-start']];
    const indent = spaces.reduce((sum, value) => sum + Math.max(0, toPixels(value, context.size) ?? 0), 0);
    const change = this.shownChange(node);
    return { ...(indent ? { indent: Math.min(indent, 200) } : {}), ...(change ? { change } : {}) };
  }

  /** The context inside an element: what its tag, attributes and styles say about the text in it. */
  private enter(node: HtmlElement, style: Declarations, context: Context): Context {
    const { tag, attrs } = node;
    if (NEUTRAL.has(tag) && !hasAny(attrs)) return context;
    const marks: Marks = { ...context.marks };
    let { target, size, lineHeight } = context;
    const dir = dirOf(node, style) ?? (attrs.dir === 'auto' ? textDirection(rawText(node)) : undefined) ?? context.dir;
    const align = alignOf(style['text-align'] ?? attrs.align, dir) ?? (tag === 'center' ? 'center' : context.align);

    switch (tag) {
      case 'b':
      case 'strong':
      case 'dt':
      case 'summary':
        marks.bold = true;
        break;
      case 'i':
      case 'em':
      case 'cite':
      case 'dfn':
      case 'var':
        marks.italic = true;
        break;
      case 'u':
      case 'ins':
        marks.underline = true;
        break;
      case 's':
      case 'strike':
      case 'del':
        marks.strike = true;
        break;
      case 'code':
      case 'kbd':
      case 'samp':
      case 'tt':
        marks.code = true;
        break;
      case 'mark':
        marks.background = [255, 255, 0, 1];
        marks.color = [0, 0, 0, 1];
        break;
      case 'sup':
      case 'sub':
        marks.script = tag;
        break;
      case 'small':
        marks.size = size = size * 0.83;
        break;
      case 'big':
        marks.size = size = size * 1.2;
        break;
      case 'font': {
        const color = parseColor(attrs.color);
        if (color) marks.color = color;
        const step = Number(attrs.size);
        if (step >= 1 && step <= 7) marks.size = size = FONT_TAG_SIZES[Math.round(step) - 1];
        break;
      }
      case 'a': {
        const link = safeLink(attrs.href, this.options.baseUrl);
        if (link) target = { ...target, link };
        break;
      }
    }
    if (/^h[1-6]$/.test(tag)) {
      size = HEADING_SIZES[Number(tag[1])];
      delete marks.size;
    }

    const weight = style['font-weight'];
    if (weight) marks.bold = /^bold/.test(weight) || Number(weight) >= 600 || (weight !== 'normal' && weight !== 'lighter' && !Number(weight) && marks.bold);
    if (style['font-style']) marks.italic = /^(italic|oblique)/.test(style['font-style']);
    const decoration = `${style['text-decoration'] ?? ''} ${style['text-decoration-line'] ?? ''}`;
    if (decoration.includes('underline')) marks.underline = true;
    if (decoration.includes('line-through')) marks.strike = true;
    if (style['vertical-align'] === 'super') marks.script = 'sup';
    if (style['vertical-align'] === 'sub') marks.script = 'sub';

    const color = parseColor(style.color);
    if (color && color[3] > 0) marks.color = color;
    if (!BLOCKS.has(tag)) {
      const background = parseColor(style['background-color'] ?? style.background);
      if (background) {
        if (background[3] > 0) marks.background = background;
        else delete marks.background;
      }
    }
    const given = style['font-size'];
    const share = toPercent(given);
    const pixels = share !== undefined ? (size * share) / 100 : toPixels(given, size);
    if (pixels && pixels > 0) marks.size = size = Math.min(96, Math.max(8, pixels));

    const family = style['font-family']?.toLowerCase() ?? (tag === 'font' ? attrs.face?.toLowerCase() : undefined);
    if (family) {
      if (/mono|courier|consolas|menlo/.test(family)) marks.font = 'mono';
      else if (/georgia|times|garamond|palatino|cambria|(^|[\s,])serif/.test(family)) marks.font = 'serif';
      else delete marks.font;
    }

    const height = style['line-height'];
    if (height) {
      const percent = toPercent(height);
      const ratio = percent !== undefined ? percent / 100 : /[a-z]$/i.test(height) ? (toPixels(height, size) ?? 0) / size : Number(height);
      if (ratio > 0) lineHeight = Math.min(4, Math.max(1, ratio));
    }

    if (hasClass(node, 'rte-mention') || attrs['data-mention'] !== undefined) {
      const text = rawText(node).trim();
      target = { ...target, mention: { id: attrs['data-mention-id'] ?? '', text } };
    }
    if (hasClass(node, 'rte-merge-tag')) marks.tag = true;
    if (attrs['data-comment-id'] !== undefined && hasClass(node, 'rte-comment-anchor')) {
      target = { ...target, comment: { id: attrs['data-comment-id'], resolved: hasClass(node, 'rte-comment-anchor-resolved') } };
    }
    if (!BLOCKS.has(tag)) {
      const change = this.shownChange(node);
      if (change && (change !== 'change' || !marks.change)) marks.change = change;
    }
    return { marks, target, size, dir, align, lineHeight, pre: /^pre/.test(style['white-space'] ?? '') || (context.pre && !style['white-space']) };
  }

  /** Ends the paragraph being read. White space is joined as a browser joins it. */
  private flush(context: Context): void {
    const { pieces, props } = this;
    if (!pieces.length) return;
    this.pieces = [];

    const runs: Run[] = [];
    let endsInSpace = true;
    let last: Context | undefined;
    const trimEnd = () => {
      const run = runs[runs.length - 1];
      if (endsInSpace && run?.type === 'text' && run.text.endsWith(' ')) {
        run.text = run.text.slice(0, -1);
        if (!run.text) runs.pop();
      }
    };
    for (const piece of pieces) {
      const { marks, target } = piece.context;
      if (piece.formula) {
        runs.push({ type: 'formula', ...piece.formula, marks, target });
        endsInSpace = false;
        last = undefined;
        continue;
      }
      let text = piece.text!;
      if (!piece.verbatim) {
        text = text.replace(/[ \t\n\r\f]+/g, ' ');
        if (endsInSpace && text[0] === ' ') text = text.slice(1);
      } else if (text === '\n') {
        trimEnd();
      }
      if (!text) continue;
      endsInSpace = piece.verbatim ? text.endsWith('\n') : text.endsWith(' ');
      const previous = runs[runs.length - 1];
      if (previous?.type === 'text' && last === piece.context) previous.text += text;
      else runs.push({ type: 'text', text, marks, target });
      last = piece.context;
    }
    trimEnd();
    if (!runs.length) return; // Only the white space between elements.

    // The last line break of a paragraph is the one that keeps an empty line open; it adds no line of its own.
    const end = runs[runs.length - 1];
    if (end.type === 'text' && end.text.endsWith('\n')) {
      end.text = end.text.slice(0, -1);
      if (!end.text) runs.pop();
    }
    const from = pieces[0].context;
    this.blocks.push({
      type: 'text',
      ...props,
      runs,
      dir: from.dir ?? textDirection(runText(runs)) ?? 'ltr',
      align: context.align ?? from.align,
      lineHeight: context.lineHeight ?? from.lineHeight,
    });
  }

  private list(node: HtmlElement, style: Declarations, context: Context): void {
    this.flush(context);
    const inner = this.enter(node, style, context);
    const ordered = node.tag === 'ol';
    const isChecklist = node.attrs['data-type'] === 'checklist' || node.attrs['data-type'] === 'taskList';
    const type = (style['list-style-type'] ?? style['list-style'] ?? node.attrs.type ?? '').split(' ')[0];
    const items: ListItem[] = [];
    let number = parseInt(node.attrs.start ?? '1', 10);
    if (Number.isNaN(number)) number = 1;

    for (const child of node.children) {
      if (!isElement(child)) {
        if (child.trim()) items.push({ marker: '', blocks: this.child([child], inner, true).blocks });
        continue;
      }
      if (child.tag !== 'li') {
        // A list put straight into a list belongs to the item before it.
        const { blocks } = this.child([child], inner, true);
        if (!blocks.length) continue;
        if (items.length) items[items.length - 1].blocks.push(...blocks);
        else items.push({ marker: '', blocks });
        continue;
      }
      const itemStyle = parseStyle(child.attrs.style);
      const reader = this.child(child.children, this.enter(child, itemStyle, inner), true);
      const value = parseInt(child.attrs.value ?? '', 10);
      if (!Number.isNaN(value)) number = value;
      const state = child.attrs['data-checked'];
      const checked = state !== undefined ? state !== 'false' : isChecklist ? false : reader.checkbox;
      const kind = (itemStyle['list-style-type'] ?? child.attrs.type ?? type).toLowerCase() === 'none' ? 'none' : itemStyle['list-style-type'] ?? child.attrs.type ?? type;
      const marker = checked !== undefined || kind === 'none' ? '' : ordered ? listMarker(kind, number) : BULLETS[kind] ?? ['•', '◦', SQUARE][Math.min(this.bulletDepth, 2)];
      number += 1;
      const change = this.shownChange(child);
      items.push({ marker, blocks: reader.blocks, ...(checked === undefined ? {} : { checked }), ...(change ? { change } : {}) });
    }
    if (!items.length) return;
    const text = items.map((item) => blocksToText(item.blocks)).join('\n');
    this.blocks.push({ type: 'list', ordered, items, dir: inner.dir ?? textDirection(text) ?? 'ltr', change: this.shownChange(node) });
  }

  private code(node: HtmlElement, context: Context): void {
    this.flush(context);
    const inside = find(node, (element) => element.tag === 'code');
    const language = node.attrs['data-lang'] ?? /(?:^|\s)lang(?:uage)?-([\w+#-]+)/.exec(`${inside?.attrs.class ?? ''} ${node.attrs.class ?? ''}`)?.[1];
    const text = rawText(node).replace(/\r\n?/g, '\n').replace(/^\n/, '').replace(/\n$/, '');
    this.blocks.push({ type: 'code', text, language: language || undefined, dir: 'ltr', change: this.shownChange(node) });
  }

  private picture(node: HtmlElement, context: Context): Picture {
    const { attrs } = node;
    const style = parseStyle(attrs.style);
    return {
      src: safeSource(attrs.src, this.options.baseUrl),
      alt: attrs.alt?.trim() ?? '',
      width: toPixels(style.width) ?? toPixels(attrs.width),
      height: toPixels(style.height) ?? toPixels(attrs.height),
      widthPercent: toPercent(style.width) ?? toPercent(attrs.width),
      link: context.target?.link,
    };
  }

  private image(node: HtmlElement, context: Context): void {
    const picture = this.picture(node, context);
    this.flush(context);
    if (!picture.src && !picture.alt) return;
    // A tracking pixel, not a picture.
    if (picture.width !== undefined && picture.height !== undefined && picture.width <= 1 && picture.height <= 1) return;
    const align = context.align === 'center' || context.align === 'right' ? context.align : 'left';
    this.blocks.push({ type: 'image', ...picture, align, dir: context.dir ?? 'ltr', change: this.shownChange(node) ?? context.marks.change });
  }

  private media(node: HtmlElement, context: Context): void {
    this.flush(context);
    const { attrs, tag } = node;
    const source = attrs.src || find(node, (element) => element.tag === 'source')?.attrs.src;
    const src = safeSource(source, this.options.baseUrl);
    if (!src || /^data:/i.test(src)) return;
    const style = parseStyle(attrs.style);
    this.blocks.push({
      type: 'media',
      kind: tag === 'iframe' ? 'embed' : (tag as 'video' | 'audio'),
      src,
      title: (attrs.title ?? attrs['aria-label'] ?? '').trim(),
      poster: safeSource(attrs.poster, this.options.baseUrl),
      width: toPixels(style.width) ?? toPixels(attrs.width),
      height: toPixels(style.height) ?? toPixels(attrs.height),
      dir: context.dir ?? 'ltr',
      change: this.shownChange(node),
    });
  }

  private figure(node: HtmlElement, context: Context, style: Declarations): void {
    this.flush(context);
    const captionNode = find(node, (element) => element.tag === 'figcaption');
    const plain: Context = { ...context, align: undefined };
    const caption = this.caption(captionNode, plain);
    const change = this.shownChange(node);
    const rest = node.children.filter((child) => child !== captionNode);

    if (hasClass(node, 'rte-gallery')) {
      const images: Picture[] = [];
      const collect = (nodes: HtmlNode[], inner: Context) => {
        for (const child of nodes) {
          if (!isElement(child)) continue;
          if (child.tag === 'img') images.push(this.picture(child, inner));
          else if (child !== captionNode) collect(child.children, this.enter(child, parseStyle(child.attrs.style), inner));
        }
      };
      collect(rest, plain);
      const shown = images.filter((image) => image.src || image.alt);
      const columns = Math.min(5, Math.max(1, Math.round(Number(node.attrs['data-columns'])) || 3));
      if (shown.length) this.blocks.push({ type: 'gallery', columns, images: shown, caption, dir: context.dir ?? 'ltr', change });
      return;
    }

    const { blocks } = this.child(rest, plain);
    const given = node.attrs['data-align'];
    const margins = (style.margin ?? '').split(/\s+/);
    const isRight = margins.length === 4 && margins[3] === 'auto' && margins[1] !== 'auto';
    const align = given === 'left' || given === 'right' || given === 'center' ? given : isRight ? 'right' : context.align === 'right' ? 'right' : context.align === 'center' ? 'center' : 'left';
    const shown = blocks[blocks.length - 1];
    for (const block of blocks) {
      if (block.type === 'image') block.align = align;
      if (change) block.change = change;
      this.blocks.push(block);
    }
    if (!caption) return;
    if (shown && (shown.type === 'image' || shown.type === 'media' || shown.type === 'table')) shown.caption ??= caption;
    else this.blocks.push({ type: 'text', level: 0, runs: caption, dir: context.dir ?? textDirection(runText(caption)) ?? 'ltr' });
  }

  private table(node: HtmlElement, style: Declarations, context: Context): void {
    this.flush(context);
    const inner: Context = { ...this.enter(node, style, context), align: undefined };
    const rows: HtmlElement[] = [];
    const parts = { thead: [] as HtmlElement[], tbody: [] as HtmlElement[], tfoot: [] as HtmlElement[] };
    const widths: Array<number | undefined> = [];
    let captionNode: HtmlElement | undefined;
    const collect = (parent: HtmlElement, into: HtmlElement[]) => {
      for (const child of parent.children) {
        if (!isElement(child)) continue;
        if (child.tag === 'tr') into.push(child);
        else if (child.tag === 'thead' || child.tag === 'tbody' || child.tag === 'tfoot') collect(child, parts[child.tag]);
        else if (child.tag === 'caption') captionNode = child;
        else if (child.tag === 'colgroup') collect(child, into);
        else if (child.tag === 'col') {
          const width = toPixels(parseStyle(child.attrs.style).width) ?? toPixels(child.attrs.width);
          for (let span = Math.min(100, Number(child.attrs.span) || 1); span > 0; span -= 1) widths.push(width);
        }
      }
    };
    collect(node, parts.tbody);
    rows.push(...parts.thead, ...parts.tbody, ...parts.tfoot);

    const cells: TableCell[] = [];
    const taken: boolean[][] = rows.map(() => []);
    let columns = 0;
    rows.forEach((row, rowIndex) => {
      const rowStyle = parseStyle(row.attrs.style);
      const rowContext = this.enter(row, rowStyle, inner);
      const rowBackground = parseColor(rowStyle['background-color'] ?? rowStyle.background);
      let column = 0;
      for (const cell of row.children) {
        if (!isElement(cell) || (cell.tag !== 'td' && cell.tag !== 'th')) continue;
        while (taken[rowIndex][column]) column += 1;
        const span = (value: string | undefined, most: number) => Math.min(most, Math.max(1, Math.round(Number(value)) || 1));
        const columnSpan = span(cell.attrs.colspan, 100);
        const rowSpan = cell.attrs.rowspan === '0' ? rows.length - rowIndex : span(cell.attrs.rowspan, rows.length - rowIndex);
        for (let r = rowIndex; r < rowIndex + rowSpan; r += 1) for (let c = column; c < column + columnSpan; c += 1) taken[r][c] = true;

        const cellStyle = parseStyle(cell.attrs.style);
        const width = toPixels(cellStyle.width) ?? toPixels(cell.attrs.width);
        if (width && columnSpan === 1) widths[column] ??= width;
        const cellContext = this.enter(cell, cellStyle, rowContext);
        const background = parseColor(cellStyle['background-color'] ?? cellStyle.background ?? cell.attrs.bgcolor) ?? rowBackground;
        cells.push({
          header: cell.tag === 'th',
          row: rowIndex,
          column,
          rowSpan,
          columnSpan,
          blocks: this.child(cell.children, cell.tag === 'th' ? { ...cellContext, marks: { ...cellContext.marks, bold: cellContext.marks.bold ?? true } } : cellContext).blocks,
          background: background && background[3] > 0 ? background : undefined,
          change: this.shownChange(cell) ?? this.shownChange(row),
        });
        column += columnSpan;
        columns = Math.max(columns, column);
      }
    });
    if (!cells.length) return;
    const table: TableBlock = {
      type: 'table',
      rows: rows.length,
      columns,
      cells,
      widths: Array.from({ length: columns }, (_, index) => widths[index]),
      caption: this.caption(captionNode, inner),
      dir: inner.dir ?? 'ltr',
      change: this.shownChange(node),
    };
    this.blocks.push(table);
  }
}

/** Reads the HTML an editor saved into blocks: plain data, with nothing in it that can run. */
export function parseContent(html: string | null | undefined, options: ParseOptions = {}): Block[] {
  if (!html) return [];
  const root = parseHtml(String(html));
  const tree = options.changes === 'accept' ? acceptChanges(root) : root;
  return new Reader(options).read(tree.children, { marks: {}, size: 16, pre: false }).blocks;
}

/** The text of a document without its formatting, for a list, a notification or a search. */
export function toPlainText(html: string | null | undefined, options: ParseOptions & { maxLength?: number } = {}): string {
  const text = blocksToText(parseContent(html, { changes: 'accept', ...options })).trim();
  const { maxLength } = options;
  if (maxLength === undefined || text.length <= maxLength) return text;
  // Not in the middle of a character made of two.
  const cut = text.slice(0, Math.max(0, maxLength - 1)).replace(/[\ud800-\udbff]$/, '').trimEnd();
  return `${cut}…`;
}
