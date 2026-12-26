// Reads the paragraphs of an HTML document together with the place of every character in the source. A change is then cut
// into the source itself: whatever the change does not touch stays exactly as it was. It needs no DOM and never throws.
import type { BlockKind } from './types';

interface Element {
  tag: string;
  attrs: Record<string, string>;
  parent?: Element;
  /** The opening tag, from `start` to `inner`; the content, to `innerEnd`; the closing tag, if there is one, to `end`. */
  start: number;
  inner: number;
  innerEnd: number;
  end: number;
  children: Array<Element | { from: number; to: number }>;
}

/** A stretch of text in one element. */
interface Span {
  text: string;
  /** Where it begins in the text of the paragraph. */
  at: number;
  from: number;
  to: number;
  in: Element;
  /** Part of something that is kept whole, such as a mention. */
  fixed?: Element;
  /** Every letter is one letter of the source. Otherwise all of it stands for the whole of `from` to `to`. */
  exact: boolean;
}

export const BOLD = 1;
export const ITALIC = 2;

export interface SourceParagraph {
  text: string;
  tag: string;
  rtl: boolean;
  kind: BlockKind;
  /** It can become a heading, a list item and so on, and others can go before and after it. */
  convertible: boolean;
  spans: Span[];
  container: Element;
  /** The paragraph is all there is in its element. */
  alone: boolean;
  /** Pictures and other pieces without text. */
  pieces: Element[];
}

const words = (list: string) => new Set(list.split(' '));
const VOID = words('area base br col embed hr img input link meta param source track wbr');
const RAW = words('script style textarea title noscript xmp template iframe');
const BLOCKS = words(
  'address article aside blockquote body caption center col colgroup dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hr html li main menu nav ol p pre section summary table tbody td tfoot th thead tr ul'
);
const ENDS_P = words('address article aside blockquote center details div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr main menu nav ol p pre section table ul');
/** Pieces without text a person can edit. */
const PIECES = words('img svg math video audio iframe object embed canvas input button select picture map');
const ROWS = ['tr', 'tbody', 'thead', 'tfoot'];
const CELL = ['td', 'th', 'caption', 'table'];
const MAX_DEPTH = 200;

const LATIN =
  'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml';
const ENTITIES = new Map<string, string>([
  ['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"], ['hellip', '…'], ['mdash', '—'], ['ndash', '–'],
  ['lsquo', '‘'], ['rsquo', '’'], ['sbquo', '‚'], ['ldquo', '“'], ['rdquo', '”'], ['bdquo', '„'], ['bull', '•'], ['trade', '™'],
  ['euro', '€'], ['larr', '←'], ['uarr', '↑'], ['rarr', '→'], ['darr', '↓'], ['ensp', ' '], ['emsp', ' '], ['thinsp', ' '],
  ['zwnj', '\u200c'], ['zwj', '\u200d'], ['le', '≤'], ['ge', '≥'], ['ne', '≠'], ['infin', '∞'], ['minus', '−'],
]);
LATIN.split(' ').forEach((name, index) => ENTITIES.set(name, String.fromCharCode(160 + index)));
const ENTITY = /&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z][a-z0-9]{1,8}));/iy;

/** The character an entity at `at` stands for, and where it ends. */
function readEntity(html: string, at: number): { text: string; end: number } | undefined {
  ENTITY.lastIndex = at;
  const match = ENTITY.exec(html);
  if (!match) return undefined;
  const code = match[1] ? parseInt(match[1], 16) : Number(match[2]);
  const text = match[3] ? ENTITIES.get(match[3]) : code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '\ufffd';
  return text === undefined ? undefined : { text, end: at + match[0].length };
}

// Hermes builds a pattern anew each time it comes by, and is slow at reading a string letter by letter. So patterns are
// made once, and stretches are matched in one go.
const LETTER = /\p{L}/u;
const LATIN_LETTER = /[a-z]/i;
const ONE_SPACE = /^\s$/;
const ENDS_IN_SPACE = /\s$/;
const GAP = /[\s/]*/y;
const NAME = /[^>][^\s=>/]*/y;
const EQUALS = /\s*=\s*/y;
const BARE = /[^\s>]*/y;
const TAG = /[a-z][^\s/>]*/iy;

function match(pattern: RegExp, text: string, at: number): string {
  pattern.lastIndex = at;
  return pattern.exec(text)?.[0] ?? '';
}

