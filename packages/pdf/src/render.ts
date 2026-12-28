/**
 * Drawing one page: a content stream of PDF operators, plus the link areas on
 * it. Positions are given from the top of the page, as the layout uses them,
 * and turned into PDF's bottom-up coordinates here. Text is always inside a
 * marked-content sequence with an MCID for its structure element; decorations
 * are marked as artifacts, which screen readers skip.
 */

import type { FontFace } from './fonts.js';
import { orientationMatrix, type PdfImage } from './image.js';
import { name, num, serialize, type Name, type PdfDict, type PdfFile, type Ref } from './serialize.js';
import type { StructElem, StructProps } from './structure.js';
import type { MeasuredSegment, RGB, RunStyle } from './text.js';

interface MaskState {
  SMask: { Type: Name; S: Name; G: (file: PdfFile) => Ref };
}
/** A dictionary, or a soft mask whose form is written with the file. */
type Resource = PdfDict | MaskState;
const hasMask = (entries: Resource): entries is MaskState => 'SMask' in entries;

/** Resource names for fonts and images, shared by all pages so each is written once. */
export class FontResources {
  private names = new Map<FontFace, string>();
  private imageNames = new Map<PdfImage, string>();
  private others = new Map<string, Map<string, Resource>>();

  nameOf(face: FontFace): string {
    face = face.base ?? face;
    let key = this.names.get(face);
    if (!key) this.names.set(face, (key = `F${this.names.size + 1}`));
    return key;
  }

  imageName(image: PdfImage): string {
    let key = this.imageNames.get(image);
    if (!key) this.imageNames.set(image, (key = `Im${this.imageNames.size + 1}`));
    return key;
  }

  resource(category: string, prefix: string, entries: Resource): string {
    const own = this.others.get(category) ?? new Map<string, Resource>();
    this.others.set(category, own);
    // Equal ones share a name; objects still to be written are never equal.
    const same = Array.from(own).find(([, other]) => !hasMask(entries) && !hasMask(other) && serialize(other as PdfDict) === serialize(entries as PdfDict));
    if (same) return same[0];
    const key = `${prefix}${own.size + 1}`;
    own.set(key, entries);
    return key;
  }

  /** Graphics states and shadings, for the resources of the pages. */
  rest(file: PdfFile): PdfDict {
    const out: PdfDict = {};
    for (const [category, own] of this.others) {
      const dict: PdfDict = {};
      for (const [key, entries] of own) dict[key] = file.add(hasMask(entries) ? { SMask: { ...entries.SMask, G: entries.SMask.G(file) } } : entries);
      out[category] = dict;
    }
    return out;
  }

  entries(): Array<[string, FontFace]> {
    return Array.from(this.names, ([face, key]) => [key, face]);
  }

  images(): Array<[string, PdfImage]> {
    return Array.from(this.imageNames, ([image, key]) => [key, image]);
  }
}

export interface LinkArea {
  /** [left, bottom, right, top] in PDF coordinates. */
  rect: [number, number, number, number];
  uri: string;
  /** The structure element of the link text (the Link element, or one inside it). */
  owner: StructElem;
}

export interface TextPiece {
  x: number;
  /** Baseline, from the top of the page. */
  y: number;
  style: RunStyle;
  parts: MeasuredSegment[];
  /** Right-to-left text of this width: the first part is at its right end. */
  rtl?: boolean;
  width?: number;
}

const color = (rgb: RGB, op: 'rg' | 'RG') => `${num(rgb[0])} ${num(rgb[1])} ${num(rgb[2])} ${op}`;

function hex(bytes: string): string {
  let out = '<';
  for (let index = 0; index < bytes.length; index += 1) out += bytes.charCodeAt(index).toString(16).padStart(2, '0');
  return `${out}>`;
}

function showing(bytes: string, says?: string): string {
  if (!bytes) return '';
  return says ? `/Span ${serialize({ ActualText: says })} BDC ${hex(bytes)} Tj EMC` : `${hex(bytes)} Tj`;
}

