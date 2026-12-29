/**
 * Drawing one page: a content stream of PDF operators, plus the link areas on
 * it. Positions are given from the top of the page, as the layout uses them,
 * and turned into PDF's bottom-up coordinates here. Text is always inside a
 * marked-content sequence with an MCID for its structure element; decorations
 * are marked as artifacts, which screen readers skip.
 */

import type { Deflate } from './compress.js';
import type { FontFace } from './fonts.js';
import { orientationMatrix, type PdfImage } from './image.js';
import { name, num, serialize, type Name, type PdfDict, type PdfFile, type Ref } from './serialize.js';
import type { StructElem, StructProps } from './structure.js';
import type { MeasuredSegment, RGB, RunStyle } from './text.js';

/**
 * A piece of drawing kept apart, to be painted (`Do`) or used as a mask. `key` is its name among the resources. As a group
 * it is painted as one: its parts cover each other before it fades or blends.
 */
export interface Form {
  key: string;
}
export interface StoredForm extends Form {
  box: number[];
  content: string;
  group: boolean;
  ref?: Ref;
}
/** How much a mask lets through: by the brightness of the drawing, or by how opaque it is. */
export type MaskBy = 'Luminosity' | 'Alpha';

/** Resource names for fonts and images, shared by all pages so each is written once. */
export class FontResources {
  readonly names = new Map<FontFace, string>();
  readonly imageNames = new Map<PdfImage, string>();
  readonly others = new Map<string, Map<string, PdfDict>>();
  readonly forms = new Map<string, StoredForm>();
  readonly masks = new Map<string, { key: string; form: StoredForm; by: MaskBy }>();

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

  /** Equal ones share a name. */
  resource(category: string, prefix: string, entries: PdfDict): string {
    const own = this.others.get(category) ?? new Map<string, PdfDict>();
    this.others.set(category, own);
    const says = serialize(entries);
    const same = Array.from(own).find(([, other]) => serialize(other) === says);
    if (same) return same[0];
    const key = `${prefix}${own.size + 1}`;
    own.set(key, entries);
    return key;
  }

  form(box: number[], content: string, group: boolean): Form {
    const id = JSON.stringify([box, group, content]);
    let form = this.forms.get(id);
    if (!form) this.forms.set(id, (form = { key: `X${this.forms.size + 1}`, box, content, group }));
    return form;
  }

  mask(form: Form, by: MaskBy): string {
    const id = `${form.key} ${by}`;
    let mask = this.masks.get(id);
    if (!mask) this.masks.set(id, (mask = { key: `M${this.masks.size + 1}`, form: form as StoredForm, by }));
    return mask.key;
  }

  /** The same drawing, so many times over, as a transparency group or not. */
  repeat(form: Form, times: number, group: boolean): Form {
    const { box, content } = form as StoredForm;
    return this.form(box, new Array<string>(times).fill(`q\n${content}\nQ`).join('\n'), group);
  }

  /** Whether no part of a form can be on top of another, as it has only one. */
  single(form: Form): boolean {
    return (form as StoredForm).content.match(/(?:^|\s)(?:[fFbBsS]\*?|T[jJ]|sh|Do)(?=\s|$)/g)?.length === 1;
  }

  /** Whether a form may have parts that are half transparent. */
  translucent(form: Form): boolean {
    return /\/\w+ (?:gs|Do|sh)\b/.test((form as StoredForm).content);
  }

  /** Write the forms. They use the resources of the pages, so each may use the others. */
  async writeForms(file: PdfFile, resources: Ref, deflate?: Deflate): Promise<PdfDict> {
    const dict: PdfDict = {};
    for (const form of this.forms.values()) {
      const { box, content } = form;
      const packed = (await deflate?.(content)) ?? null;
      form.ref = file.addStream(
        {
          Type: name('XObject'),
          Subtype: name('Form'),
          Group: form.group ? { S: name('Transparency'), CS: name('DeviceRGB'), I: true } : undefined,
          BBox: box,
          Resources: resources,
          Filter: packed === null ? undefined : name('FlateDecode'),
        },
        packed ?? content,
      );
      dict[form.key] = form.ref;
    }
    return dict;
  }