function readAttributes(html: string, at: number): { attrs: Record<string, string>; end: number } | undefined {
  const attrs: Record<string, string> = Object.create(null);
  if (html[at] === '>') return { attrs, end: at + 1 };
  let i = at;
  for (;;) {
    i += match(GAP, html, i).length;
    if (i >= html.length) return undefined;
    if (html[i] === '>') return { attrs, end: i + 1 };
    const name = match(NAME, html, i);
    i += name.length;
    let value = '';
    const equals = match(EQUALS, html, i);
    if (equals) {
      i += equals.length;
      const quote = html[i];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, i + 1);
        if (close === -1) return undefined;
        value = html.slice(i + 1, close);
        i = close + 1;
      } else {
        value = match(BARE, html, i);
        i += value.length;
      }
    }
    const key = name.toLowerCase();
    if (!(key in attrs)) attrs[key] = value;
  }
}

function parse(html: string): Element {
  const root: Element = { tag: '#root', attrs: {}, start: 0, inner: 0, innerEnd: html.length, end: html.length, children: [] };
  const stack = [root];
  const addText = (from: number, to: number) => {
    if (to > from) stack[stack.length - 1].children.push({ from, to });
  };
  /** Closes the nearest open `tags`, unless one of `scopes` is nearer. Elements in it end where it ends. */
  const close = (tags: string[], scopes: string[], at: number, end = at) => {
    for (let index = stack.length - 1; index > 0; index -= 1) {
      if (tags.includes(stack[index].tag)) {
        for (let open = stack.length - 1; open >= index; open -= 1) {
          stack[open].innerEnd = at;
          stack[open].end = open === index ? end : at;
        }
        stack.length = index;
        return;
      }
      if (scopes.includes(stack[index].tag)) return;
    }
  };

  let textStart = 0;
  let i = html.indexOf('<');
  while (i !== -1) {
    const next = html[i + 1];
    if (next === '!' || next === '?') {
      addText(textStart, i);
      const comment = html.startsWith('<!--', i);
      const end = comment ? html.indexOf('-->', i + 4) : html.indexOf('>', i);
      if (end === -1) return root;
      textStart = end + (comment ? 3 : 1);
      i = html.indexOf('<', textStart);
      continue;
    }
    const closing = next === '/';
    const nameStart = closing ? i + 2 : i + 1;
    const name = match(TAG, html, nameStart);
    if (!name) {
      i = html.indexOf('<', i + 1); // A bare "<" is text.
      continue;
    }
    const tag = name.toLowerCase();
    const rest = readAttributes(html, nameStart + name.length);
    addText(textStart, i);
    if (!rest) return root; // Cut off inside a tag.
    textStart = rest.end;

    if (closing) close([tag], CELL.includes(tag) || ROWS.includes(tag) ? ['table'].filter((scope) => scope !== tag) : CELL, i, rest.end);
    else {
      if (ENDS_P.has(tag)) close(['p'], CELL, i);
      if (tag === 'li') close(['li'], ['ul', 'ol', ...CELL], i);
      else if (tag === 'dt' || tag === 'dd') close(['dt', 'dd'], ['dl', ...CELL], i);
      else if (tag === 'tr') close(['tr'], ['table'], i);
      else if (tag === 'td' || tag === 'th') close(['td', 'th'], ['tr', 'table'], i);
      else if (ROWS.includes(tag)) close(['thead', 'tbody', 'tfoot'], ['table'], i);

      const parent = stack[stack.length - 1];
      const element: Element = { tag, attrs: rest.attrs, parent, start: i, inner: rest.end, innerEnd: rest.end, end: rest.end, children: [] };
      parent.children.push(element);
      if (RAW.has(tag)) {
        const end = new RegExp(`</${tag}[\\s/>]`, 'gi');
        end.lastIndex = textStart;
        const match = end.exec(html);
        const stop = match ? html.indexOf('>', match.index) : -1;
        textStart = stop === -1 ? html.length : stop + 1;
        element.innerEnd = match ? match.index : html.length;
        element.end = textStart;
      } else if (!VOID.has(tag) && stack.length < MAX_DEPTH) {
        element.innerEnd = html.length;
        element.end = html.length;
        stack.push(element);
      }
    }
    i = html.indexOf('<', textStart);
  }
  addText(textStart, html.length);
  return root;
}

const isElement = (node: Element['children'][number]): node is Element => 'tag' in node;
const FIXED_CLASS = /(^|\s)rte-(footnote-ref|mention|file)(\s|$)/;
/** Kept whole: mentions, formulas, footnote numbers and whatever else the editor does not let people type in. */
const isFixed = ({ attrs }: Element) =>
  attrs.contenteditable === 'false' || 'data-math-formula' in attrs || 'data-mention' in attrs || 'data-mention-id' in attrs || (!!attrs.class && FIXED_CLASS.test(attrs.class));