/** Move, line, curve (two control points and the end) or close. */
export type PathStep = ['m' | 'l', number, number] | ['c', number, number, number, number, number, number] | ['h'];

// Control point distance for drawing a quarter circle with one cubic Bezier.
const KAPPA = 0.5522847498;

export class Canvas {
  private ops: string[] = [];
  readonly links: LinkArea[] = [];
  /** The element of each marked-content sequence, by MCID: this page's row of the parent tree. */
  readonly marks: StructElem[] = [];
  /** Where headings start on this page, for bookmarks and links inside the document. */
  readonly anchors: Array<{ id: string; top: number }> = [];
  private nextMcid = 0;
  /** Inside an artifact (a repeated table header), content is drawn without structure tags. */
  private artifactDepth = 0;

  constructor(readonly page: number, readonly height: number, private fonts: FontResources) {}

  private y(top: number): number {
    return this.height - top;
  }

  /** Content of a structure element. */
  tag(elem: StructElem, props: Pick<StructProps, 'actualText'> | undefined, draw: () => void): void {
    if (this.artifactDepth) {
      draw();
      return;
    }
    const mcid = this.nextMcid;
    this.nextMcid += 1;
    elem.addContent({ page: this.page, mcid });
    this.marks.push(elem);
    const list = serialize({ MCID: mcid, ActualText: props?.actualText });
    this.ops.push(`${serialize(name(elem.type))} ${list} BDC`);
    draw();
    this.ops.push('EMC');
  }

  /** Decoration that is not content (backgrounds, rules, underlines). */
  artifact(draw: () => void, pagination?: 'Header' | 'Footer'): void {
    if (this.artifactDepth) {
      draw();
      return;
    }
    this.artifactDepth += 1;
    this.ops.push(pagination ? `/Artifact <</Type /Pagination/Subtype /${pagination}>> BDC` : '/Artifact BMC');
    draw();
    this.ops.push('EMC');
    this.artifactDepth -= 1;
  }

  /** An image filling the box at x, top (from the top of the page), with its EXIF orientation applied. */
  image(image: PdfImage, x: number, top: number, width: number, height: number): void {
    if (image.draw) {
      image.draw(this, x, top, width, height);
      return;
    }
    const matrix = orientationMatrix(image.orientation, x, this.y(top + height), width, height).map(num).join(' ');
    this.ops.push(`q ${matrix} cm /${this.fonts.imageName(image)} Do Q`);
  }

  /** Operators as they are, for drawings with coordinates of their own. */
  raw(ops: string): void {
    this.ops.push(ops);
  }

  /** The name of a graphics state (opacity, soft mask), written once for the file. */
  state(entries: Resource): string {
    return this.fonts.resource('ExtGState', 'G', entries);
  }

  /** The name of a shading (gradient). */
  shading(entries: Resource): string {
    return this.fonts.resource('Shading', 'S', entries);
  }

  /** Draw inside a clipping rectangle. */
  clip(x: number, top: number, width: number, height: number, draw: () => void): void {
    this.ops.push(`q ${num(x)} ${num(this.y(top + height))} ${num(width)} ${num(height)} re W n`);
    draw();
    this.ops.push('Q');
  }

  text(pieces: TextPiece[]): void {
    const ops = ['BT'];
    let fill = '';
    for (const piece of pieces) {
      const next = color(piece.style.color, 'rg');
      if (next !== fill) ops.push((fill = next));
      let x = piece.x + (piece.rtl ? piece.width ?? 0 : 0);
      for (const part of piece.parts) {
        if (piece.rtl) x -= part.width;
        const shown = part.clusters ? part.face.show!(part.clusters, piece.style.size) : showing(part.face.encode(part.text), part.says);
        if (shown) {
          const fake = part.face.synthetic;
          // Faked italic slants the text; faked bold also strokes the outlines in the text colour.
          const skew = fake?.italic ? 0.2 : 0;
          if (fake?.bold) ops.push(`${color(piece.style.color, 'RG')} ${num(piece.style.size * 0.035)} w 2 Tr`);
          ops.push(`/${this.fonts.nameOf(part.face)} ${num(piece.style.size)} Tf 1 0 ${num(skew)} 1 ${num(x)} ${num(this.y(piece.y))} Tm ${shown}`);
          if (fake?.bold) ops.push('0 Tr');
        }
        if (!piece.rtl) x += part.width;
      }
    }
    ops.push('ET');
    this.ops.push(ops.join('\n'));
  }

