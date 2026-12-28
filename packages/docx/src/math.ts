/**
 * Formulas between MathML, which HTML and the document tree use, and Office Math (OMML), which Word edits and typesets
 * as equations. Both are trees of the same parts under other names; the differences are that Word wants to be told what a
 * sum is of, keeps brackets and what is in them as one part, and shows empty places as a dotted box.
 */

import type { Mark, TextNode } from './ast.js';
import { child, children, el, escapeXml, isElement, parseXml, textContent, type XElement, type XNode } from './xml.js';

const LARGE = /^[∑∏∐⋃⋂⨁⨂⨀⋁⋀⨆∫∬∭∮∯∰]$/u;
const INTEGRAL = /^[∫∬∭∮∯∰]$/u;
/** Operators a sum or integral reaches up to. */
const STOP = /^[=<>≤≥≠≈≡∼≅∝∈∉⊂⊆⊃⊇→←↔⇒⇐⇔↦+−\-±∓,;:]$/u;
const OPEN = /^[([{⟨⌊⌈⟦|‖∣∥]$/u;
const CLOSE = /^[)\]}⟩⌋⌉⟧|‖∣∥]$/u;
/** Accents as MathML has them, and as the combining characters Word wants. */
const ACCENTS: Record<string, string> = { '^': '\u0302', 'ˆ': '\u0302', '~': '\u0303', '˜': '\u0303', '˙': '\u0307', '.': '\u0307', '¨': '\u0308', '→': '\u20d7', '⃗': '\u20d7', 'ˇ': '\u030c', '˘': '\u0306', '´': '\u0301', '`': '\u0300', '˚': '\u030a', '⃛': '\u20db' };
const BARS = /^(?:[¯ˉ‾_―─]|\u0304|\u0305)$/u;
const BRACES = /^[⏞⏟⎴⎵⏜⏝←→↔⇐⇒]$/u;
const INVISIBLE = /[\u2061-\u2064\u200b]/g;
/** Stands where nothing is, so that Word does not ask for something. */
const NOTHING = '\u200b';

// ---- MathML to OMML -----------------------------------------------------------------

export interface MathLook {
  bold?: boolean;
  /** Six hex digits. */
  color?: string;
  /** In half points. */
  size?: number;
}

const tagOf = (element: XElement) => element.name.replace(/^.*:/, '');
const says = (element: XElement | undefined) => (element ? textContent(element).replace(INVISIBLE, '').trim() : '');
const mval = (name: string, value: string | number) => el(name, { 'm:val': value });

/** Containers that only group: what is in them counts as if it stood in their place. */
function unwrap(element: XElement | undefined): XElement | undefined {
  let at = element;
  while (at && ['mrow', 'mstyle', 'mpadded', 'semantics'].includes(tagOf(at)) && !at.attrs.mathcolor) {
    const inner = tagOf(at) === 'semantics' ? children(at).slice(0, 1) : children(at);
    if (inner.length !== 1) break;
    [at] = inner;
  }
  return at;
}

class Writer {
  constructor(private readonly look: MathLook) {}

  private run(text: string, props = '', look = this.look): string {
    if (!text) return '';
    const own = [
      el('w:rFonts', { 'w:ascii': 'Cambria Math', 'w:hAnsi': 'Cambria Math' }),
      look.bold ? el('w:b') : '',
      look.color ? el('w:color', { 'w:val': look.color }) : '',
      look.size ? el('w:sz', { 'w:val': look.size }) + el('w:szCs', { 'w:val': look.size }) : '',
    ].join('');
    const math = props || (look.bold ? mval('m:sty', 'bi') : '');
    return `<m:r>${math ? `<m:rPr>${math}</m:rPr>` : ''}<w:rPr>${own}</w:rPr><m:t xml:space="preserve">${escapeXml(text)}</m:t></m:r>`;
  }

  /** One part of a structure. */
  private arg(name: string, content: string): string {
    return `<${name}>${content || this.run(NOTHING)}</${name}>`;
  }

