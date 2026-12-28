import type { Inline, Mark, TextNode } from './ast';
import { parseColor } from './css';
import { escapeAttr, escapeText, type HElement, type HNode } from './html-parser';
import type { Report } from './report';

/**
 * Formulas as a line of text: letters in italics, exponents and indices as superscripts and subscripts, fractions with a
 * slash. KaTeX and MathJax both put MathML beside what they draw, for screen readers; reading only that keeps a formula
 * from being written several times.
 */

const isElement = (node: HNode): node is HElement => typeof node !== 'string';
const classes = (element: HElement) => (element.attrs.class ?? '').split(/\s+/);

function find(node: HElement, tag: string): HElement | undefined {
  for (const child of node.children) {
    if (!isElement(child)) continue;
    const found = child.tag === tag ? child : find(child, tag);
    if (found) return found;
  }
  return undefined;
}

/** The `<math>` of an element that is a formula: the element itself, or one drawn by KaTeX or MathJax. */
export function formulaIn(element: HElement): HElement | undefined {
  if (element.tag === 'math') return element;
  return element.tag === 'mjx-container' || classes(element).includes('katex') ? find(element, 'math') : undefined;
}

/** A formula on a line of its own, which is centred. */
export function isDisplayFormula(element: HElement): boolean {
  return classes(element).some((name) => name === 'katex-display' || name === 'math-block') || (element.tag === 'math' && element.attrs.display === 'block') || (element.tag === 'mjx-container' && element.attrs.display === 'true');
}

