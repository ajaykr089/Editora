import { decodeEntities, type Marks, type Run, type Target } from '@editora/react-native-viewer/text';


export interface InlineOptions {
  math: boolean;
  breaks: boolean;
  /** Link definitions, `[label]: address`, by their label in lower case. */
  links: Map<string, string>;
  notes: { has(label: string): boolean };
  link: (url: string) => string | undefined;
}

export interface InlineImage {
  type: 'image';
  src: string;
  alt: string;
  link?: string;
}
export type Inline = Run | InlineImage;

type Kind = 'text' | 'delimiter' | 'bracket' | 'formula' | 'image';
interface Piece {
  kind: Kind;
  text: string;
  marks: Marks;
  target?: Target;
  src?: string;
  /** For a run of `*`, `_` or `~`: how many are left, and what they may do. */
  count: number;
  length: number;
  opens: boolean;
  closes: boolean;
  /** The character before it is a letter or a digit. */
  inWord: boolean;
  /** For `[` and `![`: false once a link holds it, as links do not go in links. */
  active: boolean;
}

const TAGS: Record<string, Marks> = {
  b: { bold: true },
  strong: { bold: true },
  i: { italic: true },
  em: { italic: true },
  u: { underline: true },
  ins: { underline: true },
  s: { strike: true },
  del: { strike: true },
  strike: { strike: true },
  sub: { script: 'sub' },
  sup: { script: 'sup' },
  code: { code: true },
  kbd: { code: true },
  samp: { code: true },
  mark: { background: [250, 204, 21, 0.45] },
};
/** Tags that add nothing here. Any other is shown as it was written: `List<String>` is more likely text than HTML. */
const IGNORED = new Set(['span', 'font', 'p', 'div', 'center', 'small', 'big', 'abbr', 'cite', 'q', 'time', 'var', 'details', 'summary', 'wbr', 'a']);

