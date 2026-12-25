// Reads the paragraphs of an HTML document together with the place of every character in the source. A change is then cut
// into the source itself: whatever the change does not touch stays exactly as it was. It needs no DOM and never throws.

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

/** One character of a paragraph's text. */
interface Char {
  text: string;
  from: number;
  to: number;
  in: Element;
  /** Part of something that is kept whole, such as a mention. */
  fixed?: Element;
}

export interface SourceParagraph {
  text: string;
  tag: string;
  rtl: boolean;
  chars: Char[];
  container: Element;
  /** The paragraph is all there is in its element. */
  alone: boolean;
  /** Pictures and other pieces without text. */
  pieces: Element[];
}

/** `text.slice(start, end)` of a paragraph becomes `inserted`. */
export interface Edit {
  paragraph: number;
  start: number;
  end: number;
  inserted: string;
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

const SPACE = /\s/;

function readAttributes(html: string, at: number): { attrs: Record<string, string>; end: number } | undefined {
  const attrs: Record<string, string> = Object.create(null);
  let i = at;
  for (;;) {
    while (i < html.length && (SPACE.test(html[i]) || html[i] === '/')) i += 1;
    if (i >= html.length) return undefined;
    if (html[i] === '>') return { attrs, end: i + 1 };
    const nameStart = i;
    i += 1;
    while (i < html.length && !/[\s=>/]/.test(html[i])) i += 1;
    const name = html.slice(nameStart, i).toLowerCase();
    while (i < html.length && SPACE.test(html[i])) i += 1;
    let value = '';
    if (html[i] === '=') {
      i += 1;
      while (i < html.length && SPACE.test(html[i])) i += 1;
      const quote = html[i];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, i + 1);
        if (close === -1) return undefined;
        value = html.slice(i + 1, close);
        i = close + 1;
      } else {
        const start = i;
        while (i < html.length && !/[\s>]/.test(html[i])) i += 1;
        value = html.slice(start, i);
      }
    }
    if (!(name in attrs)) attrs[name] = value;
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
    if (!/[a-z]/i.test(html[nameStart] ?? '')) {
      i = html.indexOf('<', i + 1); // A bare "<" is text.
      continue;
    }
    let nameEnd = nameStart + 1;
    while (nameEnd < html.length && !/[\s/>]/.test(html[nameEnd])) nameEnd += 1;
    const tag = html.slice(nameStart, nameEnd).toLowerCase();
    const rest = readAttributes(html, nameEnd);
    addText(textStart, i);
    if (!rest) return root; // Cut off inside a tag.
    textStart = rest.end;

