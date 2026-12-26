// The reader on its own: no React and no React Native, for a server, a background task or a test.
import { blocksToText, safeLink, safeSource, type Block } from '@editora/react-native-viewer/text';
import { BlockReader, flat, type BlockContext, type Known, type Placed } from './blocks';

export type * from '@editora/react-native-viewer/text';

export interface MarkdownOptions {
  /** Reads `$x$`, `$$x$$`, `\(x\)` and `\[x\]` as formulas. Default true. */
  math?: boolean;
  /** Every new line in the text is a new line on the screen, as in a chat. Default false: only a line that ends in two spaces. */
  breaks?: boolean;
  /** The address that links and pictures such as `/files/cat.png` belong to. Without it they are left out. */
  baseUrl?: string;
  /** Which pictures may load. One that may not is shown as a link. */
  allowImage?: (src: string) => boolean;
}

/** A line that so far is only the start of a mark: a bullet, a number, a heading, a fence, a checkbox. */
const HALF_LINE = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*(?:(?:[-*+]|\d{1,9}[.)]?)[ \t]*(?:\[[ xX]?\]?)?|#{1,6}|[-_*=]+|`{1,2}|~{1,2}|\${1,2}|\\\[?|\[\^[^\]\s]*\]?|\[[^\]]{1,99}\]:.*|\||<)?[ \t]*$/;

/**
 * Reads Markdown that grows. What was finished before is kept, as the same objects, so that only the end is read and
 * drawn again. Give it the whole text each time.
 */
export class MarkdownReader {
  private text = '';
  /** The finished pieces, and where in the text the one after them starts. */
  private done: Block[] = [];
  private start = 0;
  private complete = 0;
  private links = new Map<string, string>();
  private notes = new Map<string, string[]>();
  private noteBlocks: { key: string; blocks: Block[] } = { key: '', blocks: [] };
  private readonly known: Known = { texts: new Map(), items: new Map() };
  private readonly context: BlockContext;

  constructor(options: MarkdownOptions = {}) {
    const { math = true, breaks = false, baseUrl, allowImage } = options;
    this.context = {
      math,
      breaks,
      baseUrl,
      links: this.links,
      notes: this.notes,
      link: (url) => safeLink(url, baseUrl),
      image: (url) => {
        const src = safeSource(url, baseUrl);
        return src && (!allowImage || allowImage(src)) ? src : undefined;
      },
    };
  }

  private reset(): void {
    this.done = [];
    this.start = 0;
    this.complete = 0;
    this.forget();
  }

  private forget(): void {
    this.known.texts.clear();
    this.known.items.clear();
  }

  /** The blocks of the text so far. `streaming` says that more is coming. */
  read(input: string | null | undefined, streaming = false): Block[] {
    const text = (input ?? '').replace(/\r\n?/g, '\n').replace(/\0/g, '\ufffd');
    if (!text.startsWith(this.text)) {
      this.reset();
      this.links.clear();
      this.notes.clear();
    }
    this.text = text;

    // Whole lines first. All pieces but the last of them are finished: what comes later cannot change them.
    const complete = streaming ? text.lastIndexOf('\n') + 1 : text.length;
    if (complete > this.complete) {
      const before = this.links.size;
      const named = this.notes.size;
      this.keep(complete, streaming);
      // A definition may give a link to words far above it.
      if (this.links.size > before || this.notes.size > named) {
        this.reset();
        this.keep(complete, streaming);
      }
    }

    let tail = text.slice(this.start);
    if (streaming) {
      const line = tail.slice(tail.lastIndexOf('\n') + 1);
      if (line && line.length < 500 && HALF_LINE.test(line)) tail = tail.slice(0, tail.length - line.length);
      // The end of a line is no empty line yet.
      if (tail.endsWith('\n')) tail = tail.slice(0, -1);
    }
    const rest = flat(new BlockReader(this.context, streaming, false, this.known).read(tail.split('\n')));
    const blocks = [...this.done, ...rest];
    const notes = this.footnotes();
    return blocks.concat(blocks[blocks.length - 1]?.type === 'rule' ? notes.slice(1) : notes);
  }

  private keep(complete: number, more: boolean): void {
    const lines = this.text.slice(this.start, complete).split('\n');
    const define: BlockContext['define'] = {
      link: (label, url) => {
        if (!this.links.has(label)) this.links.set(label, url);
      },
      note: (label, body) => void this.notes.set(label, body),
    };
    const pieces: Placed[] = new BlockReader({ ...this.context, define }, false, more, this.known).read(lines);
    const last = pieces.pop();
    if (last) {
      if (pieces.length) this.forget();
      this.done.push(...flat(pieces));
      for (let line = 0; line < last.line; line += 1) this.start += lines[line].length + 1;
    }
    this.complete = complete;
  }

  private footnotes(): Block[] {
    if (!this.notes.size) return [];
    const key = JSON.stringify([...this.notes, this.links.size]);
    if (key !== this.noteBlocks.key) {
      const reader = new BlockReader(this.context, false);
      const items = [...this.notes].map(([label, body]) => ({ marker: /^\d+$/.test(label) ? `${label}.` : label, blocks: flat(reader.read(body)) }));
      this.noteBlocks = { key, blocks: [{ type: 'rule', dir: 'ltr' }, { type: 'list', ordered: true, items, dir: 'ltr' }] };
    }
    return this.noteBlocks.blocks;
  }
}

/** Markdown as typed blocks. */
export function parseMarkdown(text: string | null | undefined, options?: MarkdownOptions): Block[] {
  return new MarkdownReader(options).read(text);
}

/** The words without the marks, for a preview, a notification or a search. */
export function markdownToText(text: string | null | undefined, options: MarkdownOptions & { maxLength?: number } = {}): string {
  const words = blocksToText(parseMarkdown(text, options)).trim();
  const { maxLength } = options;
  if (!maxLength || words.length <= maxLength) return words;
  const cut = words.slice(0, maxLength - 1).replace(/[\ud800-\udbff]$/, '');
  return `${cut.replace(/\s+\S*$/, '') || cut}…`;
}
