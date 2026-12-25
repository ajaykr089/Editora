// A small, forgiving HTML reader for what editors save. It builds a plain tree, needs no DOM, runs no script, and
// never throws: whatever it cannot make sense of becomes text or is left out.

export interface HtmlElement {
  tag: string;
  attrs: Record<string, string>;
  children: HtmlNode[];
}
export type HtmlNode = HtmlElement | string;

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'noscript', 'xmp']);
/** Opening one of these ends an open <p>. */
const ENDS_P = new Set(
  'address article aside blockquote center details div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr main menu nav ol p pre section table ul'.split(' ')
);
const CELL = ['td', 'th', 'caption', 'table'];
/** Nested deeper than any document a person wrote. Beyond it elements are read, but not nested further. */
const MAX_DEPTH = 100;

// The characters from 160 to 255, in order, then the punctuation people type.
const LATIN =
  'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml';
const ENTITIES = new Map<string, string>([
  ['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"],
  ['hellip', '…'], ['mdash', '—'], ['ndash', '–'], ['lsquo', '‘'], ['rsquo', '’'], ['sbquo', '‚'], ['ldquo', '“'], ['rdquo', '”'],
  ['bdquo', '„'], ['bull', '•'], ['trade', '™'], ['euro', '€'], ['larr', '←'], ['uarr', '↑'], ['rarr', '→'], ['darr', '↓'],
  ['ensp', '\u2002'], ['emsp', '\u2003'], ['thinsp', '\u2009'], ['zwnj', '\u200c'], ['zwj', '\u200d'], ['lrm', '\u200e'], ['rlm', '\u200f'],
  ['le', '≤'], ['ge', '≥'], ['ne', '≠'], ['infin', '∞'], ['minus', '−'], ['check', '✓'],
]);
LATIN.split(' ').forEach((name, index) => ENTITIES.set(name, String.fromCharCode(160 + index)));

export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z][a-z0-9]{1,8}));/gi, (match, hex?: string, decimal?: string, name?: string) => {
    if (name) return ENTITIES.get(name) ?? match;
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '\ufffd';
  });
}

const isLetter = (char: string | undefined) => char !== undefined && /[a-z]/i.test(char);
const SPACE = /\s/;

/** Reads the attributes from `at` up to the end of the tag. A `>` inside quotes does not end it. */
function readAttributes(html: string, at: number): { attrs: Record<string, string>; end: number; closed: boolean } | undefined {
  const attrs: Record<string, string> = Object.create(null);
  let i = at;
  for (;;) {
    while (i < html.length && (SPACE.test(html[i]) || html[i] === '/')) i += 1;
    if (i >= html.length) return undefined;
    if (html[i] === '>') return { attrs, end: i + 1, closed: html[i - 1] === '/' };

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
    if (!(name in attrs)) attrs[name] = decodeEntities(value);
  }
}

export function parseHtml(html: string): HtmlElement {
  const root: HtmlElement = { tag: '#root', attrs: {}, children: [] };
  const stack: HtmlElement[] = [root];

  const addText = (text: string) => {
    if (text) stack[stack.length - 1].children.push(decodeEntities(text));
  };
  /** Closes the nearest open `tags`, unless one of `scopes` is nearer. */
  const close = (tags: string[], scopes: string[] = []) => {
    for (let index = stack.length - 1; index > 0; index -= 1) {
      if (tags.includes(stack[index].tag)) {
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
      addText(html.slice(textStart, i));
      const end = html.startsWith('<!--', i) ? html.indexOf('-->', i + 4) : html.indexOf('>', i);
      if (end === -1) return root;
      textStart = html[end] === '-' ? end + 3 : end + 1;
      i = html.indexOf('<', textStart);
      continue;
    }

    const closing = next === '/';
    const nameStart = closing ? i + 2 : i + 1;
    if (!isLetter(html[nameStart])) {
      i = html.indexOf('<', i + 1); // A bare "<" is text.
      continue;
    }
    let nameEnd = nameStart + 1;
    while (nameEnd < html.length && !/[\s/>]/.test(html[nameEnd])) nameEnd += 1;
    const tag = html.slice(nameStart, nameEnd).toLowerCase();

    const rest = readAttributes(html, nameEnd);
    addText(html.slice(textStart, i));
    if (!rest) return root; // Cut off inside a tag: what came before it is the document.
    textStart = rest.end;

    if (closing) {
      close([tag], CELL.includes(tag) || ['tr', 'tbody', 'thead', 'tfoot'].includes(tag) ? ['table'].filter((scope) => scope !== tag) : CELL);
    } else {
      if (ENDS_P.has(tag)) close(['p'], CELL);
      if (tag === 'li') close(['li'], ['ul', 'ol', ...CELL]);
      else if (tag === 'dt' || tag === 'dd') close(['dt', 'dd'], ['dl', ...CELL]);
      else if (tag === 'tr') close(['tr'], ['table']);
      else if (tag === 'td' || tag === 'th') close(['td', 'th'], ['tr', 'table']);
      else if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') close(['thead', 'tbody', 'tfoot'], ['table']);

      const element: HtmlElement = { tag, attrs: rest.attrs, children: [] };
      stack[stack.length - 1].children.push(element);

      if (RAW_TEXT.has(tag)) {
        const end = new RegExp(`</${tag}[\\s/>]`, 'gi');
        end.lastIndex = textStart;
        const match = end.exec(html);
        if (!match) return root;
        const stop = html.indexOf('>', match.index);
        textStart = stop === -1 ? html.length : stop + 1;
      } else if (!VOID.has(tag) && !(rest.closed && tag.includes(':')) && stack.length < MAX_DEPTH) {
        stack.push(element);
      }
    }
    i = html.indexOf('<', textStart);
  }
  addText(html.slice(textStart));
  return root;
}
