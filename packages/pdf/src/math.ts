/**
 * Formulas, typeset from MathML the way TeX and browsers do: fractions with a bar, roots, limits above and below sums,
 * matrices, and brackets that grow with what is in them. Letters come from the text fonts; bars, roots and tall brackets
 * are drawn, so no mathematics font is needed.
 */

import type { FontSet, FontStyle } from './fonts.js';
import type { Canvas, PathStep } from './render.js';
import type { StructElem } from './structure.js';
import type { MeasuredSegment, RGB } from './text.js';
import { isElement, parseXml, textOf, type XmlElement } from './xml.js';

/** A piece of a formula: its size around the baseline, and how to draw it with its left end at x. */
export interface MathBox {
  width: number;
  /** Height above the baseline, and depth below it. */
  height: number;
  depth: number;
  draw(canvas: Canvas, x: number, baseline: number): void;
}

type Kind = 'ord' | 'op' | 'bin' | 'rel' | 'open' | 'close' | 'punct';

interface Atom extends MathBox {
  kind: Kind;
  /** Space the source asks for, instead of the usual one. */
  space?: boolean;
}

interface Context {
  size: number;
  /** Fractions and limits at full size (a formula on its own line). */
  display: boolean;
  /** 0 for the formula itself, 1 for exponents, 2 for exponents of exponents. */
  level: number;
  bold?: boolean;
}

export interface MathStyle {
  size: number;
  color: RGB;
  bold?: boolean;
  owner: StructElem;
}