const WORD = /[^\s!-/:-@[-`{-~\u00a1-\u00bf\u2000-\u206f\u3000-\u303f\uff00-\uff0f\uff1a-\uff20]/;
const CJK = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\ud840-\ud87f]/;
/** What a bold label ends with: people and models write `**Note:**this`, where the standard sees no end of bold. */
const LABEL_END = /[.,:;!?)\]"'%\u201d\u2019\u2026]/;
const ESCAPED = /[!-/:-@[-`{-~]/;
const ADDRESS = /(?:https?:\/\/|www\.)[^\s<>`"\u3000-\u303f\uff00-\uff20]+/iy;
const MAIL = /[a-z0-9][a-z0-9._+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)+/iy;
const TAG = /<(\/?)([a-z][a-z0-9]*)((?:\s+[a-z:_][\w:.-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/iy;
const ENTITY = /&(?:#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,31});/iy;
const PLAIN = /[^\\\n`!<*_~&[\]$hHwW@]+/y;
const UNFINISHED_TAG = /<\/?[a-z][a-z0-9]*(?:\s[^<>]*)?$|<\/?$/iy;

function matchAt(pattern: RegExp, source: string, index: number): RegExpExecArray | null {
  pattern.lastIndex = index;
  return pattern.exec(source);
}

export const labelKey = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase();

/** The text without the marks at its end, which may be the first half of one. */
function withoutHalfMark(text: string): string {
  let end = text.length;
  while (end && /[\s*_~\\]/.test(text[end - 1])) end -= 1;
  if (text[end - 1] === '[') end -= 1;
  if (text[end - 1] === '!' && /^\s?$/.test(text[end - 2] ?? '')) end -= 1;
  return text.slice(0, end).replace(/\[\^\d{0,4}$/, '');
}

const withoutSpaces = (text: string): string => {
  let end = text.length;
  while (text[end - 1] === ' ') end -= 1;
  return end === text.length ? text : text.slice(0, end);
};

/** The address and what follows it, from the bracket after `](`. */
function readAddress(source: string, from: number): { url: string; end: number } | undefined {
  let index = from;
  const spaces = () => {
    while (index < source.length && /\s/.test(source[index])) index += 1;
  };
  spaces();
  let url = '';
  if (source[index] === '<') {
    const end = source.indexOf('>', index);
    if (end === -1 || source.slice(index, end).includes('\n')) return undefined;
    url = source.slice(index + 1, end);
    index = end + 1;
  } else {
    let depth = 0;
    const start = index;
    for (; index < source.length; index += 1) {
      const char = source[index];
      if (char === '\\' && ESCAPED.test(source[index + 1] ?? '')) index += 1;
      else if (char <= ' ') break;
      else if (char === '(') {
        depth += 1;
        if (depth > 32) return undefined;
      }
      else if (char === ')' && depth-- === 0) break;
    }
    url = source.slice(start, index);
  }
  const before = index;
  spaces();
  const quote = source[index];
  if (index > before && (quote === '"' || quote === "'" || quote === '(')) {
    const close = quote === '(' ? ')' : quote;
    index += 1;
    while (index < source.length && source[index] !== close) index += source[index] === '\\' ? 2 : 1;
    index += 1;
    spaces();
  }
  if (source[index] !== ')') return undefined;
  return { url: decodeEntities(url.replace(/\\([!-/:-@[-`{-~])/g, '$1')), end: index + 1 };
}

/** An address in plain text ends before the punctuation of its sentence. */
function trimAddress(url: string): string {
  let end = url.length;
  let extra = url.split(')').length - url.split('(').length;
  for (;;) {
    const char = url[end - 1];
    if (char === ')') {
      if (extra <= 0) break;
      extra -= 1;
      end -= 1;
    } else if (/[?!.,:;*_~'"\]|]/.test(char)) end -= 1;
    else break;
  }
  return url.slice(0, end);
}

/**
 * The text of one paragraph, heading or cell as runs. With `open` the text is still being written: marks without an
 * end reach to where the text ends now, and what cannot be shown yet, such as half an address, is left out.
 */
export function readInline(input: string, options: InlineOptions, open = false): Inline[] {
  const source = open ? withoutHalfMark(input) : input.trim();
  const pieces: Piece[] = [];
  const brackets: number[] = [];
  const tags: Array<{ name: string; at: number; link?: string }> = [];
  let buffer = '';

  const add = (kind: Kind, text: string, more: Partial<Piece> = {}) => {
    pieces.push({ kind, text, marks: {}, count: 0, length: 0, opens: false, closes: false, inWord: false, active: true, ...more });
  };
  const flush = () => {
    if (buffer) add('text', buffer);
    buffer = '';
  };
  const mark = (from: number, to: number, marks: Marks) => {
    for (let index = from; index < to; index += 1) Object.assign(pieces[index].marks, marks);
  };
  const aim = (from: number, to: number, link: string | undefined) => {
    if (link) for (let index = from; index < to; index += 1) pieces[index].target = { link };
  };
  const closeTag = (place: number) => {
    const [tag] = tags.splice(place, 1);
    if (tag.link !== undefined) aim(tag.at, pieces.length, options.link(tag.link));
    else mark(tag.at, pieces.length, TAGS[tag.name] ?? {});
  };

  // The last run of backticks of each length: behind it a code span of that length cannot end.
  const lastTicks = new Map<number, number>();
  for (const run of source.matchAll(/`+/g)) lastTicks.set(run[0].length, run.index!);
  const lastOf = new Map<string, number>();
  const canClose = (text: string, from: number) => {
    if (!lastOf.has(text)) lastOf.set(text, source.lastIndexOf(text));
    return lastOf.get(text)! >= from;
  };

  let index = 0;
  while (index < source.length) {
    const char = source[index];
    const plain = matchAt(PLAIN, source, index);
    if (plain) {
      buffer += plain[0];
      index += plain[0].length;
      continue;
    }

    if (char === '\\') {
      const next = source[index + 1];
      if (options.math && (next === '(' || next === '[')) {
        const close = next === '(' ? '\\)' : '\\]';
        const end = canClose(close, index + 2) ? source.indexOf(close, index + 2) : -1;
        if (end !== -1) {
          flush();
          add('formula', source.slice(index + 2, end).trim());
          index = end + 2;
          continue;
        }
        if (open) break;
      }
      if (next === '\n') {
        buffer += '\n';
        index += 2;
      } else if (next && ESCAPED.test(next)) {
        buffer += next;
        index += 2;
      } else {
        buffer += char;
        index += 1;
      }
      continue;
    }

    if (char === '\n') {
      const hard = options.breaks || buffer.endsWith('  ');
      buffer = withoutSpaces(buffer) + (hard ? '\n' : ' ');
      index += 1;
      while (source[index] === ' ') index += 1;
      continue;
    }

    if (char === '`') {
      let length = 1;
      while (source[index + length] === '`') length += 1;
      let end = -1;
      if ((lastTicks.get(length) ?? -1) > index) {
        end = index + length;
        for (;;) {
          end = source.indexOf('`', end);
          if (end === -1) break;
          let other = 1;
          while (source[end + other] === '`') other += 1;
          if (other === length) break;
          end += other;
        }
      }
      if (end === -1 && !open) {
        buffer += source.slice(index, index + length);
        index += length;
        continue;
      }
      let code = (end === -1 ? source.slice(index + length).replace(/`+$/, '') : source.slice(index + length, end)).replace(/\n/g, ' ');
      if (/^ .*[^ ].* $/.test(code)) code = code.slice(1, -1);
      flush();
      if (code) add('text', code, { marks: { code: true } });
      index = end === -1 ? source.length : end + length;
      continue;
    }

    if (char === '$') {
      const formula = options.math ? readDollars(source, index, canClose) : undefined;
      if (formula) {
        flush();
        add('formula', formula.text);
        index = formula.end;
      } else {
        buffer += char;
        index += 1;
      }
      continue;
    }

    if (char === '*' || char === '_' || char === '~') {
      let length = 1;
      while (source[index + length] === char) length += 1;
      const before = source[index - 1] ?? ' ';
      const after = source[index + length] ?? ' ';
      const run = source.slice(index, index + length);
      index += length;
      if (char === '~' && length !== 2) {
        buffer += run;
        continue;
      }
      const spaceBefore = /\s/.test(before);
      const spaceAfter = /\s/.test(after);
      const wordBefore = !spaceBefore && WORD.test(before);
      const wordAfter = !spaceAfter && WORD.test(after);
      // Chinese, Japanese and Korean have no spaces between words, which the rule for punctuation counts on.
      const dense = CJK.test(before) || CJK.test(after);
      const left = !spaceAfter && (wordAfter || spaceBefore || !wordBefore || dense);
      const right = !spaceBefore && (wordBefore || spaceAfter || !wordAfter || dense || (char === '*' && length > 1 && LABEL_END.test(before)));
      flush();
      add('delimiter', char, {
        count: length,
        length,
        inWord: wordBefore,
        opens: left && (char !== '_' || !right || !wordBefore),
        closes: right && (char !== '_' || !left || !wordAfter),
      });
      continue;
    }

    if (char === '[' || (char === '!' && source[index + 1] === '[')) {
      const note = char === '[' && /^\[\^([^\]\s]{1,60})\]/.exec(source.slice(index, index + 64));
      if (note && (/^\d+$/.test(note[1]) || options.notes.has(labelKey(note[1])))) {
        flush();
        add('text', note[1], { marks: { script: 'sup' } });
        index += note[0].length;
        continue;
      }
      flush();
      brackets.push(pieces.length);
      add('bracket', char === '!' ? '![' : '[', { inWord: WORD.test(source[index - 1] ?? ' ') });
      index += char === '!' ? 2 : 1;
      continue;
    }

    if (char === ']') {
      const at = brackets.pop();
      const opener = at === undefined ? undefined : pieces[at];
      if (at === undefined || !opener!.active) {
        buffer += char;
        index += 1;
        continue;
      }
      flush();
      const picture = opener!.text === '![';
      const inside = pieces.slice(at + 1).map((piece) => piece.text).join('');
      let url: string | undefined;
      let end = index + 1;
      if (source[end] === '(') {
        const address = readAddress(source, end + 1);
        if (address) ({ url, end } = address);
        else if (open && !/\)|\n/.test(source.slice(end))) {
          // The address is still coming. The words are shown without it.
          url = '';
          end = source.length;
        }
      }
      if (url === undefined) {
        const reference = /^\[([^\]]*)\]/.exec(source.slice(end, end + 200));
        url = options.links.get(labelKey(reference?.[1] || inside));
        if (url !== undefined && reference) end += reference[0].length;
      }
      if (url === undefined) {
        if (open && index === source.length - 1 && !opener!.inWord && !/^[ xX]?$/.test(inside)) url = '';
        else {
          buffer += char;
          index += 1;
          continue;
        }
      }
      finishDelimiters(pieces, at + 1);
      if (picture) {
        pieces.length = at;
        if (url) add('image', inside, { src: url });
      } else {
        opener!.text = '';
        if (url) {
          aim(at + 1, pieces.length, options.link(url));
          for (const earlier of brackets) if (pieces[earlier].text === '[') pieces[earlier].active = false;
        }
      }
      index = end;
      continue;
    }

    if (char === '<') {
      const direct = /^<((?:https?:\/\/|mailto:|tel:)[^\s<>]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)>/i.exec(source.slice(index, index + 2048));
      if (direct) {
        const [, address] = direct;
        flush();
        add('text', address.replace(/^(?:mailto|tel):/i, ''), { target: targetOf(options.link(/^\w+:/.test(address) ? address : `mailto:${address}`)) });
        index += direct[0].length;
        continue;
      }
      if (source.startsWith('<!--', index)) {
        const end = canClose('-->', index) ? source.indexOf('-->', index) : -1;
        if (end !== -1 || open) {
          index = end === -1 ? source.length : end + 3;
          continue;
        }
      }
      const tag = matchAt(TAG, source, index);
      const name = tag?.[2].toLowerCase() ?? '';
      if (tag && (name === 'br' || name === 'img' || TAGS[name] || IGNORED.has(name))) {
        index += tag[0].length;
        if (name === 'br') buffer = `${withoutSpaces(buffer)}\n`;
        else if (name === 'img') {
          const src = attribute(tag[3], 'src');
          flush();
          if (src) add('image', attribute(tag[3], 'alt') ?? '', { src });
        } else if (TAGS[name] || name === 'a') {
          flush();
          if (!tag[1]) tags.push({ name, at: pieces.length, ...(name === 'a' ? { link: attribute(tag[3], 'href') ?? '' } : {}) });
          else {
            const place = tags.map((item) => item.name).lastIndexOf(name);
            if (place !== -1) closeTag(place);
          }
        }
        continue;
      }
      if (open && matchAt(UNFINISHED_TAG, source, index)) break;
      buffer += char;
      index += 1;
      continue;
    }

    if (char === '&') {
      const entity = matchAt(ENTITY, source, index);
      if (open && !entity && /^&#?[a-z0-9]*$/i.test(source.slice(index, index + 34))) break;
      buffer += entity ? decodeEntities(entity[0]) : char;
      index += entity ? entity[0].length : 1;
      continue;
    }

    // An address or a mail address in plain text.
    if (/[hw]/i.test(char) && !WORD.test(source[index - 1] ?? ' ')) {
      const found = matchAt(ADDRESS, source, index);
      // In the words of a link, the bracket that ends them is not part of the address.
      const url = found && trimAddress(brackets.length ? found[0].split(']')[0] : found[0]);
      if (url && /^(?:https?:\/\/|www\.)./i.test(url)) {
        flush();
        const whole = !(open && index + url.length === source.length);
        add('text', url, { target: whole ? targetOf(options.link(/^www/i.test(url) ? `https://${url}` : url)) : undefined });
        index += url.length;
        continue;
      }
    }
    if (char === '@') {
      const name = /[a-z0-9][a-z0-9._+-]{0,63}$/i.exec(buffer)?.[0];
      const mail = name && matchAt(MAIL, source, index - name.length)?.[0].replace(/[-.]+$/, '');
      if (mail && mail.length > name.length + 1 && source.startsWith(mail, index - name.length)) {
        buffer = buffer.slice(0, -name.length);
        flush();
        add('text', mail, { target: targetOf(options.link(`mailto:${mail}`)) });
        index += mail.length - name.length;
        continue;
      }
    }
    buffer += char;
    index += 1;
  }
  flush();

  if (open && brackets.length) {
    // The words of a link that has not come to its address, and a picture that has not either.
    const last = brackets[brackets.length - 1];
    if (pieces[last].text === '![') pieces.length = last;
    else if (!pieces[last].inWord && pieces[last].active) pieces[last].text = '';
  }
  finishDelimiters(pieces, 0, open);
  while (tags.length) closeTag(tags.length - 1);
  return join(pieces, options);
}

const targetOf = (link: string | undefined): Target | undefined => (link ? { link } : undefined);

function attribute(source: string, name: string): string | undefined {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(source);
  const value = found && (found[1] ?? found[2] ?? found[3]);
  return value ? decodeEntities(value) : undefined;
}

/** `$x$` and `$$x$$`, told apart from amounts of money: "$5 or $6" is no formula. */
function readDollars(source: string, index: number, canClose: (text: string, from: number) => boolean): { text: string; end: number } | undefined {
  if (source[index + 1] === '$') {
    const end = canClose('$$', index + 2) ? source.indexOf('$$', index + 2) : -1;
    const text = end === -1 ? '' : source.slice(index + 2, end).trim();
    return text ? { text, end: end + 2 } : undefined;
  }
  if (!canClose('$', index + 1) || /\s/.test(source[index + 1] ?? ' ') || /[\w$]/.test(source[index - 1] ?? ' ')) return undefined;
  for (let end = index + 1; end < source.length && end < index + 1000; end += 1) {
    if (source[end] === '\\') end += 1;
    else if (source[end] === '\n' && source[end + 1] === '\n') return undefined;
    else if (source[end] === '$') {
      if (/\s/.test(source[end - 1]) || /\w/.test(source[end + 1] ?? ' ')) return undefined;
      return { text: source.slice(index + 1, end), end: end + 1 };
    }
  }
  return undefined;
}

/** Pairs up the `*`, `_` and `~~` from a place on, as CommonMark says. */
function finishDelimiters(pieces: Piece[], from: number, open = false): void {
  // Openers still waiting, by character, so that each search looks at those only.
  const waiting: number[] = [];
  // Below these places there is no opener for such a closer.
  const bottom = new Map<string, number>();
  for (let at = from; at < pieces.length; at += 1) {
    const closer = pieces[at];
    if (closer.kind !== 'delimiter' || !closer.count) continue;
    while (closer.closes && closer.count) {
      const key = `${closer.text}${closer.opens}${closer.length % 3}`;
      const stop = bottom.get(key) ?? -1;
      let place = waiting.length - 1;
      for (; place >= 0 && waiting[place] > stop; place -= 1) {
        const opener = pieces[waiting[place]];
        if (opener.text !== closer.text) continue;
        const odd = (opener.closes || closer.opens) && (opener.length + closer.length) % 3 === 0 && (opener.length % 3 || closer.length % 3);
        if (!odd) break;
      }
      if (place < 0 || waiting[place] <= stop) {
        bottom.set(key, at - 1);
        break;
      }
      const start = waiting[place];
      const opener = pieces[start];
      const used = opener.count >= 2 && closer.count >= 2 ? 2 : 1;
      apply(pieces, start + 1, at, closer.text, used);
      opener.count -= used;
      closer.count -= used;
      waiting.length = opener.count ? place + 1 : place;
    }
    if (closer.opens && closer.count) waiting.push(at);
  }
  if (open) {
    // No one leaves more marks than that open at once.
    for (const at of waiting.slice(-20)) {
      const opener = pieces[at];
      if (opener.inWord) continue;
      if (opener.count >= 2) apply(pieces, at + 1, pieces.length, opener.text, 2);
      if (opener.count % 2) apply(pieces, at + 1, pieces.length, opener.text, 1);
      opener.count = 0;
    }
  }
  for (let at = from; at < pieces.length; at += 1) {
    const piece = pieces[at];
    if (piece.kind !== 'delimiter') continue;
    piece.kind = 'text';
    piece.text = piece.text.repeat(piece.count);
  }
}

function apply(pieces: Piece[], from: number, to: number, char: string, used: number): void {
  for (let index = from; index < to; index += 1) {
    const { marks } = pieces[index];
    if (char === '~') marks.strike = true;
    else if (used === 2) marks.bold = true;
    else marks.italic = true;
  }
}

const sameMarks = (a: Marks, b: Marks) => {
  const keys = Object.keys(a) as Array<keyof Marks>;
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
};

function join(pieces: Piece[], options: InlineOptions): Inline[] {
  const out: Inline[] = [];
  let target: Target | undefined;
  for (const piece of pieces) {
    if (piece.kind === 'image') {
      out.push({ type: 'image', src: piece.src!, alt: piece.text, ...(piece.target?.link ? { link: piece.target.link } : {}) });
      continue;
    }
    if (!piece.text) continue;
    if (piece.target?.link !== target?.link) target = piece.target;
    if (piece.kind === 'formula') {
      out.push({ type: 'formula', formula: piece.text, format: 'latex', marks: piece.marks, ...(target ? { target } : {}) });
      continue;
    }
    const last = out[out.length - 1];
    if (last?.type === 'text' && last.target === target && sameMarks(last.marks, piece.marks)) last.text += piece.text;
    else out.push({ type: 'text', text: piece.text, marks: piece.marks, ...(target ? { target } : {}) });
  }
  return out;
}