const isRemoved = ({ attrs }: Element) => attrs['data-track-change'] === 'delete' || attrs['data-track-change'] === 'block-delete';
const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u2060\ufeff]/; // eslint-disable-line no-control-regex

const KINDS: Record<string, BlockKind> = { ul: 'bullet', ol: 'number', blockquote: 'quote' };
const WRAPS = ['ul', 'ol', 'blockquote'];
const HEADING = /^h[1-6]$/;
const CAN_CHANGE = words('p h1 h2 h3 h4 h5 h6 div blockquote');
const CAN_HOLD = words('#root body div section article main td th blockquote');
function kindOf(container: Element): BlockKind {
  if (HEADING.test(container.tag)) return `heading${container.tag[1]}` as BlockKind;
  const holder = container.tag === 'blockquote' ? container : container.tag !== 'li' && container.parent?.tag === 'li' ? container.parent.parent : container.parent;
  return KINDS[holder?.tag ?? ''] ?? 'paragraph';
}
function isConvertible({ tag, attrs, parent }: Element): boolean {
  if (!parent || 'data-track-change' in attrs || 'data-type' in attrs || 'data-type' in parent.attrs) return false;
  return tag === 'li' ? parent.tag === 'ul' || parent.tag === 'ol' : CAN_CHANGE.has(tag) && CAN_HOLD.has(parent.tag);
}

/** The stretches in a part of the text. */
const spansIn = ({ spans }: SourceParagraph, start: number, end: number) => spans.filter((span) => span.at < end && span.at + span.text.length > start);
/** The one that holds a letter. */
const spanAt = ({ spans }: SourceParagraph, index: number) => (index < 0 ? undefined : spans.find((span) => span.at + span.text.length > index));
/** Where a part of a stretch is in the source. */
const sourceOf = ({ at, text, from, to, exact }: Span, start: number, end: number) => (exact ? { from: from + Math.max(0, start - at), to: from + Math.min(text.length, end - at) } : { from, to });

/** Words with single spaces between them, which is nearly everything. */
const PLAIN = /[^\s&<\u0000-\u001f\u007f\u200b\u2060\ufeff]+(?: [^\s&<\u0000-\u001f\u007f\u200b\u2060\ufeff]+)*/y; // eslint-disable-line no-control-regex

let latest: { html: string; source: SourceParagraph[] } | undefined;

/** The paragraphs that hold words. Code blocks are left out. The last document is kept: the screen and the review read the same one. */
export function readSource(html: string): SourceParagraph[] {
  if (latest?.html !== html) latest = { html, source: read(html) };
  return latest.source;
}