const REL = /^[=<>≤≥≠≈≡∼≃≅≐∝∈∉∋⊂⊆⊄⊃⊇⊢⊨⊥∥∣→←↔⇒⇐⇔⟶⟵⟷⟹⟸⟺↦⟼↑↓≪≫≺≻⪯⪰:]$|^:=$/u;
const BIN = /^[+\-−±∓×÷·⋅∗*∘∙∪∩∧∨⊕⊖⊗⊘⊙∖/⊓⊔⊎†‡]$/u;
const LARGE = /^[∑∏∐⋃⋂⨁⨂⨀⋁⋀⨆∫∬∭∮]$/u;
const INTEGRAL = /^[∫∬∭∮]$/u;
const OPEN = /^[([{⟨⌊⌈⟦]$/u;
const CLOSE = /^[)\]}⟩⌋⌉⟧]$/u;
const FENCES = /^[()[\]{}⟨⟩⌊⌋⌈⌉|∣‖∥⟦⟧/]$/u;
const INVISIBLE = /[\u2061-\u2064\u200b]/g;
const DOUBLE_STRUCK: Record<string, string> = { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' };

/** How far above the baseline fraction bars, plus signs and tall brackets are centred. */
const AXIS = 0.25;
const RULE = 0.045;

const empty: MathBox = { width: 0, height: 0, depth: 0, draw: () => undefined };

/** Space between neighbours, in eighteenths of the size, as TeX has it. */
function spaceBetween(left: Kind, right: Kind, level: number): number {
  if (left === 'op' || right === 'op') {
    if (left === 'open' || right === 'close' || right === 'punct' || (left === 'op' && right === 'open')) return 0;
    if (left === 'rel' || right === 'rel') return level ? 0 : 5;
    return 3;
  }
  if (level) return 0;
  if (left === 'rel' || right === 'rel') return left === right || left === 'open' || right === 'close' || right === 'punct' ? 0 : 5;
  if (left === 'bin' || right === 'bin') return 4;
  return left === 'punct' ? 3 : 0;
}

/** CSS and MathML lengths in points. */
function length(value: string | undefined, size: number): number {
  const match = /^\s*(-?[\d.]+)\s*(em|ex|px|pt|mu|cm|mm|in)?\s*$/.exec(value ?? '');
  if (!match) return 0;
  const unit = { em: size, ex: size * 0.45, px: 0.75, pt: 1, mu: size / 18, cm: 28.35, mm: 2.835, in: 72 }[match[2] ?? 'em'] ?? size;
  return Number(match[1]) * unit;
}

class Typesetter {
  constructor(private fonts: FontSet, private style: MathStyle) {}

  // ---- characters -------------------------------------------------------------------

  private glyphs(text: string, ctx: Context, font: FontStyle = {}): MathBox {
    const { color, owner, bold } = this.style;
    const size = ctx.size;
    const own: FontStyle = { family: 'Times', math: true, ...font, bold: font.bold || ctx.bold || bold };
    const parts: MeasuredSegment[] = this.fonts.shape(text, own).map(({ units, ...segment }) => ({ ...segment, width: (units * size) / 1000 }));
    const width = parts.reduce((total, part) => total + part.width, 0);
    // The fonts' own outlines are not at hand for every font; these are the usual sizes of letters.
    const tall = /[^acegmnopqrsuvwxyz.,:;=\-−+~αγεηικμνοπρςστυχω·⋅∗→←]/u.test(text);
    const deep = /[gjpqyβγζημξρςφχψ()[\]{}|,;Q∫]/u.test(text);
    const run = { font: own, size, rise: 0, lineSize: size, color, owner };
    return {
      width,
      height: size * (tall ? 0.7 : 0.48),
      depth: size * (deep ? 0.22 : 0.01),
      draw: (canvas, x, y) => canvas.text([{ x, y, style: run, parts }]),
    };
  }

  private shifted(box: MathBox, up: number): MathBox {
    return { width: box.width, height: box.height + up, depth: box.depth - up, draw: (canvas, x, y) => box.draw(canvas, x, y - up) };
  }

  private path(steps: (x: number, y: number) => PathStep[], size: Pick<MathBox, 'width' | 'height' | 'depth'>, lineWidth?: number): MathBox {
    const { color } = this.style;
    return { ...size, draw: (canvas, x, y) => canvas.path(steps(x, y), color, lineWidth) };
  }

  /** Boxes on top of each other; `up` is how far each one's baseline is raised. */
  private pile(entries: Array<{ box: MathBox; up: number; x: number }>, width: number): MathBox {
    return {
      width,
      height: Math.max(...entries.map(({ box, up }) => box.height + up)),
      depth: Math.max(...entries.map(({ box, up }) => box.depth - up)),
      draw: (canvas, x, y) => entries.forEach((entry) => entry.box.draw(canvas, x + entry.x, y - entry.up)),
    };
  }

  // ---- rows -------------------------------------------------------------------------

  /** Children side by side. Brackets are sized once the height of what is between them is known. */
  atoms(node: XmlElement, ctx: Context): Atom[] {
    const children = this.flat(node).filter((child) => !/^annotation/.test(child.tag));
    const pending: Array<Atom | { fence: string; kind: Kind }> = [];
    children.forEach((child, index) => {
      const sign = child.tag === 'mo' ? textOf(child).trim() : '';
      if (child.tag === 'mo' && FENCES.test(sign) && child.attrs.stretchy !== 'false' && (child.attrs.fence === 'true' || child.attrs.stretchy === 'true' || OPEN.test(sign) || CLOSE.test(sign))) {
        const kind: Kind = OPEN.test(sign) || child.attrs.form === 'prefix' || (!CLOSE.test(sign) && index === 0) ? 'open' : CLOSE.test(sign) || index === children.length - 1 ? 'close' : 'rel';
        pending.push({ fence: sign, kind });
        return;
      }
      const atom = this.atom(child, ctx);
      if (atom) pending.push(atom);
    });
    const solid = pending.filter((entry): entry is Atom => !('fence' in entry));
    const axis = ctx.size * AXIS;
    const reach = Math.max(ctx.size * 0.45, ...solid.map((box) => Math.max(box.height - axis, box.depth + axis)));
    const out = pending.map((entry): Atom => ('fence' in entry ? { ...this.fence(entry.fence, reach, ctx), kind: entry.kind } : entry));
    // An operator with nothing before it to work on is a sign: -x, (-1), a = -b.
    out.forEach((atom, index) => {
      const before = out[index - 1]?.kind;
      if (atom.kind === 'bin' && (!before || before === 'open' || before === 'rel' || before === 'bin' || before === 'punct' || before === 'op')) out[index] = { ...atom, kind: 'ord' };
    });
    return out;
  }

  /** Groups that only hold others (mrow without brackets, mstyle without a style) are part of the row they are in. */
  private flat(node: XmlElement): XmlElement[] {
    return node.children.filter(isElement).flatMap((child) => {
      const group = child.tag === 'mrow' || child.tag === 'semantics' || child.tag === 'mpadded' || (child.tag === 'mstyle' && child.attrs.displaystyle === undefined && child.attrs.scriptlevel === undefined && child.attrs.mathsize === undefined);
      if (!group || child.attrs.mathcolor) return [child];
      // A row with its own brackets is sized by itself.
      return child.children.some((one) => isElement(one) && one.tag === 'mo' && one.attrs.fence === 'true') ? [child] : this.flat(child);
    });
  }

  join(atoms: Atom[], ctx: Context): MathBox {
    if (!atoms.length) return empty;
    const placed: Array<{ box: MathBox; x: number }> = [];
    let x = 0;
    atoms.forEach((atom, index) => {
      const before = atoms[index - 1];
      if (before && !before.space && !atom.space) x += (spaceBetween(before.kind, atom.kind, ctx.level) * ctx.size) / 18;
      placed.push({ box: atom, x });
      x += atom.width;
    });
    return {
      width: x,
      height: Math.max(...atoms.map((atom) => atom.height)),
      depth: Math.max(...atoms.map((atom) => atom.depth)),
      draw: (canvas, left, y) => placed.forEach((entry) => entry.box.draw(canvas, left + entry.x, y)),
    };
  }

  private row(node: XmlElement | undefined, ctx: Context): MathBox {
    if (!node) return empty;
    if (['mrow', 'math', 'mtd', 'semantics', 'mpadded', 'merror'].includes(node.tag)) return this.join(this.atoms(node, ctx), ctx);
    return this.atom(node, ctx) ?? empty;
  }

  // ---- elements ---------------------------------------------------------------------

  private script(ctx: Context): Context {
    const level = ctx.level + 1;
    return { ...ctx, display: false, level, size: level > 2 ? ctx.size : ctx.size * (level === 1 ? 0.7 : 0.75) };
  }

  private atom(node: XmlElement, ctx: Context): Atom | undefined {
    const hex = /^#([\da-f]{6})$/i.exec(node.attrs.mathcolor ?? '')?.[1];
    if (!hex) return this.plain(node, ctx);
    const outer = this.style;
    this.style = { ...outer, color: [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as RGB };
    const atom = this.plain(node, ctx);
    this.style = outer;
    return atom;
  }

  /** In the colour of what it is in. */
  private plain(node: XmlElement, ctx: Context): Atom | undefined {
    const ord = (box: MathBox): Atom => ({ ...box, kind: 'ord' });
    const parts = node.children.filter(isElement);
    switch (node.tag) {
      case 'mi': {
        const text = textOf(node).replace(INVISIBLE, '').trim();
        if (!text) return undefined;
        const variant = node.attrs.mathvariant ?? '';
        const single = Array.from(text).length === 1;
        if (variant === 'double-struck' && DOUBLE_STRUCK[text]) {
          return ord(this.fonts.shows(DOUBLE_STRUCK[text], { family: 'Times' }) ? this.glyphs(DOUBLE_STRUCK[text], ctx) : this.glyphs(text, ctx, { bold: true }));
        }
        // Single letters are variables, in italics, but not capital Greek ones; longer names are functions.
        const italic = variant ? /italic/.test(variant) : single && /\p{L}/u.test(text) && !/[Α-Ω]/u.test(text);
        const box = this.glyphs(text, ctx, { italic, bold: /bold|double/.test(variant), ...(variant === 'monospace' ? { mono: true } : {}) });
        return { ...box, kind: !single && /^[a-z]+$/i.test(text) && !variant.includes('italic') ? 'op' : 'ord' };
      }
      case 'mn':
        return ord(this.glyphs(textOf(node).trim(), ctx, { bold: /bold/.test(node.attrs.mathvariant ?? '') }));
      case 'mtext':
      case 'ms':
        return ord(this.glyphs(textOf(node).replace(/\s+/g, ' '), ctx, { bold: /bold/.test(node.attrs.mathvariant ?? ''), italic: /italic/.test(node.attrs.mathvariant ?? '') }));
      case 'mo':
        return this.operator(node, ctx);
      case 'mspace': {
        const width = length(node.attrs.width, ctx.size);
        return width ? { ...empty, width, kind: 'ord', space: true } : undefined;
      }
      case 'mphantom':
        return ord({ ...this.join(this.atoms(node, ctx), ctx), draw: () => undefined });
      case 'mfrac':
        return ord(this.fraction(parts, node, ctx));
      case 'msqrt':
        return ord(this.root(this.join(this.atoms(node, ctx), ctx), undefined, ctx));
      case 'mroot':
        return ord(this.root(this.row(parts[0], ctx), this.row(parts[1], { ...this.script(this.script(ctx)) }), ctx));
      case 'msup':
        return this.scripts(parts[0], undefined, parts[1], ctx);
      case 'msub':
        return this.scripts(parts[0], parts[1], undefined, ctx);
      case 'msubsup':
        return this.scripts(parts[0], parts[1], parts[2], ctx);
      case 'munder':
        return this.limits(parts[0], parts[1], undefined, ctx);
      case 'mover':
        return this.limits(parts[0], undefined, parts[1], ctx);
      case 'munderover':
        return this.limits(parts[0], parts[1], parts[2], ctx);
      case 'mtable':
        return ord(this.table(node, ctx));
      case 'menclose':
        return ord(this.enclosed(node, ctx));
      case 'mstyle': {
        const level = Number(node.attrs.scriptlevel ?? ctx.level) || 0;
        const base = ctx.size / [1, 0.7, 0.525][Math.min(ctx.level, 2)];
        const next: Context = { ...ctx, level, size: base * [1, 0.7, 0.525][Math.min(level, 2)], display: node.attrs.displaystyle === undefined ? ctx.display : node.attrs.displaystyle === 'true' };
        const atoms = this.atoms(node, next);
        // A coloured equals sign is still one.
        return atoms.length === 1 ? atoms[0] : ord(this.join(atoms, next));
      }
      case 'annotation':
      case 'annotation-xml':
      case 'none':
      case 'mprescripts':
        return undefined;
      default:
        return ord(this.join(this.atoms(node, ctx), ctx));
    }
  }

  private operator(node: XmlElement, ctx: Context): Atom | undefined {
    const text = textOf(node).replace(INVISIBLE, '').trim();
    if (!text) return undefined;
    if (LARGE.test(text)) {
      const scale = INTEGRAL.test(text) ? (ctx.display ? 1.9 : 1.25) : ctx.display ? 1.5 : 1.05;
      const glyph = this.glyphs(text, { ...ctx, size: ctx.size * scale });
      // Centred on the line fraction bars are on.
      const size = ctx.size * scale;
      const height = size * (INTEGRAL.test(text) ? 0.92 : 0.75);
      const depth = size * (INTEGRAL.test(text) ? 0.11 : 0.11);
      return { ...this.shifted({ ...glyph, height, depth }, ctx.size * AXIS - (height - depth) / 2), kind: 'op' };
    }
    const kind: Kind = /^[,;]$/.test(text) ? 'punct' : OPEN.test(text) ? 'open' : CLOSE.test(text) ? 'close' : REL.test(text) ? 'rel' : BIN.test(text) ? 'bin' : 'ord';
    const sign = { '-': '−', '*': '∗' }[text] ?? text;
    const box = this.glyphs(sign, ctx, { bold: /bold/.test(node.attrs.mathvariant ?? '') });
    // Long names given as operators (lim, max) are set like functions.
    return { ...box, kind: /^[a-z]{2,}/i.test(text) ? 'op' : kind };
  }

  private fraction(parts: XmlElement[], node: XmlElement, ctx: Context): MathBox {
    const inner: Context = ctx.display ? { ...ctx, display: false } : ctx.level ? this.script(ctx) : { ...ctx, size: ctx.size * 0.78 };
    const top = this.row(parts[0], inner);
    const bottom = this.row(parts[1], inner);
    const bar = /^0(?![.\d]*[1-9])/.test(node.attrs.linethickness ?? '') ? 0 : ctx.size * RULE;
    const axis = ctx.size * AXIS;
    const gap = ctx.size * (ctx.display ? 0.2 : 0.11);
    const pad = bar ? ctx.size * 0.1 : 0;
    const width = Math.max(top.width, bottom.width) + pad * 2;
    const pile = this.pile(
      [
        { box: top, up: axis + bar / 2 + gap + top.depth, x: (width - top.width) / 2 },
        { box: bottom, up: axis - bar / 2 - gap - Math.max(bottom.height, inner.size * 0.6), x: (width - bottom.width) / 2 },
      ],
      width,
    );
    const { color } = this.style;
    // A little air on both sides, so a bar does not touch what stands beside it.
    const side = ctx.size * 0.08;
    return {
      width: width + side * 2,
      height: pile.height,
      depth: pile.depth,
      draw(canvas, x, y) {
        pile.draw(canvas, x + side, y);
        if (bar) canvas.fillRect(x + side, y - axis - bar / 2, width, bar, color);
      },
    };
  }

  private root(inner: MathBox, index: MathBox | undefined, ctx: Context): MathBox {
    const { size } = ctx;
    const line = size * RULE;
    const gap = size * (ctx.display ? 0.16 : 0.1);
    const height = Math.max(inner.height, size * 0.55) + gap + line;
    const depth = Math.max(inner.depth, size * 0.05) + size * 0.04;
    const hook = size * 0.55;
    const lead = index ? Math.max(0, index.width - hook * 0.45) : 0;
    const top = height - line / 2;
    const rise = Math.min((height + depth) * 0.55, size * 0.75);
    const sign = this.path(
      (x, y) => [
        ['m', x + hook * 0.05, y + depth - rise * 0.82],
        ['l', x + hook * 0.25, y + depth - rise],
        ['l', x + hook * 0.55, y + depth],
        ['l', x + hook * 0.95, y - top],
        ['l', x + hook + inner.width + size * 0.05, y - top],
      ],
      { width: 0, height: 0, depth: 0 },
      line,
    );
    return {
      width: lead + hook + inner.width + size * 0.1,
      height: Math.max(height + size * 0.05, index ? rise - depth + size * 0.08 + index.height : 0),
      depth,
      draw(canvas, x, y) {
        index?.draw(canvas, x + Math.max(0, hook * 0.45 - index.width), y + depth - rise - size * 0.08);
        sign.draw(canvas, x + lead, y);
        inner.draw(canvas, x + lead + hook, y);
      },
    };
  }

  private scripts(base: XmlElement | undefined, sub: XmlElement | undefined, sup: XmlElement | undefined, ctx: Context): Atom {
    const atom: Atom = (base && this.atom(base, ctx)) ?? { ...empty, kind: 'ord' };
    const inner = this.script(ctx);
    const below = sub && this.row(sub, inner);
    const above = sup && this.row(sup, inner);
    const { size } = ctx;
    const tall = atom.height > size * 0.8 || atom.depth > size * 0.4;
    const integral = !!base && INTEGRAL.test(textOf(base).trim());
    let up = above ? Math.max(size * 0.36, tall ? atom.height - inner.size * 0.35 : 0, above.depth + size * 0.12) : 0;
    let down = below ? Math.max(size * (above ? 0.22 : 0.16), tall ? atom.depth + inner.size * 0.12 : 0, below.height - size * 0.36) : 0;
    // Keep an exponent and an index apart.
    if (above && below) {
      const clear = up - above.depth - (below.height - down);
      if (clear < size * 0.12) {
        const more = (size * 0.12 - clear) / 2;
        up += more;
        down += more;
      }
    }
    // Slanted letters lean towards the exponent, and an integral's index sits under its slope.
    const slant = above && base?.tag === 'mi' ? size * 0.04 : 0;
    const entries = [{ box: atom as MathBox, up: 0, x: 0 }];
    if (above) entries.push({ box: above, up, x: atom.width + slant });
    if (below) entries.push({ box: below, up: -down, x: atom.width - (integral ? atom.width * 0.25 : 0) });
    return { ...this.pile(entries, atom.width + Math.max(above ? above.width + slant : 0, below?.width ?? 0) + size * 0.04), kind: atom.kind };
  }

  private limits(base: XmlElement | undefined, under: XmlElement | undefined, over: XmlElement | undefined, ctx: Context): Atom {
    const atom: Atom = (base && (base.tag === 'mrow' || base.tag === 'mstyle' ? { ...this.row(base, ctx), kind: 'ord' as const } : this.atom(base, ctx))) ?? { ...empty, kind: 'ord' };
    // In running text the limits of a sum stand beside it.
    if (!ctx.display && base?.tag === 'mo' && LARGE.test(textOf(base).trim())) return this.scripts(base, under, over, ctx);
    const inner = this.script(ctx);
    const { size } = ctx;
    const wide = (node: XmlElement | undefined, above: boolean) => (node?.tag === 'mo' ? this.accent(textOf(node).trim(), atom, size, above) : undefined);
    const top = over && (wide(over, true) ?? { box: this.row(over, inner), gap: size * 0.14 });
    const bottom = under && (wide(under, false) ?? { box: this.row(under, inner), gap: size * 0.14 });
    const width = Math.max(atom.width, top?.box.width ?? 0, bottom?.box.width ?? 0);
    const middle = (box: MathBox) => (width - box.width) / 2;
    const entries = [{ box: atom as MathBox, up: 0, x: middle(atom) }];
    if (top) entries.push({ box: top.box, up: atom.height + top.gap + top.box.depth, x: middle(top.box) });
    if (bottom) entries.push({ box: bottom.box, up: -(atom.depth + bottom.gap + bottom.box.height), x: middle(bottom.box) });
    return { ...this.pile(entries, width), kind: atom.kind };
  }

  /** Hats, bars, arrows and braces, drawn over or under something. */
  private accent(sign: string, base: MathBox, size: number, above: boolean): { box: MathBox; gap: number } | undefined {
    const line = size * RULE;
    const gap = size * 0.07;
    const wide = Math.max(base.width, size * 0.3);
    const small = Math.min(Math.max(base.width, size * 0.3), size * 0.42);
    const flat = (steps: (x: number, y: number) => PathStep[], width: number, height: number) => ({ box: this.path(steps, { width, height, depth: 0 }, line), gap });
    switch (sign) {
      case '¯': case 'ˉ': case '‾': case '_': case '―': case '̲': case '̄': case '−':
        return flat((x, y) => [['m', x, y - line], ['l', x + wide, y - line]], wide, line * 2);
      case '^': case 'ˆ': case '̂':
        return flat((x, y) => [['m', x, y], ['l', x + small / 2, y - size * 0.14], ['l', x + small, y]], small, size * 0.15);
      case 'ˇ':
        return flat((x, y) => [['m', x, y - size * 0.14], ['l', x + small / 2, y], ['l', x + small, y - size * 0.14]], small, size * 0.15);
      case '~': case '˜': case '∼': case '̃':
        return flat((x, y) => [['m', x, y - size * 0.02], ['c', x + small * 0.3, y - size * 0.22, x + small * 0.6, y + size * 0.08, x + small, y - size * 0.11]], small, size * 0.14);
      case '→': case '⃗': case '⇀': case '←': case '↔': {
        const width = Math.max(base.width, size * 0.45);
        const head = size * 0.09;
        return flat((x, y) => {
          const at = y - size * 0.1;
          const steps: PathStep[] = [['m', x, at], ['l', x + width, at]];
          if (sign !== '←') steps.push(['m', x + width - head * 1.3, at - head], ['l', x + width, at], ['l', x + width - head * 1.3, at + head]);
          if (sign === '←' || sign === '↔') steps.push(['m', x + head * 1.3, at - head], ['l', x, at], ['l', x + head * 1.3, at + head]);
          return steps;
        }, width, size * 0.2);
      }
      case '˙': case '¨': case '⃛': {
        const count = sign === '˙' ? 1 : sign === '¨' ? 2 : 3;
        const step = size * 0.2;
        const { color } = this.style;
        return { gap, box: { width: step * (count - 1), height: size * 0.12, depth: 0, draw: (canvas, x, y) => { for (let dot = 0; dot < count; dot += 1) canvas.circle(x + dot * step, y - size * 0.05, size * 0.05, color, 'fill'); } } };
      }
      case '⏞': case '⏟': {
        const height = size * 0.2;
        return { gap, box: this.path((x, y) => {
          const near = above ? y : y - height;
          const far = above ? y - height : y;
          const mid = (near + far) / 2;
          const curl = Math.min(size * 0.25, wide / 4);
          return [['m', x, near], ['c', x, mid, x + curl * 0.3, mid, x + curl, mid], ['l', x + wide / 2 - curl, mid], ['c', x + wide / 2 - curl * 0.3, mid, x + wide / 2, mid, x + wide / 2, far], ['c', x + wide / 2, mid, x + wide / 2 + curl * 0.3, mid, x + wide / 2 + curl, mid], ['l', x + wide - curl, mid], ['c', x + wide - curl * 0.3, mid, x + wide, mid, x + wide, near]];
        }, { width: wide, height, depth: 0 }, line) };
      }
      default:
        return undefined;
    }
  }

  /** A bracket reaching `reach` above and below the axis. Ones of ordinary height are the font's. */
  private fence(sign: string, reach: number, ctx: Context): MathBox {
    const { size } = ctx;
    const axis = size * AXIS;
    const char = { '∣': '|', '∥': '‖' }[sign] ?? sign;
    if (reach <= size * 0.56 && /[()[\]{}|/]/.test(char)) return this.glyphs(char, ctx);
    const half = reach + size * 0.04;
    const line = size * 0.055;
    const height = axis + half;
    const depth = half - axis;
    const box = (width: number, steps: (x: number, top: number, bottom: number, middle: number) => PathStep[], thickness = line) =>
      this.path((x, y) => steps(x, y - height, y + depth, y - axis), { width, height, depth }, thickness);
    const right = /[)\]}⟩⌋⌉⟧]/u.test(char);
    /** Mirrors the opening bracket's outline for the closing one. */
    const side = (x: number, width: number) => (dx: number) => (right ? x + width - dx : x + dx);
    const w = size * (/[()]/.test(char) ? Math.min(0.5, 0.32 + half / size / 14) : 0.36);
    switch (char) {
      case '(': case ')':
        return { width: w, height, depth, draw: (canvas, x, y) => {
          const at = side(x, w);
          const top = y - height;
          const bottom = y + depth;
          const mid = y - axis;
          // Thicker in the middle than at its ends.
          canvas.path([['m', at(w * 0.86), top], ['c', at(w * 0.1), top + half * 0.45, at(w * 0.1), bottom - half * 0.45, at(w * 0.86), bottom], ['l', at(w * 0.92), bottom - line * 0.5], ['c', at(w * 0.1 + line * 1.9), mid + half * 0.5, at(w * 0.1 + line * 1.9), mid - half * 0.5, at(w * 0.92), top + line * 0.5], ['h']], this.style.color);
        } };
      case '[': case ']': case '⌊': case '⌋': case '⌈': case '⌉':
        return box(w, (x, top, bottom) => {
          const at = side(x, w);
          const steps: PathStep[] = [];
          if (!/[⌊⌋]/u.test(char)) steps.push(['m', at(w * 0.8), top], ['l', at(w * 0.35), top]);
          else steps.push(['m', at(w * 0.35), top]);
          steps.push(['l', at(w * 0.35), bottom]);
          if (!/[⌈⌉]/u.test(char)) steps.push(['l', at(w * 0.8), bottom]);
          return steps;
        });
      case '{': case '}':
        return box(w * 1.2, (x, top, bottom, middle) => {
          const at = side(x, w * 1.2);
          const stem = w * 0.6;
          const curl = Math.min(size * 0.35, half / 2);
          return [['m', at(w * 1.05), top], ['c', at(stem), top, at(stem), top + curl * 0.4, at(stem), top + curl], ['l', at(stem), middle - curl], ['c', at(stem), middle - curl * 0.4, at(stem), middle, at(w * 0.15), middle], ['c', at(stem), middle, at(stem), middle + curl * 0.4, at(stem), middle + curl], ['l', at(stem), bottom - curl], ['c', at(stem), bottom - curl * 0.4, at(stem), bottom, at(w * 1.05), bottom]];
        });
      case '⟨': case '⟩':
        return box(w, (x, top, bottom, middle) => {
          const at = side(x, w);
          return [['m', at(w * 0.8), top], ['l', at(w * 0.25), middle], ['l', at(w * 0.8), bottom]];
        });
      case '‖':
        return box(size * 0.4, (x, top, bottom) => [['m', x + size * 0.12, top], ['l', x + size * 0.12, bottom], ['m', x + size * 0.28, top], ['l', x + size * 0.28, bottom]]);
      case '/':
        return box(size * 0.5, (x, top, bottom) => [['m', x + size * 0.45, top], ['l', x + size * 0.05, bottom]]);
      case '|':
        return box(size * 0.25, (x, top, bottom) => [['m', x + size * 0.125, top], ['l', x + size * 0.125, bottom]]);
      default:
        return this.glyphs(char, ctx);
    }
  }

  private table(node: XmlElement, ctx: Context): MathBox {
    const inner: Context = { ...ctx, display: node.attrs.displaystyle === 'true' };
    const rows = node.children.filter(isElement).filter((row) => /^m(labeled)?tr$/.test(row.tag)).map((row) => row.children.filter(isElement).filter((cell) => cell.tag === 'mtd').map((cell) => this.row(cell, inner)));
    if (!rows.length) return empty;
    const { size } = ctx;
    const columns = Math.max(...rows.map((row) => row.length));
    const widths = Array.from({ length: columns }, (_, column) => Math.max(0, ...rows.map((row) => row[column]?.width ?? 0)));
    const list = (value: string | undefined) => (value ?? '').trim().split(/\s+/).filter(Boolean);
    const aligns = list(node.attrs.columnalign);
    const spacing = list(node.attrs.columnspacing);
    const lines = list(node.attrs.columnlines);
    const gapAfter = (column: number) => (spacing.length ? length(spacing[Math.min(column, spacing.length - 1)], size) : size * 0.9);
    const lefts: number[] = [];
    let width = 0;
    widths.forEach((own, column) => {
      lefts.push(width);
      width += own + (column < columns - 1 ? gapAfter(column) : 0);
    });
    const least = { height: size * 0.72, depth: size * 0.28 };
    const measures = rows.map((row) => ({ height: Math.max(least.height, ...row.map((cell) => cell.height)), depth: Math.max(least.depth, ...row.map((cell) => cell.depth)) }));
    const gap = size * 0.25;
    const total = measures.reduce((sum, row) => sum + row.height + row.depth, 0) + gap * (rows.length - 1);
    const height = total / 2 + size * AXIS;
    const { color } = this.style;
    const pad = size * 0.08;
    return {
      width: width + pad * 2,
      height,
      depth: total - height,
      draw(canvas, x, y) {
        let top = y - height;
        rows.forEach((row, index) => {
          const baseline = top + measures[index].height;
          row.forEach((cell, column) => {
            const align = aligns.length ? aligns[Math.min(column, aligns.length - 1)] : 'center';
            const spare = widths[column] - cell.width;
            cell.draw(canvas, x + pad + lefts[column] + (align === 'left' ? 0 : align === 'right' ? spare : spare / 2), baseline);
          });
          top = baseline + measures[index].depth + gap;
        });
        for (let column = 0; column < columns - 1; column += 1) {
          const line = lines.length ? lines[Math.min(column, lines.length - 1)] : 'none';
          if (line !== 'none') canvas.fillRect(x + pad + lefts[column] + widths[column] + gapAfter(column) / 2, y - height, size * RULE, total, color);
        }
      },
    };
  }

  private enclosed(node: XmlElement, ctx: Context): MathBox {
    const inner = this.join(this.atoms(node, ctx), ctx);
    const notation = node.attrs.notation ?? 'longdiv';
    const { size } = ctx;
    const boxed = /box|circle/.test(notation);
    const pad = boxed ? size * 0.25 : 0;
    const { color } = this.style;
    const line = size * RULE;
    return {
      width: inner.width + pad * 2,
      height: inner.height + pad,
      depth: inner.depth + pad,
      draw(canvas, x, y) {
        inner.draw(canvas, x + pad, y);
        const [left, right, top, bottom] = [x, x + inner.width + pad * 2, y - inner.height - pad, y + inner.depth + pad];
        if (boxed) canvas.strokeRect(left, top, right - left, bottom - top, color, line);
        if (/updiagonalstrike/.test(notation)) canvas.path([['m', left, bottom], ['l', right, top]], color, line);
        if (/downdiagonalstrike/.test(notation)) canvas.path([['m', left, top], ['l', right, bottom]], color, line);
        if (/horizontalstrike/.test(notation)) canvas.path([['m', left, y - size * AXIS], ['l', right, y - size * AXIS]], color, line);
      },
    };
  }
}

