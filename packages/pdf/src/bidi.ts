/**
 * The order right-to-left text is shown in: the Unicode Bidirectional
 * Algorithm (UAX #9) for one paragraph, without explicit embeddings and
 * isolates, which documents do not carry. Hebrew and Arabic run right to left,
 * numbers and Latin words inside them left to right.
 */

type Class = 'L' | 'R' | 'AL' | 'EN' | 'ES' | 'ET' | 'AN' | 'CS' | 'NSM' | 'BN' | 'WS' | 'ON';

const RTL = /[\u0590-\u08ff\u200f\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;
const ARABIC_NUMBER = /[\u0600-\u0605\u0660-\u0669\u066b\u066c\u06dd\u08e2]/;
const ARABIC_LETTER = /[\u0608\u060b\u060d\u061b-\u064a\u066d-\u066f\u0671-\u06d5\u06e5\u06e6\u06ee\u06ef\u06fa-\u070d\u070f\u0710\u0712-\u072f\u074d-\u07a5\u07b1\u0860-\u0888\u08a0-\u08c9\ufb50-\ufd3d\ufd50-\ufdfc\ufe70-\ufefc]/;
const EUROPEAN_NUMBER = /[0-9\u06f0-\u06f9\u00b2\u00b3\u00b9\u2070\u2074-\u2079\u2080-\u2089]/;
const NUMBER_SIGN = /[#$%\u00a2-\u00a5\u00b0\u00b1\u066a\u2030-\u2034\u20a0-\u20cf\u212e\u2213\u0609\u060a\u09f2\u09f3\u0e3f]/;
const NEUTRAL_ARABIC = /[\u0606\u0607\u060e\u060f\u06de\u06e9\ufd3e\ufd3f\u07f6-\u07f9]/;
const MARK = /[\p{Mn}\p{Me}]/u;
const LETTER = /[\p{L}\p{N}\p{Mc}]/u;

function classOf(char: string): Class {
  if (char === '\u200e') return 'L';
  if (char === '\u200f') return 'R';
  if (char === '\u061c') return 'AL';
  if (EUROPEAN_NUMBER.test(char)) return 'EN';
  if (char === '+' || char === '-' || char === '\u2212') return 'ES';
  if (NUMBER_SIGN.test(char)) return 'ET';
  if (',./:\u00a0\u060c\u202f\u2044'.includes(char)) return 'CS';
  if (/\s/.test(char)) return 'WS';
  if (/[\u200b-\u200d\u2060-\u206f\u202a-\u202e\u00ad\ufeff]/.test(char)) return 'BN';
  if (MARK.test(char)) return 'NSM';
  if (ARABIC_NUMBER.test(char)) return 'AN';
  if (NEUTRAL_ARABIC.test(char)) return 'ON';
  if (ARABIC_LETTER.test(char)) return 'AL';
  if (RTL.test(char)) return 'R';
  return LETTER.test(char) ? 'L' : 'ON';
}

/** Whether text has characters that can change the order of a line. */
export const hasRtl = (text: string) => RTL.test(text);

/** The direction of the first letter that has one, which is the paragraph's. */
export function firstDirection(text: string): 'ltr' | 'rtl' | undefined {
  for (const char of text) {
    const type = classOf(char);
    if (type === 'L') return 'ltr';
    if (type === 'R' || type === 'AL') return 'rtl';
  }
  return undefined;
}

/** Brackets and other signs that face the other way in right-to-left text. */
const PAIRS = '()[]{}<>\u00ab\u00bb\u2039\u203a\u2045\u2046\u207d\u207e\u208d\u208e\u2264\u2265\u2329\u232a\u27e6\u27e7\u27e8\u27e9\u27ea\u27eb\u3008\u3009\u300a\u300b\u300c\u300d\u300e\u300f\u3010\u3011';
const MIRROR = new Map<string, string>();
for (let index = 0; index < PAIRS.length; index += 2) {
  MIRROR.set(PAIRS[index], PAIRS[index + 1]);
  MIRROR.set(PAIRS[index + 1], PAIRS[index]);
}
const OPENING = /[([{\u2045\u207d\u208d\u2329\u27e6\u27e8\u27ea\u3008\u300a\u300c\u300e\u3010]/;
const CLOSING = /[)\]}\u2046\u207e\u208e\u232a\u27e7\u27e9\u27eb\u3009\u300b\u300d\u300f\u3011]/;

/** Whether a character is drawn facing the other way in right-to-left text. */
export const isMirrored = (char: string) => MIRROR.has(char);

/** Right-to-left text in the order its characters are drawn from left to right; marks stay behind their letter. */
export function reversed(text: string): string {
  const clusters: string[] = [];
  for (const char of text) {
    if (clusters.length && MARK.test(char)) clusters[clusters.length - 1] += char;
    else clusters.push(MIRROR.get(char) ?? char);
  }
  return clusters.reverse().join('');
}

/** The embedding level of each character (code point) of a paragraph: even levels run left to right, odd ones right to left. */
export function levels(chars: string[], rtl: boolean): number[] {
  const original = chars.map(classOf);
  const types = original.slice();
  const count = types.length;
  const base = rtl ? 1 : 0;
  const edge: Class = rtl ? 'R' : 'L';

  // W1-W3: marks take the class of their letter, digits after Arabic letters are Arabic numbers.
  let previous: Class = edge;
  let strong: Class = edge;
  for (let index = 0; index < count; index += 1) {
    if (types[index] === 'BN') continue;
    if (types[index] === 'NSM') types[index] = previous;
    previous = types[index];
    if (previous === 'L' || previous === 'R' || previous === 'AL') strong = previous;
    else if (previous === 'EN' && strong === 'AL') types[index] = 'AN';
    previous = types[index];
  }
  for (let index = 0; index < count; index += 1) if (types[index] === 'AL') types[index] = 'R';

  // W4-W5: one separator between two numbers, and signs next to one, belong to them.
  for (let index = 1; index < count - 1; index += 1) {
    const [before, type, after] = [types[index - 1], types[index], types[index + 1]];
    if ((type === 'ES' || type === 'CS') && before === 'EN' && after === 'EN') types[index] = 'EN';
    else if (type === 'CS' && before === 'AN' && after === 'AN') types[index] = 'AN';
  }
  for (let index = 0; index < count; index += 1) {
    if (types[index] !== 'ET') continue;
    let end = index;
    while (end < count && (types[end] === 'ET' || types[end] === 'BN')) end += 1;
    const number = types[index - 1] === 'EN' || types[end] === 'EN';
    for (let at = index; at < end; at += 1) types[at] = number ? 'EN' : 'ON';
    index = end - 1;
  }
  // W6-W7: other separators are neutral, and European numbers after Latin letters run with them.
  strong = edge;
  for (let index = 0; index < count; index += 1) {
    const type = types[index];
    if (type === 'ES' || type === 'CS' || type === 'WS' || type === 'BN') types[index] = 'ON';
    else if (type === 'L' || type === 'R') strong = type;
    else if (type === 'EN' && strong === 'L') types[index] = 'L';
  }

  const side = (type: Class): Class | undefined => (type === 'L' ? 'L' : type === 'R' || type === 'EN' || type === 'AN' ? 'R' : undefined);
  // N0: a pair of brackets takes one direction, from what is in it or before it.
  const open: Array<{ close: string; at: number }> = [];
  const pairs: Array<[number, number]> = [];
  chars.forEach((char, index) => {
    if (types[index] !== 'ON') return;
    if (OPENING.test(char)) open.push({ close: MIRROR.get(char)!, at: index });
    else if (CLOSING.test(char)) {
      for (let depth = open.length - 1; depth >= 0; depth -= 1) {
        if (open[depth].close !== char) continue;
        pairs.push([open[depth].at, index]);
        open.length = depth;
        break;
      }
    }
  });
  for (const [start, end] of pairs.sort((a, b) => a[0] - b[0])) {
    const inside = new Set(types.slice(start + 1, end).map(side));
    let found: Class | undefined = inside.has(edge) ? edge : undefined;
    if (!found && (inside.has('L') || inside.has('R'))) {
      let before: Class = edge;
      for (let index = start - 1; index >= 0; index -= 1) {
        const type = side(types[index]);
        if (type) {
          before = type;
          break;
        }
      }
      found = before;
    }
    if (!found) continue;
    for (const at of [start, end]) {
      types[at] = found;
      for (let next = at + 1; next < count && original[next] === 'NSM'; next += 1) types[next] = found;
    }
  }
  // N1-N2: neutral characters go with the text around them when both sides agree, else with the paragraph.
  for (let index = 0; index < count; index += 1) {
    if (types[index] !== 'ON') continue;
    let end = index;
    while (end < count && types[end] === 'ON') end += 1;
    const before = index ? side(types[index - 1])! : edge;
    const after = end < count ? side(types[end])! : edge;
    for (let at = index; at < end; at += 1) types[at] = before === after ? before : edge;
    index = end - 1;
  }
  // I1-I2.
  return types.map((type) => (base ? (type === 'R' ? 1 : 2) : type === 'L' ? 0 : type === 'R' ? 1 : 2));
}

/** L2: the order in which pieces with these levels are drawn, from left to right. */
export function visualOrder(pieces: number[]): number[] {
  const order = pieces.map((_, index) => index);
  for (let level = Math.max(0, ...pieces); level > 0; level -= 1) {
    for (let start = 0; start < order.length; start += 1) {
      if (pieces[order[start]] < level) continue;
      let end = start;
      while (end < order.length && pieces[order[end]] >= level) end += 1;
      order.splice(start, end - start, ...order.slice(start, end).reverse());
      start = end;
    }
  }
  return order;
}