/** Operators with space on both sides, when something stands before them. */
const INFIX = /^[=+\-−±∓×÷·∗<>≤≥≠≈≡∼≅∝∈∉⊂⊆⊃⊇∪∩∧∨→←↔⇒⇐⇔↦:]$/u;
const OPENING = /[([{⟨⌊⌈|]$/u;
/** Function application, invisible times, separator and plus: there to be spoken, not seen. */
const INVISIBLE = /[\u2061-\u2064]/g;
const ACCENTS: Record<string, string> = { '^': '\u0302', 'ˆ': '\u0302', '~': '\u0303', '˜': '\u0303', '¯': '\u0304', 'ˉ': '\u0304', '‾': '\u0304', '˙': '\u0307', '¨': '\u0308', '→': '\u20d7', '⃗': '\u20d7' };

const plain = (parts: TextNode[]) => parts.map((part) => part.text).join('');
const textOf = (node: HNode): string => (isElement(node) ? node.children.map(textOf).join('') : node);

export function readFormula(math: HElement, report: Report, base: Omit<TextNode, 'type' | 'text'> = {}): Inline[] {
  const out: TextNode[] = [];

  const text = (value: string, marks: Mark[]): TextNode[] => (value ? [{ ...base, type: 'text', text: value, ...(marks.length || base.marks?.length ? { marks: [...new Set([...(base.marks ?? []), ...marks])] } : {}) }] : []);
  /** In brackets, unless it is one letter, word or number. */
  const grouped = (parts: TextNode[], marks: Mark[]) => (/^(?:\p{L}\p{M}*|\p{L}+|[\d.,]+)$/u.test(plain(parts)) ? parts : [...text('(', marks), ...parts, ...text(')', marks)]);

  const row = (nodes: HNode[], marks: Mark[]): TextNode[] => {
    const parts: TextNode[] = [];
    for (const node of nodes) {
      if (!isElement(node)) continue;
      if (node.tag === 'mo') {
        const sign = textOf(node).replace(INVISIBLE, '').trim();
        const before = plain(parts).trimEnd();
        // A sign at the start, or after a bracket or another operator, belongs to what follows it: -x, (-1), a = -b.
        const infix = INFIX.test(sign) && before !== '' && !OPENING.test(before) && !INFIX.test(before.slice(-1));
        parts.push(...text(infix ? ` ${sign} ` : /^[,;]$/.test(sign) ? `${sign} ` : sign, marks));
      } else parts.push(...read(node, marks));
    }
    return parts;
  };

  const script = (kind: 'superscript' | 'subscript', node: HNode | undefined, marks: Mark[]): TextNode[] => {
    if (!node || !isElement(node)) return [];
    // Text has one level of superscript: an exponent in an exponent is written with ^.
    if (marks.includes('superscript') || marks.includes('subscript')) {
      const parts = grouped(read(node, marks), marks);
      return plain(parts) === '()' ? [] : [...text(kind === 'superscript' ? '^' : '_', marks), ...parts];
    }
    return read(node, [...marks, kind]);
  };

  function read(node: HElement, marks: Mark[]): TextNode[] {
    const parts = node.children.filter(isElement);
    const part = (index: number) => (parts[index] ? read(parts[index], marks) : []);
    switch (node.tag) {
      case 'annotation':
      case 'annotation-xml':
      case 'mphantom':
        return [];
      case 'mi': {
        const name = textOf(node).replace(INVISIBLE, '').trim();
        const italic = [...name].length === 1 && node.attrs.mathvariant !== 'normal';
        const bold = /bold/.test(node.attrs.mathvariant ?? '');
        // sin x, not sinx.
        return text(name.length > 1 && /^[a-z]+$/i.test(name) && !marks.length ? `${name} ` : name, [...marks, ...(italic ? (['italic'] as const) : []), ...(bold ? (['bold'] as const) : [])]);
      }
      case 'mn':
        return text(textOf(node).trim(), marks);
      case 'mo':
        return text(textOf(node).replace(INVISIBLE, '').trim(), marks);
      case 'mtext':
      case 'ms':
        return text(textOf(node).replace(/\s+/g, ' '), marks);
      case 'mspace':
        return parseFloat(node.attrs.width ?? '') > 0.2 ? text(' ', marks) : [];
      case 'msup':
        return [...trimEnd(part(0)), ...script('superscript', parts[1], marks)];
      case 'msub':
        return [...trimEnd(part(0)), ...script('subscript', parts[1], marks)];
      case 'munder':
        return [...trimEnd(part(0)), ...script('subscript', parts[1], marks), ...text(' ', marks)];
      case 'msubsup':
        return [...trimEnd(part(0)), ...script('subscript', parts[1], marks), ...script('superscript', parts[2], marks)];
      case 'munderover':
        return [...trimEnd(part(0)), ...script('subscript', parts[1], marks), ...script('superscript', parts[2], marks), ...text(' ', marks)];
      case 'mover': {
        const accent = ACCENTS[plain(part(1)).trim()];
        const under = trimEnd(part(0));
        const letter = plain(under);
        if (accent && [...letter].length === 1) return [{ ...under[0], text: (letter + accent).normalize('NFC') }];
        return accent ? under : [...under, ...script('superscript', parts[1], marks)];
      }
      case 'mfrac': {
        const slash = /^0/.test(node.attrs.linethickness ?? '') ? ' over ' : '/';
        return [...grouped(part(0), marks), ...text(slash, marks), ...grouped(part(1), marks)];
      }
      case 'msqrt':
        return [...text('√', marks), ...grouped(row(node.children, marks), marks)];
      case 'mroot':
        return [...script('superscript', parts[1], marks), ...text('√', marks), ...grouped(part(0), marks)];
      case 'mtable':
        return parts.flatMap((line, index) => [...(index ? text('; ', marks) : []), ...read(line, marks)]);
      case 'mtr':
      case 'mlabeledtr':
        return parts.flatMap((cell, index) => [...(index ? text(', ', marks) : []), ...read(cell, marks)]);
      default:
        // math, semantics, mrow, mstyle, mpadded, menclose, mtd...
        return row(node.children, marks);
    }
  }

  out.push(...read(math, []));
  const formula = { mathml: mathml(math, isDisplayFormula(math)), key: nextKey(report) };
  return out.map((node) => ({ ...node, formula: { ...formula } }));
}

const keys = new WeakMap<Report, number>();

/** Numbers the formulas of a document. */
function nextKey(report: Report): number {
  const key = (keys.get(report) ?? 0) + 1;
  keys.set(report, key);
  return key;
}

const KEPT = ['mathvariant', 'stretchy', 'fence', 'separator', 'accent', 'accentunder', 'linethickness', 'width', 'height', 'columnalign', 'displaystyle', 'scriptlevel', 'largeop', 'movablelimits', 'open', 'close', 'notation', 'columnspacing', 'rowspacing', 'columnlines', 'rowlines', 'form', 'lspace', 'rspace', 'minsize', 'maxsize'];

/** The formula alone, without the source it was made from and what only styles it on a page. */
function mathml(node: HNode, display = false): string {
  // MathML is XML, which has no &nbsp;.
  if (!isElement(node)) return escapeText(node).replace(/&nbsp;/g, '\u00a0');
  if (node.tag === 'annotation' || node.tag === 'annotation-xml') return '';
  const inner = node.children.map((child) => mathml(child)).join('');
  if (node.tag === 'semantics') return inner;
  const attrs = KEPT.filter((name) => node.attrs[name] !== undefined).map((name) => ` ${name}="${escapeAttr(node.attrs[name])}"`).join('');
  const color = parseColor(node.attrs.mathcolor);
  if (node.tag === 'math') return `<math xmlns="http://www.w3.org/1998/Math/MathML"${display ? ' display="block"' : ''}>${inner}</math>`;
  return `<${node.tag}${attrs}${color ? ` mathcolor="${color}"` : ''}>${inner}</${node.tag}>`;
}

/** `lim ` before an index is `lim`. */
function trimEnd(parts: TextNode[]): TextNode[] {
  const last = parts[parts.length - 1];
  return last ? [...parts.slice(0, -1), { ...last, text: last.text.trimEnd() }] : parts;
}