/**
 * A formula in pieces a line may break between, or undefined when it cannot be read. Pieces end after the signs between
 * the parts of the formula (=, +); a piece wider than `room` is made smaller.
 */
export function layoutFormula(mathml: string, fonts: FontSet, style: MathStyle, room: number): MathBox[] | undefined {
  const math = parseXml(mathml);
  if (math?.tag !== 'math') return undefined;
  const display = math.attrs.display === 'block';
  const setter = new Typesetter(fonts, style);
  const ctx: Context = { size: style.size, display, level: 0 };
  const atoms = setter.atoms(math, ctx);
  if (!atoms.length) return undefined;
  const whole = setter.join(atoms, ctx);
  if (whole.width <= room) return [whole];

  const pieces: MathBox[] = [];
  let from = 0;
  let depth = 0;
  atoms.forEach((atom, index) => {
    if (atom.kind === 'open') depth += 1;
    if (atom.kind === 'close') depth -= 1;
    const last = index === atoms.length - 1;
    if (!last && !(depth <= 0 && (atom.kind === 'rel' || atom.kind === 'bin'))) return;
    const piece = setter.join(atoms.slice(from, index + 1), ctx);
    const space = last ? 0 : (spaceBetween(atom.kind, atoms[index + 1].kind, 0) * ctx.size) / 18;
    pieces.push({ ...piece, width: piece.width + space });
    from = index + 1;
  });
  const widest = Math.max(...pieces.map((piece) => piece.width));
  if (widest <= room) return pieces;
  // A matrix or fraction wider than the line: all of the formula gets smaller, so its parts keep matching.
  const scale = room / widest;
  return scale > 0.3 ? layoutFormula(mathml, fonts, { ...style, size: style.size * scale * 0.995 }, room) : undefined;
}