  private letters(element: XElement): string {
    const text = textContent(element).replace(INVISIBLE, '').trim();
    const variant = element.attrs.mathvariant ?? '';
    const script = /double-struck/.test(variant) ? 'double-struck' : /script/.test(variant) ? 'script' : /fraktur/.test(variant) ? 'fraktur' : /sans/.test(variant) ? 'sans-serif' : /monospace/.test(variant) ? 'monospace' : '';
    const bold = /bold/.test(variant) || this.look.bold;
    // One letter is slanted unless it says otherwise; names such as sin are upright.
    const italic = variant ? /italic/.test(variant) : Array.from(text).length === 1;
    const style = script ? (bold ? 'b' : 'p') : italic ? (bold ? 'bi' : '') : bold ? 'b' : 'p';
    return this.run(text, (script ? mval('m:scr', script) : '') + (style ? mval('m:sty', style) : ''));
  }

  row(nodes: XNode[]): string {
    const parts = nodes.filter(isElement);
    let out = '';
    for (let index = 0; index < parts.length; index += 1) {
      const large = this.large(parts[index]);
      if (!large) {
        out += this.part(parts[index]);
        continue;
      }
      // What a sum is of: up to the next plus or equals sign, or the end.
      let end = index + 1;
      while (end < parts.length && !(tagOf(parts[end]) === 'mo' && STOP.test(says(parts[end])))) end += 1;
      const rest = parts.slice(index + 1, end);
      const { sign, below, above, limits } = large;
      const props = el('m:naryPr', null, mval('m:chr', sign), mval('m:limLoc', limits ? 'undOvr' : 'subSup'), below ? '' : mval('m:subHide', 1), above ? '' : mval('m:supHide', 1));
      out += `<m:nary>${props}<m:sub>${below ? this.row([below]) : ''}</m:sub><m:sup>${above ? this.row([above]) : ''}</m:sup>${this.arg('m:e', this.row(rest))}</m:nary>`;
      index = end - 1;
    }
    return out;
  }

  /** A sum, product or integral with its limits. */
  private large(element: XElement): { sign: string; below?: XElement; above?: XElement; limits: boolean } | undefined {
    const tag = tagOf(element);
    if (tag === 'mo') return LARGE.test(says(element)) ? { sign: says(element), limits: false } : undefined;
    if (!['msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover'].includes(tag)) return undefined;
    const [base, first, second] = children(element);
    const sign = says(unwrap(base));
    if (!base || tagOf(unwrap(base)!) !== 'mo' || !LARGE.test(sign)) return undefined;
    const limits = tag.startsWith('mu') || tag.startsWith('mo');
    return tag === 'msup' || tag === 'mover' ? { sign, above: first, limits } : { sign, below: first, above: second, limits };
  }

  private fenced(open: string, close: string, content: string, separator = ''): string {
    const props = el('m:dPr', null, mval('m:begChr', open), separator ? mval('m:sepChr', separator) : '', mval('m:endChr', close));
    return `<m:d>${props}${content}</m:d>`;
  }

