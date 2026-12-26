import { blocksToText, parseContent, textDirection, type Align, type Block, type Direction, type ImageBlock, type ListItem, type Run, type TableCell } from '@editora/react-native-viewer/text';
import { labelKey, readInline, type Inline, type InlineOptions } from './inline';

export interface BlockContext extends InlineOptions {
  /** Adds a link definition or the text of a footnote. Undefined while the line it is on may still grow. */
  define?: { link(label: string, url: string): void; note(label: string, lines: string[]): void };
  image: (src: string) => string | undefined;
  baseUrl?: string;
}

/** A piece of the document, with the line it starts on. */
export interface Placed {
  line: number;
  blocks: Block[];
}

const MAX_DEPTH = 24;
/** The most lines a formula has. */
const MAX_FORMULA = 100;
const BULLETS = ['•', '◦', '▪\ufe0e'];
const LIST_ITEM = /^([-*+]|\d{1,9}[.)])(?=[ \t]|$)/;
const FENCE = /^(`{3,}|~{3,})\s*(.*)$/;
const HEADING = /^(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const DIVIDER = /^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const HTML = /^<\/?(?:address|article|aside|blockquote|center|details|div|dl|dd|dt|figcaption|figure|footer|form|h[1-6]|header|hr|iframe|li|main|nav|ol|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul|video|audio)(?=[\s/>]|$)/i;
const DEFINITION = /^\[([^\]^][^\]]*)\]:[ \t]*(?:<([^>]*)>|(\S+))(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/;
const NOTE = /^\[\^([^\]\s]+)\]:[ \t]*(.*)$/;

const isBlank = (line: string | undefined): boolean => line === undefined || !/\S/.test(line);

/** How far a line is moved in, in columns. */
function indentOf(line: string): number {
  let columns = 0;
  for (const char of line) {
    if (char === ' ') columns += 1;
    else if (char === '\t') columns += 4 - (columns % 4);
    else break;
  }
  return columns;
}

/** The line without that many columns of space. */
function outdent(line: string, columns: number): string {
  let passed = 0;
  let index = 0;
  while (passed < columns && (line[index] === ' ' || line[index] === '\t')) {
    passed += line[index] === ' ' ? 1 : 4 - (passed % 4);
    index += 1;
  }
  return ' '.repeat(Math.max(0, passed - columns)) + line.slice(index);
}

/** The content of a line that may start a block: moved in by less than four columns. */
const opening = (line: string): string | undefined => (indentOf(line) < 4 ? line.trimStart() : undefined);

function splitRow(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  const text = line.trim();
  for (let index = text[0] === '|' ? 1 : 0; index < text.length; index += 1) {
    if (text[index] === '\\' && text[index + 1] === '|') {
      cell += '|';
      index += 1;
    } else if (text[index] === '|') {
      cells.push(cell.trim());
      cell = '';
    } else cell += text[index];
  }
  if (cell.trim()) cells.push(cell.trim());
  return cells;
}

/** The formula between `$$` or `\[ \]` that starts on this line, or `open` when its end has not come. */
function readFormula(lines: string[], from: number): { formula: string; next: number } | 'open' | undefined {
  const text = opening(lines[from])!;
  const close = text.startsWith('$$') ? '$$' : text.startsWith('\\[') ? '\\]' : undefined;
  if (!close) return undefined;
  const body: string[] = [];
  for (let index = from; index < lines.length && index < from + MAX_FORMULA && !isBlank(lines[index]); index += 1) {
    const line = index === from ? text.slice(2) : lines[index];
    const end = line.indexOf(close);
    if (end !== -1) {
      if (!isBlank(line.slice(end + 2))) return undefined; // In a sentence.
      body.push(line.slice(0, end));
      const formula = body.join('\n').trim();
      return formula ? { formula, next: index + 1 } : undefined;
    }
    body.push(line);
  }
  return 'open';
}

export interface Known {
  texts: Map<string, Block[]>;
  items: Map<string, ListItem>;
}

export class BlockReader {
  /** How many lists the one being read is in. */
  private lists = 0;

  constructor(
    private readonly context: BlockContext,
    /** The text is still being written, so its last piece may be half of one. */
    private readonly open: boolean,
    /** Whole lines are read, with more of them to come. */
    private readonly more = false,
    /** Text read before, by its source: in a list or a table that grows, only the end is new. */
    private readonly known: Known = { texts: new Map(), items: new Map() }
  ) {}

  read(lines: string[]): Placed[] {
    return this.blocks(lines, this.open, 0);
  }

  private inline(text: string, open: boolean): Inline[] {
    return readInline(text, this.context, open);
  }

  private text(source: string, open: boolean, level: 0 | 1 | 2 | 3 | 4 | 5 | 6 = 0, align?: Align, bold = false): Block[] {
    if (open) return this.readText(source, open, level, align, bold);
    const key = `${level}${align ?? ''}${bold}|${source}`;
    let blocks = this.known.texts.get(key);
    if (!blocks) this.known.texts.set(key, (blocks = this.readText(source, open, level, align, bold)));
    return blocks;
  }

  /** Text as blocks: one, or several when there are pictures in it, which stand on their own on a phone. */
  private readText(source: string, open: boolean, level: 0 | 1 | 2 | 3 | 4 | 5 | 6, align: Align | undefined, bold: boolean): Block[] {
    const parts = this.inline(source, open);
    const words = parts.map((part) => (part.type === 'text' ? part.text : '')).join('');
    const dir: Direction = textDirection(words) ?? 'ltr';
    const out: Block[] = [];
    let runs: Run[] = [];
    const flush = () => {
      if (runs.some((run) => run.type !== 'text' || run.text.trim())) out.push({ type: 'text', level, runs: trimRuns(runs), dir, ...(align ? { align } : {}) });
      runs = [];
    };
    for (const part of parts) {
      if (part.type !== 'image') {
        runs.push(bold ? { ...part, marks: { ...part.marks, bold: true } } : part);
        continue;
      }
      const src = this.context.image(part.src);
      const link = part.link ?? this.context.link(part.src);
      if (src) {
        flush();
        out.push({ type: 'image', src, alt: part.alt, align: 'left', dir, ...(part.link ? { link: part.link } : {}) } satisfies ImageBlock);
      } else if (part.alt || link) runs.push({ type: 'text', text: part.alt || link!, marks: {}, ...(link ? { target: { link } } : {}) });
    }
    flush();
    return out;
  }

  /** Whether this line ends the paragraph before it. */
  private interrupts(lines: string[], index: number): boolean {
    const text = opening(lines[index]);
    if (text === undefined) return false;
    const item = LIST_ITEM.exec(text);
    return (
      FENCE.test(text) ||
      HEADING.test(text) ||
      text[0] === '>' ||
      RULE.test(text) ||
      HTML.test(text) ||
      (!!item && !isBlank(text.slice(item[0].length)) && (item[1].length === 1 || /^1[.)]/.test(item[1]))) ||
      (this.context.math && typeof readFormula(lines, index) === 'object') ||
      this.isTable(lines, index)
    );
  }

  private isTable(lines: string[], index: number): boolean {
    const divider = lines[index + 1];
    if (divider === undefined || !lines[index].includes('|')) return false;
    const text = opening(divider);
    return !!text && DIVIDER.test(text) && splitRow(lines[index]).length === splitRow(text).length;
  }

  private blocks(lines: string[], open: boolean, depth: number): Placed[] {
    const out: Placed[] = [];
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (isBlank(line)) {
        index += 1;
        continue;
      }
      const start = index;
      const add = (...blocks: Block[]) => out.push({ line: start, blocks });
      /** The text of this piece may still grow. */
      const growing = () => open && index >= lines.length;
      const text = opening(line);

      if (text === undefined) {
        const body: string[] = [];
        while (index < lines.length && (isBlank(lines[index]) || indentOf(lines[index]) >= 4)) body.push(outdent(lines[index++], 4));
        while (isBlank(body[body.length - 1])) body.pop();
        add({ type: 'code', text: body.join('\n'), dir: 'ltr' });
        continue;
      }

      const fence = FENCE.exec(text);
      if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) {
        const indent = indentOf(line);
        const end = new RegExp(`^ {0,3}${fence[1][0]}{${fence[1].length},}[ \\t]*$`);
        const body: string[] = [];
        index += 1;
        while (index < lines.length && !end.test(lines[index])) body.push(outdent(lines[index++], indent));
        const closed = index < lines.length;
        if (open && !closed && !body.length) {
          add(); // Its language is still being written.
          continue;
        }
        index += 1;
        // The line being written may be the first of the end, and an empty line at the end is not shown yet.
        if (open && !closed && /^\s*(?:`+|~+)?\s*$/.test(body[body.length - 1] ?? '')) body.pop();
        const language = /^\{?\.?([^\s{},:]+)/.exec(fence[2])?.[1];
        add({ type: 'code', text: body.join('\n'), dir: 'ltr', ...(language ? { language } : {}) });
        continue;
      }

      const heading = HEADING.exec(text);
      if (heading) {
        index += 1;
        add(...this.text(heading[2] ?? '', growing(), heading[1].length as 1));
        continue;
      }

      if (RULE.test(text)) {
        index += 1;
        add({ type: 'rule', dir: 'ltr' });
        continue;
      }

      if (text[0] === '>') {
        const body: string[] = [];
        while (index < lines.length) {
          const next = opening(lines[index]);
          if (next?.[0] === '>') body.push(outdent(next.slice(1), next[1] === ' ' || next[1] === '\t' ? 1 : 0));
          // A line without the mark goes on with the paragraph before it.
          else if (!isBlank(lines[index]) && !isBlank(body[body.length - 1]) && !this.interrupts(lines, index) && !endsInCode(body)) body.push(lines[index]);
          else break;
          index += 1;
        }
        const blocks = depth < MAX_DEPTH ? flat(this.blocks(body, growing(), depth + 1)) : this.text(body.join('\n'), growing());
        if (blocks.length) add({ type: 'quote', blocks, dir: textDirection(blocksToText(blocks)) ?? 'ltr' });
        else add();
        continue;
      }

      if (LIST_ITEM.test(text)) {
        index = this.list(lines, index, open, depth, out);
        continue;
      }

      const formula = this.context.math ? readFormula(lines, index) : undefined;
      if (typeof formula === 'object') {
        index = formula.next;
        add({ type: 'formula', formula: formula.formula, format: 'latex', dir: 'ltr' });
        continue;
      }
      if (formula === 'open' && open && lines.slice(index).every((next) => !isBlank(next))) {
        index = lines.length;
        add();
        continue;
      }

      if (this.isTable(lines, index)) {
        index = this.table(lines, index, open, add);
        continue;
      }

      if (text.startsWith('<!--')) {
        const rest = lines.slice(index).join('\n');
        const end = rest.indexOf('-->');
        if (end !== -1) {
          index += rest.slice(0, end).split('\n').length;
          const after = rest.slice(end + 3).split('\n')[0];
          add(...(isBlank(after) ? [] : this.text(after, growing())));
          continue;
        }
        if (open || this.more) {
          index = lines.length;
          add();
          continue;
        }
      }

      if (HTML.test(text)) {
        const body: string[] = [];
        while (index < lines.length && !isBlank(lines[index])) body.push(lines[index++]);
        const html = growing() ? body.join('\n').replace(/<[^<>]*$/, '') : body.join('\n');
        add(...this.guard(parseContent(html, { baseUrl: this.context.baseUrl })));
        continue;
      }

      const note = NOTE.exec(text);
      if (note) {
        const body = [note[2]];
        index += 1;
        while (index < lines.length && (isBlank(lines[index]) ? indentOf(lines[index + 1] ?? '') >= 2 && !isBlank(lines[index + 1]) : indentOf(lines[index]) >= 2)) body.push(outdent(lines[index++], 4));
        this.context.define?.note(labelKey(note[1]), body);
        add();
        continue;
      }
      const definition = DEFINITION.exec(text);
      if (definition) {
        index += 1;
        this.context.define?.link(labelKey(definition[1]), definition[2] ?? definition[3]);
        add();
        continue;
      }

      this.paragraph(lines, index, open, (next, blocks) => {
        index = next;
        add(...blocks);
      });
    }
    return out;
  }

  private paragraph(lines: string[], from: number, open: boolean, done: (next: number, blocks: Block[]) => void): void {
    const body = [lines[from].trimStart()];
    let index = from + 1;
    while (index < lines.length && !isBlank(lines[index])) {
      const underline = /^ {0,3}(=+|-+)[ \t]*$/.exec(lines[index]);
      if (underline) return done(index + 1, this.text(body.join('\n'), false, underline[1][0] === '=' ? 1 : 2));
      if (this.interrupts(lines, index)) break;
      body.push(lines[index].trimStart());
      index += 1;
    }
    const growing = open && index >= lines.length;
    if (!growing) return done(index, this.text(body.join('\n'), false));

    // The first lines of a table look like text until the line under the header is complete.
    const rows = body.length - (body.length > 1 && /^\|?[ \t]*:?-[-\s|:]*$/.test(body[body.length - 1]) && body[body.length - 2].includes('|') ? 2 : body[body.length - 1][0] === '|' ? 1 : 0);
    const blocks = rows ? this.text(body.slice(0, rows).join('\n'), rows === body.length) : [];
    if (rows === body.length - 2) this.grid(splitRow(body[rows]), [], [], false, (table) => blocks.push(table));
    done(index, blocks);
  }

  private table(lines: string[], from: number, open: boolean, add: (...blocks: Block[]) => void): number {
    const header = splitRow(lines[from]);
    const aligns = splitRow(lines[from + 1]).map((cell): Align | undefined => (/^:.*:$/.test(cell) ? 'center' : cell.endsWith(':') ? 'right' : cell[0] === ':' ? 'left' : undefined));
    const rows: string[][] = [];
    let index = from + 2;
    while (index < lines.length && !isBlank(lines[index]) && !this.interrupts(lines, index)) rows.push(splitRow(lines[index++]));
    this.grid(header, aligns, rows, open && index >= lines.length, add);
    return index;
  }

  private grid(header: string[], aligns: Array<Align | undefined>, rows: string[][], open: boolean, add: (...blocks: Block[]) => void): void {
    const cells: TableCell[] = [];
    const all = [header, ...rows];
    all.forEach((row, place) => {
      header.forEach((_, column) => {
        const last = open && place === all.length - 1 && column === row.length - 1;
        cells.push({ header: place === 0, row: place, column, rowSpan: 1, columnSpan: 1, blocks: this.text(row[column] ?? '', last, 0, aligns[column], place === 0) });
      });
    });
    add({ type: 'table', rows: all.length, columns: header.length, cells, widths: header.map(() => undefined), dir: textDirection(header.join(' ')) ?? 'ltr' });
  }

  private list(lines: string[], from: number, open: boolean, depth: number, out: Placed[]): number {
    const first = LIST_ITEM.exec(opening(lines[from])!)![1];
    const kind = first.slice(-1);
    const ordered = /\d/.test(first);
    const base = indentOf(lines[from]);
    const items: ListItem[] = [];
    let number = ordered ? parseInt(first, 10) : 0;
    let index = from;

    while (index < lines.length) {
      const text = opening(lines[index]);
      const marker = text === undefined ? undefined : LIST_ITEM.exec(text)?.[1];
      if (!marker || marker.slice(-1) !== kind || RULE.test(text!)) break;
      const rest = text!.slice(marker.length);
      const gap = indentOf(rest);
      const own = indentOf(lines[index]);
      // Where the text of the item starts. Four spaces more than one are code in it.
      const inside = own + marker.length + (isBlank(rest) || gap > 4 ? 1 : gap);
      const body = [outdent(rest, inside - own - marker.length)];
      let code = fenceAfter(undefined, body[0]);
      index += 1;
      while (index < lines.length) {
        const line = lines[index];
        if (isBlank(line)) {
          let next = index + 1;
          while (next < lines.length && isBlank(lines[next])) next += 1;
          if (next >= lines.length || indentOf(lines[next]) < Math.min(inside, own + 2) || (body.length === 1 && isBlank(body[0]))) break;
          // Less than the item's text needs, as in "1. a", an empty line and "  - b": a list under the item, or text after it.
          if (indentOf(lines[next]) < inside && !LIST_ITEM.test(lines[next].trimStart())) break;
          for (; index < next; index += 1) body.push('');
          continue;
        }
        const indent = indentOf(line);
        if (indent < inside) {
          if (code) break;
          const starts = LIST_ITEM.test(line.trimStart());
          if (starts ? indent < own + 2 : this.interrupts(lines, index) || isBlank(body[body.length - 1])) break;
        }
        const own_ = outdent(line, inside);
        code = fenceAfter(code, own_);
        body.push(own_);
        index += 1;
      }
      const task = /^\[([ xX])\](?:[ \t]+|$)/.exec(body[0]);
      if (task) body[0] = body[0].slice(task[0].length);
      const growing = open && index >= lines.length;
      const place = task ? '' : ordered ? `${number}.` : BULLETS[Math.min(this.lists, 2)];
      // An item with a definition, or a comment without its end, is read each time: what it means is not all in it.
      const key = growing || body.some((line) => line.includes(']:') || line.includes('<!--')) ? '' : `${depth} ${this.lists} ${place} ${task?.[1]}|${body.join('\n')}`;
      const known = this.known.items.get(key);
      number += 1;
      if (known) items.push(known);
      else {
        this.lists += 1;
        const blocks = depth < MAX_DEPTH ? flat(this.blocks(body, growing, depth + 1)) : this.text(body.join('\n'), growing);
        this.lists -= 1;
        const item: ListItem = { marker: place, ...(task ? { checked: task[1] !== ' ' } : {}), blocks };
        if (key) this.known.items.set(key, item);
        items.push(item);
      }
      // Empty lines between two items of one list.
      let next = index;
      while (next < lines.length && isBlank(lines[next])) next += 1;
      if (next >= lines.length || indentOf(lines[next]) > own + 3 || (indentOf(lines[next]) < base && base > 3)) break;
      index = next;
    }
    out.push({ line: from, blocks: [{ type: 'list', ordered, items, dir: textDirection(items.map((item) => blocksToText(item.blocks)).join('\n')) ?? 'ltr' }] });
    return index;
  }

  /** Pictures in HTML are held to the same rule as those in Markdown. */
  private guard(blocks: Block[]): Block[] {
    const allowed = <T extends { src?: string }>(picture: T): T => ({ ...picture, src: picture.src && this.context.image(picture.src) });
    return blocks.map((block): Block => {
      switch (block.type) {
        case 'image':
          return allowed(block);
        case 'gallery':
          return { ...block, images: block.images.map(allowed) };
        case 'media':
          return { ...block, poster: block.poster && this.context.image(block.poster) };
        case 'quote':
          return { ...block, blocks: this.guard(block.blocks) };
        case 'list':
          return { ...block, items: block.items.map((item) => ({ ...item, blocks: this.guard(item.blocks) })) };
        case 'table':
          return { ...block, cells: block.cells.map((cell) => ({ ...cell, blocks: this.guard(cell.blocks) })) };
        default:
          return block;
      }
    });
  }
}

export const flat = (placed: Placed[]): Block[] => placed.flatMap((piece) => piece.blocks);

/** The fence that is open after this line. */
function fenceAfter(fence: string | undefined, line: string): string | undefined {
  const found = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!found) return fence;
  if (!fence) return found[1][0] === '`' && found[2].includes('`') ? undefined : found[1];
  return found[1][0] === fence[0] && found[1].length >= fence.length && isBlank(found[2]) ? undefined : fence;
}
const endsInCode = (lines: string[]): boolean => !!lines.reduce<string | undefined>(fenceAfter, undefined) || indentOf(lines[lines.length - 1]) >= 4;

function trimRuns(runs: Run[]): Run[] {
  const out = runs.map((run) => ({ ...run }));
  const first = out[0];
  if (first.type === 'text' && !first.marks.code) first.text = first.text.trimStart();
  const last = out[out.length - 1];
  if (last.type === 'text' && !last.marks.code) last.text = last.text.trimEnd();
  return out.filter((run) => run.type !== 'text' || run.text);
}