function read(html: string): SourceParagraph[] {
  const out: SourceParagraph[] = [];
  let run: { spans: Span[]; container: Element; pieces: Element[] } | undefined;
  const runsIn = new Map<Element, number>();
  const count = (container: Element) => runsIn.set(container, (runsIn.get(container) ?? 0) + 1);

  const flush = () => {
    const current = run;
    run = undefined;
    if (!current) return;
    const { spans, container, pieces } = current;
    // Spaces at the ends are not part of the text, and neither is the line break that keeps an empty line open.
    while (spans.length && ONE_SPACE.test(spans[spans.length - 1].text) && !spans[spans.length - 1].fixed) spans.pop();
    if (spans.length || pieces.length) count(container);
    let text = '';
    for (const span of spans) {
      span.at = text.length;
      text += span.text;
    }
    if (!LATIN_LETTER.test(text) && !LETTER.test(text)) return;
    let rtl = false;
    for (let element: Element | undefined = container; element; element = element.parent) {
      const dir = element.attrs.dir?.toLowerCase();
      if (dir !== 'rtl' && dir !== 'ltr') continue;
      rtl = dir === 'rtl';
      break;
    }
    out.push({ text, tag: container.tag === '#root' ? 'p' : container.tag, rtl, kind: kindOf(container), convertible: false, spans, container, pieces, alone: false });
  };
  const add = (text: string, from: number, to: number, element: Element, container: Element, fixed?: Element) => {
    run ??= { spans: [], container, pieces: [] };
    const last = run.spans[run.spans.length - 1];
    if (INVISIBLE.test(text) && text.length === 1) return;
    if (text !== '\n' && ONE_SPACE.test(text)) {
      // A row of spaces is one space, as on the screen. In one piece of text it is also replaced as one.
      if (!last || ENDS_IN_SPACE.test(last.text)) {
        if (last && last.to === from && last.in === element && last.text === ' ') last.to = to;
        return;
      }
      run.spans.push({ text: ' ', at: 0, from, to, in: element, fixed, exact: false });
      return;
    }
    if (text === '\n' && last?.text === ' ' && !last.fixed) run.spans.pop();
    run.spans.push({ text, at: 0, from, to, in: element, fixed, exact: false });
  };
  const readText = (from: number, to: number, element: Element, container: Element, fixed?: Element) => {
    for (let at = from; at < to; ) {
      PLAIN.lastIndex = at;
      const plain = PLAIN.exec(html)?.[0].slice(0, to - at).trimEnd();
      if (plain) {
        (run ??= { spans: [], container, pieces: [] }).spans.push({ text: plain, at: 0, from: at, to: at + plain.length, in: element, fixed, exact: true });
        at += plain.length;
        continue;
      }
      const entity = html[at] === '&' ? readEntity(html, at) : undefined;
      const end = entity ? entity.end : at + 1;
      const text = entity ? entity.text : html[at];
      add(text === '\n' ? ' ' : text, at, end, element, container, fixed);
      at = end;
    }
  };
  const walk = (element: Element, container: Element, fixed?: Element) => {
    for (const child of element.children) {
      if (!isElement(child)) readText(child.from, child.to, element, container, fixed);
      else if (child.tag === 'br') add('\n', child.start, child.end, element, container, fixed);
      else if (RAW.has(child.tag) && child.tag !== 'iframe') continue;
      else if (BLOCKS.has(child.tag) && !fixed) {
        flush();
        count(container);
        if (child.tag === 'pre' || child.tag === 'head' || isRemoved(child) || isFixed(child)) continue;
        walk(child, child);
        flush();
      } else if (PIECES.has(child.tag) || isRemoved(child)) {
        run ??= { spans: [], container, pieces: [] };
        run.pieces.push(child);
      } else walk(child, container, fixed ?? (isFixed(child) ? child : undefined));
    }
  };
  const root = parse(html);
  walk(root, root);
  flush();
  for (const paragraph of out) {
    paragraph.alone = runsIn.get(paragraph.container) === 1;
    paragraph.convertible = paragraph.alone && isConvertible(paragraph.container);
  }
  return out;
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
const holds = (element: Element, node: Element | undefined): boolean => {
  for (let at = node; at; at = at.parent) if (at === element) return true;
  return false;
};

/** Whether a change would cut into, or put text inside, something that is kept whole. */
export function touchesFixed(paragraph: SourceParagraph, start: number, end: number): boolean {
  if (start < end) return spansIn(paragraph, start, end).some((span) => span.fixed);
  const after = start < paragraph.text.length ? spanAt(paragraph, start)?.fixed : undefined;
  return !!after && after === spanAt(paragraph, start - 1)?.fixed;
}

/** Where the mention or other fixed piece at a letter begins in the text. */
export function fixedStart(paragraph: SourceParagraph, index: number): number {
  const fixed = spanAt(paragraph, index)?.fixed;
  return fixed ? paragraph.spans.find((span) => span.fixed === fixed)!.at : index;
}

/** What an element itself adds: bold, italic, both or neither. */
function marksOf({ tag, attrs }: Element): number {
  const style = attrs.style ?? '';
  return (
    (tag === 'b' || tag === 'strong' || /font-weight\s*:\s*(bold|[6-9]00)/i.test(style) ? BOLD : 0) |
    (tag === 'i' || tag === 'em' || /font-style\s*:\s*italic/i.test(style) ? ITALIC : 0)
  );
}
const TAG_MARKS: Record<string, number> = { b: BOLD, strong: BOLD, i: ITALIC, em: ITALIC };

function marksAt(node: Element | undefined, container: Element): number {
  let marks = 0;
  for (let at = node; at && at !== container; at = at.parent) marks |= marksOf(at);
  return marks;
}

/** The formatting along a paragraph: from the end of the piece before, up to `end`. */
export function readMarks({ spans, container }: SourceParagraph): Array<{ end: number; marks: number }> {
  const out: Array<{ end: number; marks: number }> = [];
  const known = new Map<Element, number>();
  let end = 0;
  for (const span of spans) {
    end += span.text.length;
    let marks = known.get(span.in);
    if (marks === undefined) known.set(span.in, (marks = marksAt(span.in, container)));
    const last = out[out.length - 1];
    if (last?.marks === marks) last.end = end;
    else out.push({ end, marks });
  }
  return out;
}

/** Whether bold or italic can be taken off here: it can when it comes from a tag, and not when it comes from a style. */
export function canUnmark(paragraph: SourceParagraph, start: number, end: number, mark: number): boolean {
  for (const span of spansIn(paragraph, start, end)) {
    for (let at: Element | undefined = span.in; at && at !== paragraph.container; at = at.parent) if (marksOf(at) & mark && !((TAG_MARKS[at.tag] ?? 0) & mark)) return false;
  }
  return true;
}

export interface NewBlock {
  kind: BlockKind;
  text: string;
  /** The formatting of each letter. */
  marks: number[];
}

/** In inserted text: a new paragraph begins here. */
export const BREAK = '\u2029';

/** `text.slice(start, end)` of a paragraph becomes `inserted`. */
export interface Edit {
  start: number;
  end: number;
  inserted: string;
  /** The formatting of each letter of `inserted`. Without it, new text looks like the text it replaces. */
  marks?: number[];
}

/** What to do to one paragraph. */
export interface Plan {
  edits: Edit[];
  marks?: Array<{ start: number; end: number; mark: number; on: boolean }>;
  /** What it becomes. More than one when the edits have a `BREAK`. */
  kinds?: BlockKind[];
  before?: NewBlock[];
  after?: NewBlock[];
}

/** Puts new text in, or takes out what is between. */
interface Cut {
  from: number;
  to: number;
  text: string;
  /** At one place: what ends there, then what closes, then what opens. */
  rank: number;
}

const open = (marks: number) => (marks & BOLD ? '<strong>' : '') + (marks & ITALIC ? '<em>' : '');
const shut = (marks: number) => (marks & ITALIC ? '</em>' : '') + (marks & BOLD ? '</strong>' : '');
/** Headings are bold already. */
const inKind = (marks: number, kind: BlockKind) => (kind.startsWith('heading') ? marks & ~BOLD : marks);

function render({ kind, text, marks }: NewBlock): string {
  let out = '';
  for (let at = 0; at < text.length; ) {
    const own = inKind(marks[at] ?? 0, kind);
    let end = at + 1;
    while (end < text.length && inKind(marks[end] ?? 0, kind) === own) end += 1;
    out += open(own) + escape(text.slice(at, end)) + shut(own);
    at = end;
  }
  return out;
}

const tagOf = (kind: BlockKind) => (kind.startsWith('heading') ? `h${kind[7]}` : kind === 'bullet' || kind === 'number' ? 'li' : 'p');
const wrapOf = (kind: BlockKind) => (kind === 'bullet' ? 'ul' : kind === 'number' ? 'ol' : kind === 'quote' ? 'blockquote' : '');

/** A paragraph's own strings, when its element is divided. */
interface Frame {
  breaks: string[];
}

/** Lists and quotes around paragraphs that become something else, and the paragraphs that come before and after them. */
function arrange(html: string, root: Element, plans: Map<Element, { paragraph: SourceParagraph; plan: Plan; isGone: boolean }>, gone: Set<Element>, cuts: Cut[]): Map<Element, Frame> {
  const frames = new Map<Element, Frame>();
  const touched = new Set<Element>();
  for (const container of plans.keys()) for (let at = container.parent; at && !touched.has(at); at = at.parent) touched.add(at);
  /** An opening tag once more, for another element of the same sort. */
  const again = (element: Element) => html.slice(element.start, element.inner).replace(/\s(?:id|start)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  const walk = (parent: Element) => {
    const wrapper = WRAPS.includes(parent.tag) ? parent : undefined;
    // "" is the parent itself, " " outside of it, and anything else a new list or quote.
    const OUT = wrapper ? ' ' : '';
    const enter = (wrap: string) => (wrap === '' ? (wrapper ? again(wrapper) : '') : wrap === ' ' ? '' : `<${wrap}>`);
    const leave = (wrap: string) => (wrap === '' ? (wrapper ? `</${wrapper.tag}>` : '') : wrap === ' ' ? '' : `</${wrap}>`);
    const move = (from: string, to: string) => (from === to ? '' : leave(from) + enter(to));

    const children = parent.children.filter((child) => (isElement(child) ? !gone.has(child) : /\S/.test(html.slice(child.from, child.to))));
    const rows = children.map((child) => {
      const own = isElement(child) ? plans.get(child) : undefined;
      if (!own) return undefined;
      const { paragraph, plan } = own;
      const same = (kind: BlockKind) => kind === paragraph.kind;
      const wrap = (kind: BlockKind) => (same(kind) ? '' : wrapOf(kind) || OUT);
      const tag = (kind: BlockKind) => (same(kind) ? paragraph.container.tag : tagOf(kind));
      return { paragraph, plan, wrap, tag, kinds: own.isGone ? [] : plan.kinds ?? [paragraph.kind] };
    });
    const first = (index: number) => {
      const row = rows[index];
      return row ? row.wrap(row.plan.before?.[0]?.kind ?? row.kinds[0] ?? row.plan.after![0].kind) : '';
    };
    let state = children.length ? first(0) : '';
    let isOpen = state === '';
    if (wrapper && !isOpen) cuts.push({ from: wrapper.start, to: wrapper.inner, text: '', rank: 0 });

    children.forEach((child, index) => {
      const row = rows[index];
      const start = isElement(child) ? child.start : child.from;
      if (!isOpen) cuts.push({ from: start, to: start, text: enter(state), rank: 2 });
      isOpen = true;
      if (!row) {
        if (isElement(child) && touched.has(child)) walk(child);
      } else if (isElement(child)) {
        const { plan, kinds, wrap, tag, paragraph } = row;
        const { style, dir, lang } = child.attrs;
        const attrs = Object.entries({ style, dir, lang }).map(([name, value]) => (value === undefined ? '' : ` ${name}="${value.replace(/"/g, '&quot;')}"`)).join('');
        const turn = (kind: BlockKind) => {
          const text = move(state, wrap(kind));
          state = wrap(kind);
          return text;
        };
        const fresh = (block: NewBlock) => `${turn(block.kind)}<${tag(block.kind)}${dir ? ` dir="${dir}"` : ''}>${render(block)}</${tag(block.kind)}>`;
        const before = (plan.before ?? []).map(fresh).join('') + (kinds.length ? turn(kinds[0]) : '');
        if (before) cuts.push({ from: start, to: start, text: before, rank: 2 });
        if (!kinds.length) cuts.push({ from: child.start, to: child.end, text: '', rank: 0 });
        else {
          if (tag(kinds[0]) !== child.tag) cuts.push({ from: child.start + 1, to: child.start + 1 + child.tag.length, text: tag(kinds[0]), rank: 0 });
          frames.set(paragraph.container, {
            breaks: kinds.slice(1).map((kind, at) => {
              const closing = `</${tag(kinds[at])}>`;
              return closing + turn(kind) + (tag(kind) === child.tag ? again(child) : `<${tag(kind)}${attrs}>`);
            }),
          });
          const last = tag(kinds[kinds.length - 1]);
          if (child.end > child.innerEnd) {
            if (last !== child.tag) cuts.push({ from: child.innerEnd, to: child.end, text: `</${last}>`, rank: 1 });
          } else cuts.push({ from: child.end, to: child.end, text: `</${last}>`, rank: 1 });
        }
        const after = (plan.after ?? []).map(fresh).join('');
        if (after) cuts.push({ from: child.end, to: child.end, text: after, rank: 1 });
      }
      const end = isElement(child) ? child.end : child.to;
      const next = index + 1 < children.length ? first(index + 1) : wrapper ? undefined : '';
      if (next === undefined) {
        if (state !== '') cuts.push({ from: end, to: end, text: leave(state), rank: 1 }, { from: wrapper!.innerEnd, to: wrapper!.end, text: '', rank: 0 });
      } else if (next !== state) {
        cuts.push({ from: end, to: end, text: leave(state), rank: 1 });
        state = next;
        isOpen = false;
      }
    });
  };
  walk(root);
  return frames;
}

/** Text that stays or is new, in reading order. */
interface Unit {
  from: number;
  to: number;
  in: Element;
  /** New text. */
  text?: string;
  /** Formatting it lacks where it is. */
  add: number;
  /** Elements around it whose formatting it must not have. */
  off: Set<Element>;
  /** Begins a new paragraph. */
  breaks: string;
}
const NONE: Set<Element> = new Set();
const sameAs = (a: Set<Element>, b: Set<Element>) => a.size === b.size && Array.from(a).every((element) => b.has(element));

function chainOf(node: Element, container: Element): Element[] {
  const chain: Element[] = [];
  for (let at: Element | undefined = node; at && at !== container; at = at.parent) chain.unshift(at);
  return chain;
}

/** A space looks like the word before it, or like the first one. */
function aroundSpaces(text: string, marks: number[]): number[] {
  let last = marks[text.search(/\S/)] ?? 0;
  return marks.map((own, at) => (ONE_SPACE.test(text[at]) ? last : (last = own)));
}

/** The changes inside one paragraph. Returns the places where text was added. */
function edit(html: string, paragraph: SourceParagraph, plan: Plan, breaks: string[], cuts: Cut[]): number[] {
  const { text, spans, container } = paragraph;
  const added: number[] = [];
  // At the very start, what the paragraph before leaves behind comes first.
  const start = spans[0].fixed?.start ?? spans[0].from;
  const rankAt = (place: number) => (place <= start ? 3 : 0);
  const units: Unit[] = [];
  const formats = !!plan.marks?.length || breaks.length > 0 || plan.edits.some((change) => change.marks);
  let pending = '';
  let breakAt = 0;

  const settle = (node: Element, wanted: number): Pick<Unit, 'add' | 'off'> => {
    const has = marksAt(node, container);
    const extra = has & ~wanted;
    return { add: wanted & ~has, off: extra ? new Set(chainOf(node, container).filter((element) => (TAG_MARKS[element.tag] ?? 0) & extra)) : NONE };
  };
  const push = (unit: Omit<Unit, 'breaks'>) => {
    units.push({ ...unit, breaks: pending });
    pending = '';
  };
  const keep = (start: number, end: number) => {
    if (!formats) return;
    let whole: Element | undefined;
    for (const span of spansIn(paragraph, start, end)) {
      const { fixed } = span;
      if (fixed && fixed === whole) continue;
      whole = fixed;
      const node = fixed ? fixed.parent! : span.in;
      const has = marksAt(node, container);
      const stop = Math.min(end, span.at + span.text.length);
      for (let from = Math.max(start, span.at), to = stop; from < stop; from = to, to = stop) {
        let wanted = has;
        for (const look of plan.marks ?? []) {
          if (look.start > from) to = fixed ? to : Math.min(to, look.start);
          else if (look.end > from) {
            if (!fixed) to = Math.min(to, look.end);
            wanted = look.on ? wanted | look.mark : wanted & ~look.mark;
          }
        }
        const last = units[units.length - 1];
        const place = fixed ? { from: fixed.start, to: fixed.end } : sourceOf(span, from, to);
        const own = settle(node, wanted);
        if (last && last.text === undefined && !pending && last.in === node && last.to <= place.from && last.add === own.add && sameAs(last.off, own.off)) last.to = place.to;
        else push({ ...place, in: node, ...own });
      }
    }
  };

  let at = 0;
  for (const { start, end, inserted, marks: given } of plan.edits) {
    keep(at, start);
    for (const span of spansIn(paragraph, start, end)) cuts.push({ ...sourceOf(span, start, end), text: '', rank: 0 });
    at = end;
    if (!inserted) continue;

    const marks = given && /\S/.test(inserted.split(BREAK).join('')) ? aroundSpaces(inserted, given) : undefined;

    // Where it goes: after the text before it, but not at the end of a link or of code, or of formatting it should not have.
    const before = spanAt(paragraph, end - 1);
    const after = end < text.length ? spanAt(paragraph, end) : undefined;
    let place = before ? sourceOf(before, end - 1, end).to : after ? after.from : container.inner;
    let node = before ? before.in : after ? after.in : container;
    const leaves = (element: Element) =>
      (end === start && (element === (before ?? after)?.fixed || (!!before && (element.tag === 'a' || element.tag === 'code')))) ||
      (marks !== undefined && (marksOf(element) & ~(marks[0] ?? 0)) !== 0) ||
      inserted[0] === BREAK;
    for (let element = node; element !== container; element = element.parent!) {
      if (before ? holds(element, after?.in) : false) break;
      if (!leaves(element)) continue;
      place = before ? element.end : element.start;
      node = element.parent!;
    }
    added.push(place);

    for (let from = 0; from < inserted.length; ) {
      if (inserted[from] === BREAK) {
        pending += breaks[breakAt] ?? '';
        breakAt += 1;
        from += 1;
        continue;
      }
      let to = from + 1;
      while (to < inserted.length && inserted[to] !== BREAK && marks?.[to] === marks?.[from]) to += 1;
      push({ from: place, to: place, in: node, text: escape(inserted.slice(from, to)), ...(marks ? settle(node, marks[from]) : { add: 0, off: NONE }) });
      from = to;
    }
  }
  keep(at, text.length);

  // Tags that no longer hold what they were for.
  const ends = new Map<Element, { first: Unit; last: Unit }>();
  units.forEach((unit) => {
    for (const element of chainOf(unit.in, container)) {
      const seen = ends.get(element);
      if (seen) seen.last = unit;
      else ends.set(element, { first: unit, last: unit });
    }
  });
  ends.forEach(({ first, last }, element) => {
    if (first.off.has(element)) cuts.push({ from: element.start, to: element.inner, text: '', rank: 0 });
    if (last.off.has(element)) cuts.push({ from: element.innerEnd, to: element.end, text: '', rank: 0 });
  });

  units.forEach((unit, index) => {
    const last = units[index - 1];
    if (last) {
      // Between two units: what is around both is closed and opened again as far as it differs.
      const outer = chainOf(last.in, container);
      const shared = outer.filter((element) => holds(element, unit.in));
      const left = outer[shared.length];
      let same = 0;
      if (!unit.breaks) while (same < shared.length && last.off.has(shared[same]) === unit.off.has(shared[same])) same += 1;
      const rest = shared.slice(same);
      const text =
        rest.filter((element) => !last.off.has(element)).reverse().map((element) => `</${element.tag}>`).join('') +
        unit.breaks +
        rest.filter((element) => !unit.off.has(element)).map((element) => html.slice(element.start, element.inner).replace(/\sid\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')).join('');
      const place = left ? Math.max(left.end, last.to) : last.to;
      if (text) cuts.push({ from: place, to: place, text, rank: rankAt(place) });
    }
    const joins = (other: Unit | undefined) => !!other && other.in === unit.in && other.add === unit.add && sameAs(other.off, unit.off);
    const before = joins(last) && !unit.breaks ? '' : open(unit.add);
    const next = units[index + 1];
    const after = joins(next) && !next.breaks ? '' : shut(unit.add);
    if (unit.text !== undefined) cuts.push({ from: unit.from, to: unit.from, text: before + unit.text + after, rank: rankAt(unit.from) });
    else {
      if (before) cuts.push({ from: unit.from, to: unit.from, text: before, rank: rankAt(unit.from) });
      if (after) cuts.push({ from: unit.to, to: unit.to, text: after, rank: 0 });
    }
  });
  return added;
}

/** The source with the changes made. `plans` holds one for each paragraph that changes, by its index. */
export function applyPlans(html: string, paragraphs: SourceParagraph[], plans: Map<number, Plan>): string {
  const cuts: Cut[] = [];
  const emptied = new Set<Element>();
  const structure = new Map<Element, { paragraph: SourceParagraph; plan: Plan; isGone: boolean }>();
  for (const [index, plan] of plans) {
    const paragraph = paragraphs[index];
    const { text, container, pieces } = paragraph;
    const taken = plan.edits.reduce((sum, { start, end }) => sum + end - start, 0);
    const isGone = taken === text.length && !plan.edits.some(({ inserted }) => inserted) && !pieces.length && paragraph.alone && /^(p|li|h[1-6]|dt|dd|blockquote|div)$/.test(container.tag);
    if (isGone && !plan.before?.length && !plan.after?.length) emptied.add(container);
    else if (paragraph.convertible && (plan.kinds || plan.before?.length || plan.after?.length)) structure.set(container, { paragraph, plan, isGone });
  }
  // A list or quote without anything in it goes with its last item.
  for (const element of emptied) {
    const { parent } = element;
    if (parent && /^(ul|ol|dl|blockquote|li)$/.test(parent.tag) && parent.children.every((child) => (isElement(child) ? emptied.has(child) : !html.slice(child.from, child.to).trim()))) emptied.add(parent);
  }
  for (const element of emptied) cuts.push({ from: element.start, to: element.end, text: '', rank: 0 });

  let frames = new Map<Element, Frame>();
  if (structure.size) {
    let [{ paragraph: { container: root } }] = structure.values();
    while (root.parent) root = root.parent;
    frames = arrange(html, root, structure, emptied, cuts);
  }
  for (const [index, plan] of plans) {
    const paragraph = paragraphs[index];
    const { spans, container, pieces } = paragraph;
    if (emptied.has(container) || structure.get(container)?.isGone) continue;
    const added = edit(html, paragraph, plan, frames.get(container)?.breaks ?? [], cuts);
    // Formatting with nothing left in it goes too.
    const seen = new Map<Element, boolean>();
    if (plan.edits.length) for (const span of spans) {
      const end = span.at + span.text.length;
      const taken = plan.edits.reduce((sum, edited) => sum + Math.max(0, Math.min(edited.end, end) - Math.max(edited.start, span.at)), 0);
      for (let element: Element | undefined = span.in; element && element !== container; element = element.parent) seen.set(element, (seen.get(element) ?? true) && taken === span.text.length);
    }
    for (const [element, empty] of seen) {
      if (!empty || pieces.some((piece) => holds(element, piece)) || added.some((place) => place >= element.inner && place <= element.innerEnd)) continue;
      cuts.push({ from: element.start, to: element.inner, text: '', rank: 0 }, { from: element.innerEnd, to: element.end, text: '', rank: 0 });
    }
  }

  // By place. At one place new text comes first, and then the largest cut, which swallows the smaller ones in it.
  const isNew = (cut: Cut) => Number(cut.from === cut.to);
  cuts.sort((a, b) => a.from - b.from || isNew(b) - isNew(a) || (isNew(a) ? a.rank - b.rank : b.to - a.to));
  let out = '';
  let at = 0;
  for (const cut of cuts) {
    if (cut.from < at) continue;
    out += html.slice(at, cut.from) + cut.text;
    at = cut.to;
  }
  return out + html.slice(at);
}