  private part(element: XElement): string {
    const parts = children(element);
    const { attrs } = element;
    const row = (index: number) => (parts[index] ? this.row([parts[index]]) : '');
    switch (tagOf(element)) {
      case 'mi':
        return this.letters(element);
      case 'mn':
        return this.run(says(element), this.look.bold ? mval('m:sty', 'b') : '');
      case 'mo': {
        const sign = says(element);
        return this.run(sign, /^\p{L}{2,}/u.test(sign) ? mval('m:sty', 'p') : '');
      }
      case 'mtext':
      case 'ms':
        return this.run(textContent(element).replace(/\s+/g, ' '), el('m:nor'));
      case 'mspace': {
        if (attrs.linebreak === 'newline') return `<m:r>${el('w:br')}</m:r>`;
        const width = parseFloat(attrs.width ?? '');
        return width > 0.1 ? this.run(width >= 1.5 ? '\u2003\u2003' : width >= 0.8 ? '\u2003' : width > 0.25 ? '\u2005' : '\u2009') : '';
      }
      case 'mfrac': {
        const type = /^0/.test(attrs.linethickness ?? '') ? 'noBar' : attrs.bevelled === 'true' ? 'skw' : '';
        return `<m:f>${type ? el('m:fPr', null, mval('m:type', type)) : ''}${this.arg('m:num', row(0))}${this.arg('m:den', row(1))}</m:f>`;
      }
      case 'msqrt':
        return `<m:rad>${el('m:radPr', null, mval('m:degHide', 1))}<m:deg/>${this.arg('m:e', this.row(element.children))}</m:rad>`;
      case 'mroot':
        return `<m:rad>${this.arg('m:deg', row(1))}${this.arg('m:e', row(0))}</m:rad>`;
      case 'msup':
        return `<m:sSup>${this.arg('m:e', row(0))}${this.arg('m:sup', row(1))}</m:sSup>`;
      case 'msub':
        return `<m:sSub>${this.arg('m:e', row(0))}${this.arg('m:sub', row(1))}</m:sSub>`;
      case 'msubsup':
        return `<m:sSubSup>${this.arg('m:e', row(0))}${this.arg('m:sub', row(1))}${this.arg('m:sup', row(2))}</m:sSubSup>`;
      case 'mmultiscripts': {
        const split = parts.findIndex((one) => tagOf(one) === 'mprescripts');
        const pick = (from: XElement[], odd: number) => this.row(from.filter((one, index) => index % 2 === odd && tagOf(one) !== 'none'));
        const after = parts.slice(1, split < 0 ? undefined : split);
        const before = split < 0 ? [] : parts.slice(split + 1);
        const base = after.length ? `<m:sSubSup>${this.arg('m:e', row(0))}${this.arg('m:sub', pick(after, 0))}${this.arg('m:sup', pick(after, 1))}</m:sSubSup>` : row(0);
        return before.length ? `<m:sPre>${this.arg('m:sub', pick(before, 0))}${this.arg('m:sup', pick(before, 1))}${this.arg('m:e', base)}</m:sPre>` : base;
      }
      case 'mover':
        return this.marked(parts[0], parts[1], true);
      case 'munder':
        return this.marked(parts[0], parts[1], false);
      case 'munderover':
        return `<m:limUpp>${this.arg('m:e', this.marked(parts[0], parts[1], false))}${this.arg('m:lim', row(2))}</m:limUpp>`;
      case 'mtable':
        return this.table(element);
      case 'mfenced': {
        const inner = parts.map((one) => this.arg('m:e', this.row([one]))).join('');
        return this.fenced(attrs.open ?? '(', attrs.close ?? ')', inner || this.arg('m:e', ''), (attrs.separators ?? ',').trim().slice(0, 1));
      }
      case 'menclose': {
        const inner = this.arg('m:e', this.row(element.children));
        const notation = attrs.notation ?? 'longdiv';
        if (/box|circle/.test(notation)) return `<m:borderBox>${inner}</m:borderBox>`;
        if (notation === 'top') return `<m:bar>${el('m:barPr', null, mval('m:pos', 'top'))}${inner}</m:bar>`;
        if (/strike/.test(notation)) {
          const strikes = [/horizontal/.test(notation) ? 'm:strikeH' : '', /vertical/.test(notation) ? 'm:strikeV' : '', /up/.test(notation) ? 'm:strikeBLTR' : '', /down/.test(notation) ? 'm:strikeTLBR' : ''].filter(Boolean);
          return `<m:borderBox>${el('m:borderBoxPr', null, ...['m:hideTop', 'm:hideBot', 'm:hideLeft', 'm:hideRight', ...strikes].map((name) => mval(name, 1)))}${inner}</m:borderBox>`;
        }
        return this.row(element.children);
      }
      case 'mphantom':
        return `<m:phant>${el('m:phantPr', null, mval('m:show', 0))}${this.arg('m:e', this.row(element.children))}</m:phant>`;
      case 'annotation':
      case 'annotation-xml':
      case 'none':
      case 'mprescripts':
        return '';
      case 'semantics':
        return row(0);
      default: {
        const color = /^#([\da-f]{6})$/i.exec(attrs.mathcolor ?? '')?.[1];
        if (color) return new Writer({ ...this.look, color: color.toUpperCase() }).group(parts);
        return this.group(parts);
      }
    }
  }