/** Whether a formula is meant for a line of its own. */
export const isDisplay = (mathml: string): boolean => /^\s*<(?:\w+:)?math\b[^>]*\bdisplay\s*=\s*["']block/.test(mathml);

/** A formula in words and signs, for screen readers: x^2, (a + b)/(2c), √(x). */
export function describeFormula(mathml: string): string {
  const grouped = (text: string) => (/^(?:\p{L}\p{M}*|\p{L}+|[\d.,]+)$/u.test(text) ? text : `(${text})`);
  const read = (node: XmlElement | undefined): string => {
    if (!node) return '';
    const parts = node.children.filter(isElement);
    const [a, b, c] = [() => read(parts[0]).trim(), () => read(parts[1]).trim(), () => read(parts[2]).trim()];
    switch (node.tag) {
      case 'mi': {
        const name = textOf(node).replace(INVISIBLE, '').trim();
        return name.length > 1 ? `${name} ` : name;
      }
      case 'mn': case 'mtext': case 'ms':
        return textOf(node).replace(INVISIBLE, '');
      case 'mo': {
        const sign = textOf(node).replace(INVISIBLE, '').trim();
        return REL.test(sign) || BIN.test(sign) ? ` ${sign} ` : sign === ',' ? ', ' : sign;
      }
      case 'mspace': return ' ';
      case 'mfrac': return `${grouped(a())}/${grouped(b())}`;
      case 'msqrt': return `√${grouped(parts.map(read).join('').trim())}`;
      case 'mroot': return `root ${b()} of ${grouped(a())}`;
      case 'msup': case 'mover': return `${a()}^${grouped(b())}`;
      case 'msub': case 'munder': return `${a()}_${grouped(b())} `;
      case 'msubsup': case 'munderover': return `${a()}_${grouped(b())}^${grouped(c())} `;
      case 'mtable': return parts.map(read).join('; ');
      case 'mtr': case 'mlabeledtr': return parts.map((part) => read(part).trim()).join(', ');
      case 'mphantom': case 'annotation': case 'annotation-xml': return '';
      default: return parts.map(read).join('');
    }
  };
  return read(parseXml(mathml)).replace(/\s+/g, ' ').trim();
}