    if (closing) close([tag], CELL.includes(tag) || /^(tr|tbody|thead|tfoot)$/.test(tag) ? ['table'].filter((scope) => scope !== tag) : CELL, i, rest.end);
    else {
      if (ENDS_P.has(tag)) close(['p'], CELL, i);
      if (tag === 'li') close(['li'], ['ul', 'ol', ...CELL], i);
      else if (tag === 'dt' || tag === 'dd') close(['dt', 'dd'], ['dl', ...CELL], i);
      else if (tag === 'tr') close(['tr'], ['table'], i);
      else if (tag === 'td' || tag === 'th') close(['td', 'th'], ['tr', 'table'], i);
      else if (/^t(head|body|foot)$/.test(tag)) close(['thead', 'tbody', 'tfoot'], ['table'], i);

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
/** Kept whole: mentions, formulas, footnote numbers and whatever else the editor does not let people type in. */
const isFixed = ({ attrs }: Element) =>
  attrs.contenteditable === 'false' || 'data-math-formula' in attrs || 'data-mention' in attrs || 'data-mention-id' in attrs || /(^|\s)rte-(footnote-ref|mention|file)(\s|$)/.test(attrs.class ?? '');
const isRemoved = ({ attrs }: Element) => attrs['data-track-change'] === 'delete' || attrs['data-track-change'] === 'block-delete';
const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u2060\ufeff]/; // eslint-disable-line no-control-regex

/** The paragraphs that hold words. Code blocks are left out. */
export function readSource(html: string): SourceParagraph[] {
  const out: SourceParagraph[] = [];
  let run: Omit<SourceParagraph, 'text' | 'tag' | 'rtl' | 'alone'> | undefined;
  const runsIn = new Map<Element, number>();

  const flush = () => {
    const current = run;
    run = undefined;
    if (!current) return;
    const { chars, container, pieces } = current;
    // Spaces at the ends are not part of the text, and neither is the line break that keeps an empty line open.
    while (chars.length && /\s/.test(chars[chars.length - 1].text) && !chars[chars.length - 1].fixed) chars.pop();
    if (chars.length || pieces.length) runsIn.set(container, (runsIn.get(container) ?? 0) + 1);
    const text = chars.map((char) => char.text).join('');
    if (!/\p{L}/u.test(text)) return;
    let rtl = false;
    for (let element: Element | undefined = container; element; element = element.parent) {
      const dir = element.attrs.dir?.toLowerCase();
      if (dir !== 'rtl' && dir !== 'ltr') continue;
      rtl = dir === 'rtl';
      break;
    }
    out.push({ text, tag: container.tag === '#root' ? 'p' : container.tag, rtl, chars, container, pieces, alone: false });
  };
  const add = (text: string, from: number, to: number, element: Element, container: Element, fixed?: Element) => {
    run ??= { chars: [], container, pieces: [] };
    const last = run.chars[run.chars.length - 1];
    if (INVISIBLE.test(text) && text.length === 1) return;
    if (/\s/.test(text) && text !== '\n') {
      // A row of spaces is one space, as on the screen. In one piece of text it is also replaced as one.
      if (!last || /\s/.test(last.text)) {
        if (last && last.to === from && last.in === element && last.text === ' ') last.to = to;
        return;
      }
      run.chars.push({ text: ' ', from, to, in: element, fixed });
      return;
    }
    if (text === '\n' && last?.text === ' ' && !last.fixed) run.chars.pop();
    for (let unit = 0; unit < text.length; unit += 1) run.chars.push({ text: text[unit], from, to, in: element, fixed });
  };
  const readText = (from: number, to: number, element: Element, container: Element, fixed?: Element) => {
    for (let at = from; at < to; ) {
      // Plain letters, which is nearly everything, without looking further.
      const code = html.charCodeAt(at);
      if (code > 32 && code < 127 && code !== 38) {
        (run ??= { chars: [], container, pieces: [] }).chars.push({ text: html[at], from: at, to: at + 1, in: element, fixed });
        at += 1;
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
        if (child.tag === 'pre' || child.tag === 'head' || isRemoved(child) || isFixed(child)) runsIn.set(container, (runsIn.get(container) ?? 0) + 1);
        else {
          runsIn.set(container, (runsIn.get(container) ?? 0) + 1);
          walk(child, child);
          flush();
        }
      } else if (PIECES.has(child.tag) || isRemoved(child)) {
        run ??= { chars: [], container, pieces: [] };
        run.pieces.push(child);
      } else walk(child, container, fixed ?? (isFixed(child) ? child : undefined));
    }
  };
  const root = parse(html);
  walk(root, root);
  flush();
  for (const paragraph of out) paragraph.alone = runsIn.get(paragraph.container) === 1;
  return out;
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
const holds = (element: Element, node: Element | undefined): boolean => {
  for (let at = node; at; at = at.parent) if (at === element) return true;
  return false;
};

/** Whether a change would cut into, or put text inside, something that is kept whole. */
export function touchesFixed({ chars }: SourceParagraph, start: number, end: number): boolean {
  for (let at = start; at < end; at += 1) if (chars[at].fixed) return true;
  return start === end && !!chars[start]?.fixed && chars[start].fixed === chars[start - 1]?.fixed;
}

/** Where new text goes that replaces nothing: after the text before it, but not at the end of a link or of code. */
function placeFor(paragraph: SourceParagraph, at: number): number {
  const before = paragraph.chars[at - 1];
  const after = paragraph.chars[at];
  if (!before) return after ? (after.fixed ? after.fixed.start : after.from) : paragraph.container.inner;
  let place = before.to;
  for (let element: Element | undefined = before.in; element && element !== paragraph.container; element = element.parent) {
    if ((element === before.fixed || element.tag === 'a' || element.tag === 'code') && !holds(element, after?.in)) place = element.end;
  }
  return place;
}

/** The source with the edits made. They may not overlap. */
export function applyEdits(html: string, paragraphs: SourceParagraph[], edits: Edit[]): string {
  const cuts: Array<{ from: number; to: number; text: string }> = [];
  const byParagraph = new Map<number, Edit[]>();
  for (const edit of edits) byParagraph.set(edit.paragraph, [...(byParagraph.get(edit.paragraph) ?? []), edit]);

  const emptied = new Set<Element>();
  for (const [index, own] of byParagraph) {
    const paragraph = paragraphs[index];
    const { chars, container, pieces } = paragraph;
    const gone = new Set<number>();
    const added: number[] = [];
    for (const { start, end, inserted } of own) {
      for (let at = start; at < end; at += 1) {
        gone.add(at);
        cuts.push({ from: chars[at].from, to: chars[at].to, text: '' });
      }
      if (inserted) {
        const place = end > start ? chars[end - 1].to : placeFor(paragraph, start);
        added.push(place);
        cuts.push({ from: place, to: place, text: escape(inserted) });
      }
    }
    if (gone.size === chars.length && !added.length && !pieces.length && paragraph.alone && /^(p|li|h[1-6]|dt|dd|blockquote|div)$/.test(container.tag)) {
      emptied.add(container);
      continue;
    }
    // Formatting with nothing left in it goes too.
    const seen = new Map<Element, boolean>();
    chars.forEach((char, at) => {
      for (let element: Element | undefined = char.in; element && element !== container; element = element.parent) seen.set(element, (seen.get(element) ?? true) && gone.has(at));
    });
    for (const [element, empty] of seen) {
      if (!empty || pieces.some((piece) => holds(element, piece)) || added.some((place) => place >= element.inner && place <= element.innerEnd)) continue;
      cuts.push({ from: element.start, to: element.inner, text: '' }, { from: element.innerEnd, to: element.end, text: '' });
    }
  }
  // A list or quote without anything in it goes with its last item.
  for (const element of emptied) {
    const { parent } = element;
    if (parent && /^(ul|ol|dl|blockquote|li)$/.test(parent.tag) && parent.children.every((child) => (isElement(child) ? emptied.has(child) : !html.slice(child.from, child.to).trim()))) emptied.add(parent);
  }
  for (const element of emptied) cuts.push({ from: element.start, to: element.end, text: '' });

  // By place. At one place new text comes first, and then the largest cut, which swallows the smaller ones in it.
  cuts.sort((a, b) => a.from - b.from || Number(!!b.text) - Number(!!a.text) || b.to - a.to);
  let out = '';
  let at = 0;
  for (const cut of cuts) {
    if (cut.from < at) continue;
    out += html.slice(at, cut.from) + cut.text;
    at = cut.to;
  }
  return out + html.slice(at);
}