  /** What is in an mrow. Brackets around it that grow become one part with it. */
  private group(parts: XElement[]): string {
    const [first, last] = [parts[0], parts[parts.length - 1]];
    const grows = (one: XElement | undefined, kind: RegExp) => !!one && tagOf(one) === 'mo' && one.attrs.stretchy !== 'false' && (kind.test(says(one)) || (one.attrs.fence === 'true' && says(one) === ''));
    if (parts.length > 1 && grows(first, OPEN) && grows(last, CLOSE)) {
      return this.fenced(says(first), says(last), this.arg('m:e', this.row(parts.slice(1, -1))));
    }
    // The brace of cases has no other half.
    if (parts.length > 1 && first.attrs.fence === 'true' && grows(first, OPEN)) return this.fenced(says(first), '', this.arg('m:e', this.row(parts.slice(1))));
    if (parts.length > 1 && last.attrs.fence === 'true' && grows(last, CLOSE)) return this.fenced('', says(last), this.arg('m:e', this.row(parts.slice(0, -1))));
    return this.row(parts);
  }

  /** Something with a sign above or below it. */
  private marked(base: XElement | undefined, mark: XElement | undefined, above: boolean): string {
    const inner = this.arg('m:e', base ? this.row([base]) : '');
    const sign = tagOf(unwrap(mark) ?? { name: '', attrs: {}, children: [] }) === 'mo' ? says(mark) : '';
    if (BARS.test(sign)) return `<m:bar>${el('m:barPr', null, mval('m:pos', above ? 'top' : 'bot'))}${inner}</m:bar>`;
    if (above && ACCENTS[sign]) return `<m:acc>${el('m:accPr', null, mval('m:chr', ACCENTS[sign]))}${inner}</m:acc>`;
    if (BRACES.test(sign)) return `<m:groupChr>${el('m:groupChrPr', null, mval('m:chr', sign), mval('m:pos', above ? 'top' : 'bot'), mval('m:vertJc', above ? 'bot' : 'top'))}${inner}</m:groupChr>`;
    const name = above ? 'm:limUpp' : 'm:limLow';
    return `<${name}>${inner}${this.arg('m:lim', mark ? this.row([mark]) : '')}</${name}>`;
  }

  private table(element: XElement): string {
    const rows = children(element).filter((one) => /^m(?:labeled)?tr$/.test(tagOf(one)));
    const cells = rows.map((one) => children(one).slice(tagOf(one) === 'mlabeledtr' ? 1 : 0));
    const columns = Math.max(1, ...cells.map((one) => one.length));
    const aligns = (element.attrs.columnalign ?? '').trim().split(/\s+/);
    // Lines that share their equals signs. In Word that is one part with a mark in each line, not a table.
    if (cells.length && columns > 1 && aligns[0] === 'right' && aligns[1] === 'left' && /^0(?:em|px)?\b/.test(element.attrs.columnspacing ?? '')) {
      const lines = cells.map((one) => this.arg('m:e', one.map((cell) => this.group(children(cell))).join(this.run('&'))));
      return `<m:eqArr>${lines.join('')}</m:eqArr>`;
    }
    const place = (index: number) => ({ left: 'left', right: 'right' })[aligns[Math.min(index, aligns.length - 1)]] ?? 'center';
    const mcs = Array.from({ length: columns }, (_, index) => el('m:mc', null, el('m:mcPr', null, mval('m:count', 1), mval('m:mcJc', place(index))))).join('');
    const body = cells.map((one) => `<m:mr>${Array.from({ length: columns }, (_, index) => this.arg('m:e', one[index] ? this.group(children(one[index])) : '')).join('')}</m:mr>`).join('');
    return `<m:m>${el('m:mPr', null, el('m:mcs', null, mcs))}${body || `<m:mr>${this.arg('m:e', '')}</m:mr>`}</m:m>`;
  }
}