  fillRect(x: number, top: number, width: number, height: number, rgb: RGB): void {
    this.ops.push(`${color(rgb, 'rg')} ${num(x)} ${num(this.y(top + height))} ${num(width)} ${num(height)} re f`);
  }

  strokeRect(x: number, top: number, width: number, height: number, rgb: RGB, lineWidth: number): void {
    this.ops.push(`${color(rgb, 'RG')} ${num(lineWidth)} w ${num(x)} ${num(this.y(top + height))} ${num(width)} ${num(height)} re S`);
  }

  /** A line of dots. They keep to one grid across the page, so the dots of lines above each other line up. */
  dots(from: number, to: number, y: number, size: number, step: number, rgb: RGB): void {
    const start = Math.ceil(from / step) * step;
    if (start > to) return;
    this.ops.push(`q ${color(rgb, 'RG')} ${num(size)} w 1 J [0 ${num(step)}] 0 d ${num(start)} ${num(this.y(y))} m ${num(to)} ${num(this.y(y))} l S Q`);
  }

  /** A filled or stroked outline, in points from the left and top of the page. */
  path(steps: PathStep[], rgb: RGB, lineWidth?: number): void {
    const ops = steps.map(([op, ...at]) => [...at.map((value, index) => num(index % 2 ? this.y(value) : value)), op].join(' ')).join(' ');
    this.ops.push(lineWidth === undefined ? `${color(rgb, 'rg')} ${ops} f` : `q ${color(rgb, 'RG')} ${num(lineWidth)} w 1 J 1 j ${ops} S Q`);
  }

  polyline(points: Array<[number, number]>, rgb: RGB, lineWidth: number): void {
    const path = points.map(([x, top], index) => `${num(x)} ${num(this.y(top))} ${index ? 'l' : 'm'}`).join(' ');
    this.ops.push(`${color(rgb, 'RG')} ${num(lineWidth)} w 1 J 1 j ${path} S`);
  }

  circle(cx: number, cy: number, r: number, rgb: RGB, mode: 'fill' | 'stroke', lineWidth = 1): void {
    const y = this.y(cy);
    const k = r * KAPPA;
    const p = (dx: number, dy: number) => `${num(cx + dx)} ${num(y + dy)}`;
    const path = [
      `${p(r, 0)} m`,
      `${p(r, k)} ${p(k, r)} ${p(0, r)} c`,
      `${p(-k, r)} ${p(-r, k)} ${p(-r, 0)} c`,
      `${p(-r, -k)} ${p(-k, -r)} ${p(0, -r)} c`,
      `${p(k, -r)} ${p(r, -k)} ${p(r, 0)} c`,
    ].join(' ');
    this.ops.push(mode === 'fill' ? `${color(rgb, 'rg')} ${path} f` : `${color(rgb, 'RG')} ${num(lineWidth)} w ${path} S`);
  }

  /** A clickable area. Neighbouring areas for the same URL on the same line are joined by the caller. */
  link(x: number, top: number, width: number, height: number, uri: string, owner: StructElem): void {
    // Links in repeated table headers would be a second annotation for the same text.
    if (this.artifactDepth) return;
    this.links.push({ rect: [x, this.y(top + height), x + width, this.y(top)], uri, owner });
  }

  /** A place a link or bookmark can go to (the top of a heading). */
  anchor(id: string, top: number): void {
    if (!this.artifactDepth) this.anchors.push({ id, top });
  }

  /** The content stream. */
  content(): string {
    return this.ops.join('\n');
  }
}