  /** Graphics states and shadings, for the resources of the pages. */
  rest(file: PdfFile): PdfDict {
    const out: PdfDict = {};
    for (const [category, own] of this.others) {
      const dict: PdfDict = {};
      for (const [key, entries] of own) dict[key] = file.add(entries);
      out[category] = dict;
    }
    if (this.masks.size) {
      const states: PdfDict = { ...(out.ExtGState as PdfDict | undefined) };
      for (const { key, form, by } of this.masks.values()) states[key] = file.add({ SMask: { Type: name('Mask'), S: name(by), G: form.ref! } });
      out.ExtGState = states;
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

  constructor(readonly page: number, readonly height: number, readonly fonts: FontResources) {}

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

  /** What `draw` writes, kept from the page. */
  capture(draw: () => void): string {
    const page = this.ops;
    this.ops = [];
    draw();
    const own = this.ops.join('\n');
    this.ops = page;
    return own;
  }

  /** What `draw` writes, as something to paint as one, or with. It is in the coordinates in force where it is used. */
  form(box: number[], draw: () => void, group = true): Form {
    return this.fonts.form(box, this.capture(draw), group);
  }

  /** The name of the graphics state that lets through what the form says. */
  mask(form: Form, by: MaskBy): string {
    return this.fonts.mask(form, by);
  }

  translucent(form: Form): boolean {
    return this.fonts.translucent(form);
  }

  single(form: Form): boolean {
    return this.fonts.single(form);
  }

  repeat(form: Form, times: number, group: boolean): Form {
    return this.fonts.repeat(form, times, group);
  }

  /** The name of a graphics state (opacity, blending), written once for the file. */
  state(entries: PdfDict): string {
    return this.fonts.resource('ExtGState', 'G', entries);
  }

  /** The name of a shading (gradient). */
  shading(entries: PdfDict): string {
    return this.fonts.resource('Shading', 'S', entries);
  }

  /** Draw inside a clipping rectangle. */
  clip(x: number, top: number, width: number, height: number, draw: () => void): void {
    this.ops.push(`q ${num(x)} ${num(this.y(top + height))} ${num(width)} ${num(height)} re W n`);
    draw();
    this.ops.push('Q');
  }

  /** `ink` is what to paint with in place of the colours: operators, and the drawing mode (1 outlines, 2 does both, 7 clips what follows). */
  text(pieces: TextPiece[], ink?: { ops: string; mode: 1 | 2 | 7 }): void {
    const ops = ['BT', ...(ink ? [ink.ops, `${ink.mode} Tr`] : [])];
    let fill = '';
    for (const piece of pieces) {
      const next = color(piece.style.color, 'rg');
      if (next !== fill && !ink) ops.push((fill = next));
      let x = piece.x + (piece.rtl ? piece.width ?? 0 : 0);
      for (const part of piece.parts) {
        if (piece.rtl) x -= part.width;
        const shown = part.clusters ? part.face.show!(part.clusters, piece.style.size) : showing(part.face.encode(part.text), part.says);
        if (shown) {
          const fake = part.face.synthetic;
          // Faked italic slants the text; faked bold also strokes the outlines in the text colour.
          const skew = fake?.italic ? 0.2 : 0;
          if (fake?.bold && !ink) ops.push(`${color(piece.style.color, 'RG')} ${num(piece.style.size * 0.035)} w 2 Tr`);
          ops.push(`/${this.fonts.nameOf(part.face)} ${num(piece.style.size)} Tf 1 0 ${num(skew)} 1 ${num(x)} ${num(this.y(piece.y))} Tm ${shown}`);
          if (fake?.bold && !ink) ops.push('0 Tr');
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