/** The equation, as `m:oMath`; with `alone`, on a line of its own. Undefined when there is nothing to show. */
export function mathToWord(mathml: string, look: MathLook = {}, alone = false): string | undefined {
  const math = children(parseXml(mathml)).find((one) => tagOf(one) === 'math');
  const content = math && new Writer(look).row(math.children);
  if (!content) return undefined;
  const equation = `<m:oMath>${content}</m:oMath>`;
  return alone ? `<m:oMathPara>${equation}</m:oMathPara>` : equation;
}

export const isDisplayMath = (mathml: string): boolean => /^\s*<(?:\w+:)?math\b[^>]*\bdisplay\s*=\s*["']block/.test(mathml);

// ---- OMML to MathML -----------------------------------------------------------------

const ACCENT_SIGNS: Record<string, string> = Object.fromEntries(Object.entries(ACCENTS).map(([sign, mark]) => [mark, sign]).reverse());
const prop = (element: XElement, name: string): string | undefined => child(child(element, `${element.name}Pr`), name)?.attrs['m:val'];
const on = (element: XElement, name: string) => {
  const found = child(child(element, `${element.name}Pr`), name);
  return !!found && !/^(?:0|off|false)$/.test(found.attrs['m:val'] ?? '1');
};
const tag = (name: string, content: string, attrs = '') => `<${name}${attrs}>${content}</${name}>`;
const mo = (sign: string, attrs = '') => tag('mo', escapeXml(sign), attrs);

function readRun(run: XElement): string {
  const props = child(run, 'm:rPr');
  const text = children(run).map((one) => (one.name === 'm:t' || one.name === 'w:t' ? textContent(one) : one.name === 'w:tab' ? ' ' : '')).join('');
  if (children(run, 'w:br').length) return `${tag('mspace', '', ' linebreak="newline"')}`;
  if (!text.replace(INVISIBLE, '')) return '';
  if (child(props, 'm:nor') && !/^(?:0|off|false)$/.test(child(props, 'm:nor')!.attrs['m:val'] ?? '1')) return tag('mtext', escapeXml(text));
  const style = child(props, 'm:sty')?.attrs['m:val'];
  const script = child(props, 'm:scr')?.attrs['m:val'];
  const variant = script && script !== 'roman' ? `${style === 'b' || style === 'bi' ? 'bold-' : ''}${script}` : style === 'p' ? 'normal' : style === 'b' ? 'bold' : style === 'bi' ? 'bold-italic' : '';
  const attrs = variant ? ` mathvariant="${variant}"` : '';
  let out = '';
  // Upright letters side by side are a name; slanted ones are each a variable.
  const pieces = text.replace(INVISIBLE, '').match(style === 'p' ? /\d+(?:[.,]\d+)*|\p{L}\p{M}*(?:\p{L}\p{M}*)*|\s+|[^\s]/gu : /\d+(?:[.,]\d+)*|\p{L}\p{M}*|\s+|[^\s]/gu) ?? [];
  for (const piece of pieces) {
    if (/^\s+$/.test(piece)) out += /[\u2003\u2002]/.test(piece) ? tag('mspace', '', ' width="1em"') : '';
    else if (/^\d/.test(piece)) out += tag('mn', piece);
    else if (/^\p{L}/u.test(piece) || /^[∂∇∞∅ℏℓ]$/u.test(piece)) out += tag('mi', escapeXml(piece), style === 'p' && Array.from(piece).length > 1 ? '' : attrs);
    else out += mo(piece, /^[()[\]{}|]$/.test(piece) ? ' stretchy="false"' : '');
  }
  const color = child(child(run, 'w:rPr'), 'w:color')?.attrs['w:val'];
  return color && /^[\da-f]{6}$/i.test(color) && !/^0{6}$/.test(color) ? tag('mstyle', out, ` mathcolor="#${color.toLowerCase()}"`) : out;
}

/** A line of lines that are aligned, cut at its marks (`&`). */
function aligned(nodes: XNode[]): XNode[][] {
  const cells: XNode[][] = [[]];
  for (const node of nodes) {
    const text = isElement(node) && node.name === 'm:r' ? child(node, 'm:t') : undefined;
    if (!text || !textContent(text).includes('&')) {
      cells[cells.length - 1].push(node);
      continue;
    }
    textContent(text).split('&').forEach((part, index) => {
      if (index) cells.push([]);
      if (part && isElement(node)) cells[cells.length - 1].push({ ...node, children: [...node.children.filter((one) => one !== text), { ...text, children: [part] }] });
    });
  }
  return cells;
}

const mrow = (nodes: XNode[]) => {
  const inner = nodes.filter(isElement).map(readPart).join('');
  return tag('mrow', inner);
};

function readPart(element: XElement): string {
  const at = (name: string) => mrow(child(element, name)?.children ?? []);
  switch (element.name) {
    case 'm:r':
      return readRun(element);
    case 'm:f': {
      const type = prop(element, 'm:type');
      return tag('mfrac', at('m:num') + at('m:den'), type === 'noBar' ? ' linethickness="0"' : type === 'skw' || type === 'lin' ? ' bevelled="true"' : '');
    }
    case 'm:rad':
      return on(element, 'm:degHide') || !textContent(child(element, 'm:deg') ?? element).trim() ? tag('msqrt', at('m:e')) : tag('mroot', at('m:e') + at('m:deg'));
    case 'm:sSup':
      return tag('msup', at('m:e') + at('m:sup'));
    case 'm:sSub':
      return tag('msub', at('m:e') + at('m:sub'));
    case 'm:sSubSup':
      return tag('msubsup', at('m:e') + at('m:sub') + at('m:sup'));
    case 'm:sPre':
      return tag('mmultiscripts', `${at('m:e')}<mprescripts/>${at('m:sub')}${at('m:sup')}`);
    case 'm:nary': {
      const sign = prop(element, 'm:chr') ?? '∫';
      const place = prop(element, 'm:limLoc') ?? (INTEGRAL.test(sign) ? 'subSup' : 'undOvr');
      const [below, above] = [on(element, 'm:subHide') ? '' : at('m:sub'), on(element, 'm:supHide') ? '' : at('m:sup')];
      const names = place === 'undOvr' ? ['munder', 'mover', 'munderover'] : ['msub', 'msup', 'msubsup'];
      const large = below || above ? tag(names[below && above ? 2 : above ? 1 : 0], mo(sign) + below + above) : mo(sign);
      return large + at('m:e');
    }
    case 'm:d': {
      const [open, close, between] = [prop(element, 'm:begChr') ?? '(', prop(element, 'm:endChr') ?? ')', prop(element, 'm:sepChr') ?? '|'];
      const parts = children(element, 'm:e').map((one) => mrow(one.children));
      return tag('mrow', mo(open, ' fence="true"') + parts.join(mo(between, ' separator="true"')) + mo(close, ' fence="true"'));
    }
    case 'm:m': {
      const aligns = children(child(child(element, 'm:mPr'), 'm:mcs'), 'm:mc').flatMap((one) => {
        const props = child(one, 'm:mcPr');
        return new Array<string>(Math.min(64, Number(child(props, 'm:count')?.attrs['m:val']) || 1)).fill(child(props, 'm:mcJc')?.attrs['m:val'] ?? 'center');
      });
      const rows = children(element, 'm:mr').map((one) => tag('mtr', children(one, 'm:e').map((cell) => tag('mtd', mrow(cell.children))).join('')));
      return tag('mtable', rows.join(''), aligns.some((one) => one !== 'center') ? ` columnalign="${escapeXml(aligns.join(' '))}"` : '');
    }
    case 'm:eqArr': {
      const lines = children(element, 'm:e').map((one) => aligned(one.children));
      const columns = Math.max(1, ...lines.map((one) => one.length));
      const rows = lines.map((one) => tag('mtr', Array.from({ length: columns }, (_, index) => tag('mtd', mrow(one[index] ?? []))).join(''))).join('');
      if (columns === 1) return tag('mtable', rows, ' columnalign="left"');
      const each = (odd: string, even: string, count: number) => Array.from({ length: count }, (_, index) => (index % 2 ? even : odd)).join(' ');
      return tag('mtable', rows, ` columnalign="${each('right', 'left', columns)}" columnspacing="${each('0em', '1em', columns - 1)}"`);
    }
    case 'm:acc': {
      const mark = prop(element, 'm:chr') ?? '\u0302';
      return tag('mover', at('m:e') + mo(ACCENT_SIGNS[mark] ?? (BARS.test(mark) ? '‾' : mark)), ' accent="true"');
    }
    case 'm:bar':
      return prop(element, 'm:pos') === 'top' ? tag('mover', at('m:e') + mo('‾'), ' accent="true"') : tag('munder', at('m:e') + mo('_'));
    case 'm:groupChr':
      return tag(prop(element, 'm:pos') === 'top' ? 'mover' : 'munder', at('m:e') + mo(prop(element, 'm:chr') ?? '⏟'));
    case 'm:limLow':
      return tag('munder', at('m:e') + at('m:lim'));
    case 'm:limUpp':
      return tag('mover', at('m:e') + at('m:lim'));
    case 'm:func':
      return `${at('m:fName')}${tag('mo', '\u2061')}${at('m:e')}`;
    case 'm:phant':
      return child(child(element, 'm:phantPr'), 'm:show') && !on(element, 'm:show') ? tag('mphantom', at('m:e')) : at('m:e');
    case 'm:borderBox': {
      const strikes = [['m:strikeH', 'horizontalstrike'], ['m:strikeV', 'verticalstrike'], ['m:strikeBLTR', 'updiagonalstrike'], ['m:strikeTLBR', 'downdiagonalstrike']].filter(([name]) => on(element, name)).map(([, name]) => name);
      return tag('menclose', at('m:e'), ` notation="${[...(on(element, 'm:hideTop') ? [] : ['box']), ...strikes].join(' ')}"`);
    }
    case 'w:del':
    case 'w:moveFrom':
      return '';
    default:
      // Boxes, inserted text and other wrappers; their properties hold no text.
      return element.name.endsWith('Pr') ? '' : element.children.filter(isElement).map(readPart).join('');
  }
}

/** An `m:oMath` as MathML. */
export function mathFromWord(equation: XElement, display: boolean): string {
  return `<math xmlns="http://www.w3.org/1998/Math/MathML"${display ? ' display="block"' : ''}>${equation.children.filter(isElement).map(readPart).join('')}</math>`;
}

/** The same on one line, for formats without formulas: `(a + b)/2`, with raised and lowered text. */
export function mathAsText(mathml: string): TextNode[] {
  const make = (text: string, marks: Mark[]): TextNode[] => (text ? [{ type: 'text', text, ...(marks.length ? { marks } : {}) }] : []);
  /** `lim ` before an index is `lim`. */
  const trimmed = (parts: TextNode[]) => parts.map((part, index) => (index === parts.length - 1 ? { ...part, text: part.text.trimEnd() } : part));
  const plain = (parts: TextNode[]) => parts.map((part) => part.text).join('');
  const grouped = (parts: TextNode[], marks: Mark[]) => (/^(?:\p{L}\p{M}*|\p{L}+|[\d.,]+)$/u.test(plain(parts)) ? parts : [...make('(', marks), ...parts, ...make(')', marks)]);
  const script = (mark: 'superscript' | 'subscript', node: XElement | undefined, marks: Mark[]): TextNode[] => {
    if (!node || !says(node)) return [];
    // Text has one level: an exponent in an exponent is written with ^.
    if (marks.includes('superscript') || marks.includes('subscript')) return [...make(mark === 'superscript' ? '^' : '_', marks), ...grouped(read(node, marks), marks)];
    return read(node, [...marks, mark]);
  };
  const row = (nodes: XNode[], marks: Mark[]): TextNode[] => {
    const out: TextNode[] = [];
    const add = (node: XElement) => {
      if (['mrow', 'mstyle', 'math'].includes(tagOf(node))) {
        children(node).forEach(add);
        return;
      }
      const sign = tagOf(node) === 'mo' ? says(node) : '';
      const before = plain(out).trimEnd();
      if (sign && /^[=+\-−±∓×÷·∗<>≤≥≠≈≡∼≅∝∈∉⊂⊆⊃⊇∪∩∧∨→←↔⇒⇐⇔↦:]$/u.test(sign) && before && !/[([{⟨⌊⌈|=+\-−±∓×÷·<>≤≥≠≈,]$/u.test(before)) out.push(...make(` ${sign} `, marks));
      else out.push(...(/^[,;]$/.test(sign) ? make(`${sign} `, marks) : read(node, marks)));
    };
    nodes.filter(isElement).forEach(add);
    return out;
  };
  const read = (node: XElement, marks: Mark[]): TextNode[] => {
    const parts = children(node);
    const at = (index: number) => (parts[index] ? read(parts[index], marks) : []);
    switch (tagOf(node)) {
      case 'mi': {
        const name = says(node);
        // sin x, not sinx.
        return make(Array.from(name).length > 1 && !marks.length ? `${name} ` : name, Array.from(name).length === 1 && node.attrs.mathvariant !== 'normal' ? [...marks, 'italic'] : marks);
      }
      case 'mn': case 'mo':
        return make(says(node), marks);
      case 'mtext':
        return make(textContent(node), marks);
      case 'mspace':
        return make(' ', marks);
      case 'mphantom':
        return [];
      case 'mover': {
        const mark = BARS.test(says(parts[1])) ? '\u0304' : ACCENTS[says(parts[1])];
        const [first, ...more] = trimmed(at(0));
        if (mark && first && !more.length && Array.from(first.text).length === 1) return [{ ...first, text: (first.text + mark).normalize('NFC') }];
        return mark ? trimmed(at(0)) : [...trimmed(at(0)), ...script('superscript', parts[1], marks)];
      }
      case 'msup':
        return [...trimmed(at(0)), ...script('superscript', parts[1], marks)];
      case 'msub': case 'munder':
        return [...trimmed(at(0)), ...script('subscript', parts[1], marks), ...(tagOf(node) === 'munder' ? make(' ', marks) : [])];
      case 'msubsup': case 'munderover':
        return [...trimmed(at(0)), ...script('subscript', parts[1], marks), ...script('superscript', parts[2], marks), ...(tagOf(node) === 'munderover' ? make(' ', marks) : [])];
      case 'mmultiscripts':
        return [...script('subscript', parts[2], marks), ...script('superscript', parts[3], marks), ...at(0)];
      case 'mfrac':
        return [...grouped(at(0), marks), ...make(node.attrs.linethickness === '0' ? ' over ' : '/', marks), ...grouped(at(1), marks)];
      case 'msqrt':
        return [...make('√', marks), ...grouped(row(node.children, marks), marks)];
      case 'mroot':
        return [...script('superscript', parts[1], marks), ...make('√', marks), ...grouped(at(0), marks)];
      case 'mtable':
        return parts.flatMap((line, index) => [...make(index ? '; ' : '', marks), ...children(line).flatMap((cell, column) => [...make(column ? ', ' : '', marks), ...row(cell.children, marks)])]);
      default:
        return row(node.children, marks);
    }
  };
  return row(children(parseXml(mathml)), []);
}
