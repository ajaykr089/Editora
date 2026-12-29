/**
 * SVG images, drawn as the vectors they are: sharp at any size, small, and with text that can be selected. Shapes,
 * paths, groups, `use`, transforms, gradients, patterns, clipping, masks, markers, text (along paths too), HTML labels,
 * filters, blending and the usual CSS are drawn. What is not (HTML such as video, or filters on letters whose outlines
 * are not at hand) is reported, so the caller can draw the image as pixels instead.
 */

import type { FontSet } from './fonts.js';
import { fromBase64, readImage, type PdfImage } from './image.js';
import { Canvas, FontResources, type Form } from './render.js';
import { name, num, type PdfDict } from './serialize.js';
import { StructElem } from './structure.js';
import type * as Filters from './svg-filter.js';
import type * as Labels from './svg-html.js';
import type * as Steps from './svg-steps.js';
import {
  back, BLEND_MODES, bounds, clamp, cm, declarations, ellipse, grown, hrefOf, IDENTITY, INHERITED, joined, length, matches, moved, multiply, numbers, parseColor, parseCss, parsePath, parseTransform, PROPERTIES,
  reference, viewport, walker, write, type Box, type Command, type Matrix, type Rule, type Style,
} from './svg-parse.js';
import { breakLines, directItems, pushText, type Item, type Line, type RGB, type RunStyle } from './text.js';
import { isElement, parseXml, textOf, type XmlElement } from './xml.js';
import { firstDirection } from './bidi.js';

export { parsePath };
/** Finds a picture inside the drawing. */
export type FindPicture = (src: string) => Promise<PdfImage | undefined>;

export interface SvgImage extends PdfImage {
  /** Features of the drawing that are left out here: `filter`, `foreignObject`, `image`. */
  unsupported: string[];
}

/** More elements than any drawing needs: a few lines of nested `use` can ask for billions. */
const MOST_ELEMENTS = 100_000;
const DEEPEST = 64;
/** Pixels of noise in one drawing. */
const MOST_NOISE = 1_000_000;
/** Pixels worked out for filters in one drawing. */
const MOST_PIXELS = 8_000_000;
/** Tiles of a pattern; of one inside a pattern, a hundredth. */
const MOST_TILES = 100_000;
/** Elements that draw nothing where they stand. */
const SILENT = new Set(['defs', 'style', 'title', 'desc', 'metadata', 'symbol', 'clipPath', 'mask', 'marker', 'pattern', 'filter', 'linearGradient', 'radialGradient', 'script', 'animate', 'animateTransform', 'animateMotion', 'set', 'view', 'cursor', 'font', 'font-face']);

interface State {
  style: Style;
  path: XmlElement[];
  opacity: number;
}

/** A piece of text in its place: its start, on the baseline. */
interface Placed {
  state: State;
  line: Line | undefined;
  x: number;
  y: number;
  width: number;
  size: number;
  spacing: number;
  ascent: number;
  descent: number;
  color: RGB;
  opacity: number;
  /** For letters along a path, and turned ones. */
  angle?: number;
}

/** What paints a stroke or text that is not in one colour: it fills all of the area. */
interface Paint {
  fill(): void;
  /** Lets through what a fading gradient leaves. */
  soft?: Form;
}

class Drawing {
  private ids = new Map<string, XmlElement>();
  private rules: Rule[] = [];
  readonly images = new Map<string, PdfImage>();
  readonly unsupported = new Set<string>();
  private left = MOST_ELEMENTS;
  /** Masks and patterns being drawn: one that uses itself draws nothing. */
  private busy = new Set<XmlElement>();
  /** Filters around what is drawn now. Each blur is dozens of copies, so blurs in blurs in blurs would take readers for ever. */
  private filtering = 0;
  private filters?: typeof Filters;
  /** For filters that need the pixels of what they change. */
  private steps?: typeof Steps;
  /** Drawing only to find out what cannot be drawn. */
  private trying = false;
  /** How much larger things are drawn here than at the root. */
  private zoom = 1;
  private labels?: typeof Labels;
  /** Pixels to a unit, where there is no way around them. */
  private density = { scale: 1, left: 0 };
  /** The same for the pixels of drawings, and how many pixels of a screen there are to a unit. */
  private canvasOf = { scale: 1, css: 1, room: { left: 0 } };
  /** What colour filters make of the colours. */
  private recolor: (color: RGB) => RGB = (color) => color;
  readonly owner = new StructElem('Span', null);
  readonly box: number[];
  readonly width: number;
  readonly height: number;
  private readonly room: Box;

  constructor(readonly root: XmlElement, readonly fonts: FontSet) {
    const visit = (element: XmlElement) => {
      if (element.attrs.id && !this.ids.has(element.attrs.id)) this.ids.set(element.attrs.id, element);
      if (element.tag === 'style') this.rules.push(...parseCss(textOf(element)));
      element.children.filter(isElement).forEach(visit);
    };
    visit(root);
    this.rules.sort((a, b) => a.weight - b.weight);
    const viewBox = numbers(root.attrs.viewBox);
    const good = viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0;
    const given = (key: 'width' | 'height') => (/%\s*$/.test(root.attrs[key] ?? '') ? undefined : length(root.attrs[key], 0) || undefined);
    const [width, height] = [given('width'), given('height')];
    // One side alone keeps the shape of the drawing; without any, 300 by 150 is the web's default.
    this.width = width ?? (good ? (height ? (height * viewBox[2]) / viewBox[3] : viewBox[2]) : 300);
    this.height = height ?? (good ? (width ? (width * viewBox[3]) / viewBox[2] : viewBox[3]) : 150);
    this.box = good ? viewBox : [0, 0, this.width, this.height];
    // Larger than anything drawn: groups are cut by what is around them.
    const far = 20 * Math.max(500, ...this.box.map(Math.abs));
    this.room = [-far, -far, far, far];
  }

  /** Look for what cannot be drawn, and read the pictures inside the drawing. */
  async prepare(find: FindPicture): Promise<void> {
    const pictures: string[] = [];
    // Few drawings have filters or labels made of HTML, so what draws those is loaded when one does.
    const all: XmlElement[] = [this.root];
    for (const element of all) for (const child of element.children) if (isElement(child)) all.push(child);
    const styles = [...this.rules.map((rule) => rule.style), ...all.map((element) => ({ ...element.attrs, ...declarations(element.attrs.style ?? '') }) as Style)];
    if (styles.some((style) => (style.filter ?? 'none') !== 'none')) this.filters = await import('./svg-filter.js');
    if (all.some((element) => element.tag === 'foreignObject')) this.labels = await import('./svg-html.js');
    const check = (style: Style, picture = false) => {
      if (this.filters && style.filter && this.filters.needsPixels(style.filter, picture, (id) => this.ids.get(id))) pixels = true;
    };
    let pixels = false;
    const visit = (element: XmlElement) => {
      if (element.tag === 'foreignObject') {
        if (!this.labels!.isPlainHtml(element)) this.unsupported.add('foreignObject');
        pictures.push(...this.labels!.picturesIn(element));
        return;
      }
      check({ ...element.attrs, ...declarations(element.attrs.style ?? '') }, hasPicture(element));
      if (element.tag === 'image' || (element.tag === 'feImage' && !hrefOf(element)?.startsWith('#'))) pictures.push(hrefOf(element) ?? '');
      (element.tag === 'switch' ? this.choose(element) : element.children.filter(isElement)).forEach(visit);
    };
    visit(this.root);
    for (const { style } of this.rules) check(style, hasPicture(this.root));
    for (const src of new Set(pictures)) {
      const image = await find(src).catch(() => undefined);
      if (image) this.images.set(src, image);
      else this.unsupported.add('image');
    }
    if (!pixels) return;
    this.steps = await import('./svg-steps.js');
    const allOf = (images: Iterable<PdfImage>): PdfImage[] => Array.from(images).flatMap((image) => [image, ...allOf(image.pictures ?? [])]);
    for (const image of new Set(allOf(this.images.values()))) await this.steps.readPixels(image);
    // Whether everything has pixels shows when it is drawn: once for nothing, without working any out.
    this.trying = true;
    this.draw(new Canvas(0, 1000, new FontResources()), 0, 0, this.width, this.height);
    this.trying = false;
  }

  /** Of a switch, the last one is what every viewer can show; HTML only when there is nothing else. */
  private choose(element: XmlElement): XmlElement[] {
    const all = element.children.filter(isElement);
    return (all.some((child) => child.tag !== 'foreignObject') ? all.filter((child) => child.tag !== 'foreignObject') : all).slice(-1);
  }

  draw(canvas: Canvas, x: number, top: number, width: number, height: number): void {
    this.left = MOST_ELEMENTS;
    const unit = width / (this.box[2] || 1);
    this.density = { scale: this.trying ? 0.001 : Math.max(1, 1.5 * unit), left: MOST_NOISE };
    this.canvasOf = { scale: 3 * unit, css: unit / 0.75, room: { left: MOST_PIXELS } };
    this.zoom = 1;
    const state: State = { style: {}, path: [], opacity: 1 };
    // From here on, positions are the drawing's own, counted from its top left corner.
    canvas.raw(`q ${num(x)} ${num(canvas.height - top - height)} ${num(width)} ${num(height)} re W n`);
    canvas.raw(cm([1, 0, 0, -1, x, canvas.height - top]));
    canvas.raw(cm(viewport(this.box, width, height, this.root.attrs.preserveAspectRatio)));
    this.children(canvas, this.root, this.enter(this.root, state));
    canvas.raw('Q');
  }

  // ---- style

  /** The state inside an element. `defaults` count less than any style. */
  enter(element: XmlElement, parent: State, defaults?: Style): State {
    const path = [...parent.path, element];
    const own: Style = { ...defaults };
    for (const key of PROPERTIES) if (element.attrs[key] !== undefined) own[key] = element.attrs[key];
    for (const rule of this.rules) if (matches(rule, path)) Object.assign(own, rule.style);
    Object.assign(own, declarations(element.attrs.style ?? ''));
    const style: Style = {};
    for (const [key, value] of Object.entries(parent.style)) if (INHERITED.has(key)) style[key] = value;
    for (const [key, value] of Object.entries(own)) if (value !== 'inherit') style[key] = value;
    // Sizes in em are of the parent's.
    if (own['font-size']) style['font-size'] = String(length(own['font-size'], this.size(parent.style), this.size(parent.style)) ?? this.size(parent.style));
    return { style, path, opacity: parent.opacity * this.share(style.opacity) };
  }

  size(style: Style): number {
    return length(style['font-size'], 16) ?? 16;
  }

  private share(value: string | undefined): number {
    return value === undefined ? 1 : clamp(length(value, 1) ?? 1);
  }

  private across(value: string | undefined, axis: 'x' | 'y' | 'both', size?: number): number {
    const [, , width, height] = this.box;
    return length(value, axis === 'x' ? width : axis === 'y' ? height : Math.sqrt((width * width + height * height) / 2), size) ?? 0;
  }

  // ---- elements

  private children(canvas: Canvas, element: XmlElement, state: State): void {
    for (const child of element.children) if (isElement(child)) this.element(canvas, child, state);
  }

  private element(canvas: Canvas, element: XmlElement, parent: State): void {
    this.left -= 1;
    if (this.left < 0 || parent.path.length > DEEPEST || SILENT.has(element.tag)) return;
    const state = this.enter(element, parent);
    const { style } = state;
    if (style.display === 'none' || state.opacity === 0) return;

    canvas.raw('q');
    const transform = parseTransform(style.transform);
    const zoom = this.zoom;
    if (transform !== IDENTITY) {
      canvas.raw(cm(transform));
      this.zoom *= growth(transform);
    }
    this.clip(canvas, style['clip-path'], () => this.extent(element, state), state);
    if (this.isOne(element, state)) this.asOne(canvas, element, state);
    else this.body(canvas, element, state);
    canvas.raw('Q');
    this.zoom = zoom;
  }

  /** Whether an effect is of the element as a whole, and not of each thing in it. */
  private isOne(element: XmlElement, { style }: State): boolean {
    if ((style.filter ?? 'none') !== 'none' || BLEND_MODES[style['mix-blend-mode']] || this.ids.get(reference(style.mask) ?? '')?.tag === 'mask') return true;
    if (this.share(style.opacity) === 1) return false;
    // Where things overlap, a faded group does not show the ones below.
    if (['g', 'a', 'svg', 'use', 'switch', 'foreignObject'].includes(element.tag)) return element.tag !== 'g' || element.children.filter(isElement).length > 1;
    return (style.stroke ?? 'none') !== 'none' && style.fill !== 'none';
  }

  private asOne(canvas: Canvas, element: XmlElement, state: State): void {
    const { style } = state;
    const filtered = !!style.filter && style.filter !== 'none' && !!this.filters && this.filtering < 2;
    this.filtering += filtered ? 1 : 0;
    let form: Form | undefined = canvas.form(this.room, () => this.body(canvas, element, { ...state, opacity: 1 }));
    this.filtering -= filtered ? 1 : 0;
    const box = this.extent(element, state);
    if (filtered) form = this.filter(canvas, element, form, box, state);
    if (!form) return;
    this.alpha(canvas, state.opacity, state.opacity);
    const mode = BLEND_MODES[style['mix-blend-mode']];
    if (mode) canvas.raw(`/${canvas.state({ BM: name(mode) })} gs`);
    const mask = this.ids.get(reference(style.mask) ?? '');
    if (mask?.tag === 'mask' && !this.busy.has(mask)) canvas.raw(`/${this.mask(canvas, mask, box)} gs`);
    canvas.raw(`/${form.key} Do`);
  }

  /** The place an effect works in: given in the drawing's own units, or in shares of the element's box. */
  private region(attrs: Record<string, string>, own: boolean, box: Box | undefined, spare: [string, string]): Box | undefined {
    if (!own && !box) return undefined;
    const at = (key: 'x' | 'y' | 'width' | 'height', index: 0 | 1) => {
      const value = attrs[key] ?? spare[key === 'x' || key === 'y' ? 0 : 1];
      return own ? this.across(value, index ? 'y' : 'x') : (length(value, 1) ?? 0) * (box![index + 2] - box![index]);
    };
    const [x, y] = [at('x', 0) + (own ? 0 : box![0]), at('y', 1) + (own ? 0 : box![1])];
    return [x, y, x + Math.max(0, at('width', 0)), y + Math.max(0, at('height', 1))];
  }

  private mask(canvas: Canvas, element: XmlElement, box: Box | undefined): string {
    const { attrs } = element;
    const region = this.region(attrs, attrs.maskUnits === 'userSpaceOnUse', box, ['-10%', '120%']) ?? [0, 0, 0, 0];
    const state = this.enter(element, { style: {}, path: [this.root], opacity: 1 });
    this.busy.add(element);
    const form = canvas.form(region, () => {
      if (attrs.maskContentUnits === 'objectBoundingBox' && box) canvas.raw(cm([box[2] - box[0], 0, 0, box[3] - box[1], box[0], box[1]]));
      this.children(canvas, element, { ...state, opacity: 1 });
    });
    this.busy.delete(element);
    return canvas.mask(form, state.style['mask-type'] === 'alpha' ? 'Alpha' : 'Luminosity');
  }

  private filter(canvas: Canvas, element: XmlElement, form: Form, box: Box | undefined, state: State): Form | undefined {
    const { style } = state;
    const value = style.filter;
    const { applyFilter, applyFunctions, Layers, reachOf } = this.filters!;
    // Things drawn larger need more pixels.
    const { density } = this;
    const [before, zoom] = [density.scale, this.zoom];
    density.scale *= Math.max(1, zoom);
    const { steps, trying: dry } = this;
    const tools = steps && { steps, dry, scale: this.canvasOf.scale * zoom, css: this.canvasOf.css * zoom, room: this.canvasOf.room };
    const layers = (region: Box) => new Layers(canvas, region, density, (draw) => this.upright(canvas, draw));
    const outer = this.recolor;
    const source = {
      form,
      // Another colour is best drawn as one. Pictures keep theirs, so with one inside this cannot be done.
      redraw: hasPicture(element) ? undefined : (map: (color: RGB) => RGB) => {
        this.recolor = (color) => map(outer(color));
        const redrawn = canvas.form(this.room, () => this.body(canvas, element, { ...state, opacity: 1 }));
        this.recolor = outer;
        return redrawn;
      },
    };
    const filter = this.ids.get(reference(value) ?? '');
    try {
      if (filter?.tag === 'filter') {
        const { attrs } = filter;
        const region = this.region(attrs, attrs.filterUnits === 'userSpaceOnUse', box, ['-10%', '120%']);
        const scale: [number, number] = attrs.primitiveUnits === 'objectBoundingBox' && box ? [box[2] - box[0], box[3] - box[1]] : [1, 1];
        const own = this.enter(filter, { style: { color: style.color ?? '#000' }, path: [this.root], opacity: 1 });
        if (!region || !(region[2] > region[0] && region[3] > region[1])) return undefined;
        const place = { box, picture: (child: XmlElement, area: Box) => this.filterPicture(canvas, child, area, own) };
        return applyFilter(layers(region), source, filter, scale, (child) => this.enter(child, own).style, canvas, place, tools);
      }
      if (!box) return form;
      const width = this.across(style['stroke-width'] ?? '1', 'both', this.size(style));
      return applyFunctions(layers(grown(box, reachOf(value) + 4 * width)), source, value, style.color ?? '#000', canvas, tools);
    } catch (error) {
      if (!steps || !(error instanceof steps.PaintError)) throw error;
      this.unsupported.add('filter');
      return form;
    } finally {
      density.scale = before;
    }
  }

  /** What an `feImage` shows: an element of the drawing where it is, or a picture fitted into the area. */
  private filterPicture(canvas: Canvas, element: XmlElement, area: Box, state: State): Form | undefined {
    const href = hrefOf(element) ?? '';
    const target = href.startsWith('#') ? this.ids.get(href.slice(1)) : undefined;
    if (target) {
      if (this.busy.has(target)) return undefined;
      this.busy.add(target);
      const form = canvas.form(this.room, () => this.element(canvas, target, state));
      this.busy.delete(target);
      return form;
    }
    const image = this.images.get(href);
    const [width, height] = [area[2] - area[0], area[3] - area[1]];
    if (!image || !(width > 0 && height > 0)) return undefined;
    const fit = viewport([0, 0, image.width, image.height], width, height, element.attrs.preserveAspectRatio);
    return canvas.form(area, () => this.upright(canvas, () => canvas.image(image, area[0] + fit[4], area[1] + fit[5], image.width * fit[0], image.height * fit[3])));
  }

  /** The box around what an element draws, without the width of its lines. */
  private extent(element: XmlElement, state: State): Box | undefined {
    this.left -= 1;
    if (this.left < 0 || state.path.length > DEEPEST) return undefined;
    const { attrs } = element;
    const at = (key: string, axis: 'x' | 'y') => this.across(attrs[key], axis, this.size(state.style));
    const outline = this.outline(element, state);
    if (outline) return bounds(outline);
    const within = (child: XmlElement): Box | undefined => {
      if (SILENT.has(child.tag)) return undefined;
      const inner = this.enter(child, state);
      if (inner.style.display === 'none') return undefined;
      const box = this.extent(child, inner);
      const matrix = parseTransform(inner.style.transform);
      return box && matrix !== IDENTITY ? moved(box, matrix) : box;
    };
    if (element.tag === 'text') return this.place(element, state).reduce<Box | undefined>((all, piece) => joined(all, extentOf(piece)), undefined);
    if (['image', 'foreignObject', 'svg'].includes(element.tag)) {
      const image = this.images.get(hrefOf(element) ?? '');
      const width = attrs.width ? at('width', 'x') : image ? image.width / 0.75 : this.box[2];
      const height = attrs.height ? at('height', 'y') : image ? image.height / 0.75 : this.box[3];
      return [at('x', 'x'), at('y', 'y'), at('x', 'x') + width, at('y', 'y') + height];
    }
    if (element.tag === 'use') {
      const target = this.ids.get((hrefOf(element) ?? '').replace(/^#/, ''));
      if (!target || state.path.includes(target)) return undefined;
      const [x, y] = [at('x', 'x'), at('y', 'y')];
      if (target.tag === 'symbol' || target.tag === 'svg') return [x, y, x + (length(attrs.width ?? target.attrs.width, this.box[2]) ?? this.box[2]), y + (length(attrs.height ?? target.attrs.height, this.box[3]) ?? this.box[3])];
      const box = within(target);
      return box && moved(box, [1, 0, 0, 1, x, y]);
    }
    return (element.tag === 'switch' ? this.choose(element) : element.children.filter(isElement)).reduce<Box | undefined>((all, child) => joined(all, within(child)), undefined);
  }

  /** What an element draws, in its own coordinates. */
  private body(canvas: Canvas, element: XmlElement, state: State): void {
    const { attrs } = element;
    const { style } = state;
    const at = (key: string, axis: 'x' | 'y' | 'both') => this.across(attrs[key], axis, this.size(style));
    const shown = style.visibility !== 'hidden';
    const outline = this.outline(element, state);
    if (outline) {
      if (shown) this.paint(canvas, outline, state);
      if (shown) this.markers(canvas, outline, state);
    } else if (element.tag === 'text') {
      if (shown) this.text(canvas, element, state);
    } else if (element.tag === 'image') {
      const image = this.images.get(hrefOf(element) ?? '');
      const width = attrs.width ? at('width', 'x') : (image?.width ?? 0) / 0.75;
      const height = attrs.height ? at('height', 'y') : (image?.height ?? 0) / 0.75;
      if (image && shown && width > 0 && height > 0) {
        const fit = viewport([0, 0, image.width, image.height], width, height, attrs.preserveAspectRatio);
        const [w, h] = [image.width * fit[0], image.height * fit[3]];
        canvas.raw(`${num(at('x', 'x'))} ${num(at('y', 'y'))} ${num(width)} ${num(height)} re W n`);
        this.alpha(canvas, state.opacity, state.opacity);
        const draw = () => this.upright(canvas, () => canvas.image(image, at('x', 'x') + fit[4], at('y', 'y') + fit[5], w, h));
        // A drawing in the drawing sets its own opacity, so it is faded as one.
        if (image.draw && state.opacity < 1) canvas.raw(`/${canvas.form(this.room, draw).key} Do`);
        else draw();
      }
    } else if (element.tag === 'foreignObject') {
      if (!shown) return;
      const draw = () => new this.labels!.Html<State>(canvas, this).draw(element, state, at('x', 'x'), at('y', 'y'), at('width', 'x'), at('height', 'y'));
      this.alpha(canvas, state.opacity, state.opacity);
      if (state.opacity < 1) canvas.raw(`/${canvas.form(this.room, draw).key} Do`);
      else draw();
    } else if (element.tag === 'use') this.use(canvas, element, state);
    else if (element.tag === 'svg') this.nested(canvas, element, state, at('x', 'x'), at('y', 'y'), attrs.width ? at('width', 'x') : this.box[2], attrs.height ? at('height', 'y') : this.box[3]);
    else if (element.tag === 'g' || element.tag === 'a') this.children(canvas, element, state);
    else if (element.tag === 'switch') this.choose(element).forEach((child) => this.element(canvas, child, state));
  }

  private use(canvas: Canvas, element: XmlElement, state: State): void {
    const target = this.ids.get((hrefOf(element) ?? '').replace(/^#/, ''));
    if (!target || state.path.includes(target)) return;
    const { attrs } = element;
    const [x, y] = [this.across(attrs.x, 'x'), this.across(attrs.y, 'y')];
    if (target.tag !== 'symbol' && target.tag !== 'svg') {
      canvas.raw(cm([1, 0, 0, 1, x, y]));
      this.element(canvas, target, state);
      return;
    }
    const size = (key: 'width' | 'height', whole: number) => length(attrs[key] ?? target.attrs[key], whole) ?? whole;
    this.nested(canvas, target, this.enter(target, state), x, y, size('width', this.box[2]), size('height', this.box[3]));
  }

  private nested(canvas: Canvas, element: XmlElement, state: State, x: number, y: number, width: number, height: number): void {
    if (!(width > 0 && height > 0)) return;
    const viewBox = numbers(element.attrs.viewBox);
    if (state.style.overflow !== 'visible') canvas.raw(`${num(x)} ${num(y)} ${num(width)} ${num(height)} re W n`);
    canvas.raw(cm([1, 0, 0, 1, x, y]));
    const zoom = this.zoom;
    if (viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0) {
      const fit = viewport(viewBox, width, height, element.attrs.preserveAspectRatio);
      canvas.raw(cm(fit));
      this.zoom *= growth(fit);
    }
    this.children(canvas, element, state);
    this.zoom = zoom;
  }

  /** The outline of a shape; undefined for elements that are not one. */
  private outline(element: XmlElement, state: State): Command[] | undefined {
    const { attrs } = element;
    const at = (key: string, axis: 'x' | 'y' | 'both') => this.across(attrs[key] ?? state.style[key], axis, this.size(state.style));
    switch (element.tag) {
      case 'path':
        return parsePath(attrs.d ?? '');
      case 'rect': {
        const [x, y, width, height] = [at('x', 'x'), at('y', 'y'), at('width', 'x'), at('height', 'y')];
        if (!(width > 0 && height > 0)) return [];
        const given = (key: string) => (attrs[key] ?? state.style[key]) !== undefined && (attrs[key] ?? state.style[key]) !== 'auto';
        const rx = Math.min(width / 2, Math.max(0, given('rx') ? at('rx', 'x') : at('ry', 'y')));
        const ry = Math.min(height / 2, Math.max(0, given('ry') ? at('ry', 'y') : at('rx', 'x')));
        if (!rx || !ry) return [['m', x, y], ['l', x + width, y], ['l', x + width, y + height], ['l', x, y + height], ['h']];
        const corner = (toX: number, toY: number) => `A${rx} ${ry} 0 0 1 ${toX} ${toY}`;
        return parsePath(`M${x + rx} ${y}L${x + width - rx} ${y}${corner(x + width, y + ry)}L${x + width} ${y + height - ry}${corner(x + width - rx, y + height)}L${x + rx} ${y + height}${corner(x, y + height - ry)}L${x} ${y + ry}${corner(x + rx, y)}Z`);
      }
      case 'circle': {
        const r = at('r', 'both');
        return r > 0 ? ellipse(at('cx', 'x'), at('cy', 'y'), r, r) : [];
      }
      case 'ellipse': {
        const [rx, ry] = [at('rx', 'x'), at('ry', 'y')];
        return rx > 0 && ry > 0 ? ellipse(at('cx', 'x'), at('cy', 'y'), rx, ry) : [];
      }
      case 'line':
        return [['m', at('x1', 'x'), at('y1', 'y')], ['l', at('x2', 'x'), at('y2', 'y')]];
      case 'polyline':
      case 'polygon': {
        const points = numbers(attrs.points);
        const out: Command[] = [];
        for (let index = 0; index + 1 < points.length; index += 2) out.push([index ? 'l' : 'm', points[index], points[index + 1]]);
        return element.tag === 'polygon' && out.length ? [...out, ['h']] : out;
      }
      default:
        return undefined;
    }
  }

  // ---- paint

  private alpha(canvas: Canvas, fill: number, stroke: number): void {
    if (fill < 1 || stroke < 1) canvas.raw(`/${canvas.state({ ca: Number(fill.toFixed(3)), CA: Number(stroke.toFixed(3)) })} gs`);
  }

  private paint(canvas: Canvas, outline: Command[], state: State): void {
    if (!outline.length) return;
    const { style } = state;
    const current = style.color ?? '#000';
    const ops = write(outline);
    const even = style['fill-rule'] === 'evenodd' ? '*' : '';
    const fillOpacity = state.opacity * this.share(style['fill-opacity']);
    const strokeOpacity = state.opacity * this.share(style['stroke-opacity']);

    const box = bounds(outline);
    // A line has no inside; some readers would show one all the same, as a hair.
    const flat = !box || box[0] === box[2] || box[1] === box[3] || (outline.length < 3 && outline.every(([op]) => op !== 'c'));
    const fill = flat ? 'none' : style.fill ?? '#000';
    const gradient = this.gradient(canvas, fill, box, box, state);
    const tiles = this.pattern(canvas, fill, box, box, state);
    if (gradient) {
      canvas.raw(`q ${ops} W${even} n`);
      this.alpha(canvas, fillOpacity, fillOpacity);
      if (gradient.soft) canvas.raw(`/${canvas.mask(gradient.soft, 'Luminosity')} gs`);
      if (gradient.matrix !== IDENTITY) canvas.raw(cm(gradient.matrix));
      canvas.raw(`/${canvas.shading(gradient.shading)} sh Q`);
    } else if (tiles) {
      canvas.raw(`q ${ops} W${even} n`);
      this.cover(canvas, tiles, fillOpacity);
      canvas.raw('Q');
    } else {
      const color = fill === 'none' ? undefined : this.color(this.solid(fill), current);
      if (color && color[1] * fillOpacity > 0) {
        canvas.raw('q');
        this.alpha(canvas, fillOpacity * color[1], 1);
        canvas.raw(`${color[0].map(num).join(' ')} rg ${ops} f${even} Q`);
      }
    }

    const stroke = style.stroke ?? 'none';
    const width = style['stroke-width'] === undefined ? 1 : this.across(style['stroke-width'], 'both', this.size(style));
    if (stroke === 'none' || !(width > 0)) return;
    const area = box && grown(box, width * 4);
    const special = this.special(canvas, stroke, box, area, state);
    const color = special ? undefined : this.color(this.solid(stroke), current);
    if (!special && (!color || color[1] * strokeOpacity <= 0)) return;
    const cap = { round: 1, square: 2 }[style['stroke-linecap']] ?? 0;
    const join = { round: 1, bevel: 2 }[style['stroke-linejoin']] ?? 0;
    const dashes = style['stroke-dasharray'] === 'none' ? [] : (style['stroke-dasharray'] ?? '').split(/[\s,]+/).filter(Boolean).map((dash) => this.across(dash, 'both'));
    const dashed = dashes.length > 0 && dashes.every((dash) => dash >= 0) && dashes.some((dash) => dash > 0);
    const line = [
      `${num(width)} w`,
      cap ? `${cap} J` : '',
      join ? `${join} j` : '',
      join ? '' : `${num(Math.max(1, Number(style['stroke-miterlimit']) || 4))} M`,
      dashed ? `[${dashes.map(num).join(' ')}] ${num(Math.max(0, this.across(style['stroke-dashoffset'], 'both')))} d` : '',
      `${ops} S`,
    ].filter(Boolean).join(' ');
    if (special && area) {
      // PDF cannot clip to a line, but it can mask with one.
      const shape = canvas.form(this.room, () => {
        if (special.soft) canvas.raw(`/${canvas.mask(special.soft, 'Luminosity')} gs`);
        canvas.raw(`1 1 1 RG ${line}`);
      });
      canvas.raw(`q ${num(area[0])} ${num(area[1])} ${num(area[2] - area[0])} ${num(area[3] - area[1])} re W n /${canvas.mask(shape, 'Luminosity')} gs`);
      this.cover(canvas, { fill: special.fill }, strokeOpacity, true);
      canvas.raw('Q');
      return;
    }
    canvas.raw('q');
    this.alpha(canvas, 1, strokeOpacity * color![1]);
    canvas.raw(`${color![0].map(num).join(' ')} RG ${line} Q`);
  }

  /** Fill what is clipped now, or `masked`: readers apply masks to groups best. */
  private cover(canvas: Canvas, paint: Paint, opacity: number, masked = false): void {
    this.alpha(canvas, opacity, opacity);
    if (paint.soft) canvas.raw(`/${canvas.mask(paint.soft, 'Luminosity')} gs`);
    // Tiles whose parts cover each other fade as one.
    if (opacity < 1 || masked) canvas.raw(`/${canvas.form(this.room, paint.fill).key} Do`);
    else paint.fill();
  }

  /** What paints lines and text with a gradient or pattern. `box` is of the shape, `area` holds all that is painted. */
  private special(canvas: Canvas, value: string, box: Box | undefined, area: Box | undefined, state: State): Paint | undefined {
    const gradient = this.gradient(canvas, value, box, area, state);
    if (gradient) return { fill: () => canvas.raw(`${cm(gradient.matrix)} /${canvas.shading(gradient.shading)} sh`), soft: gradient.soft };
    return this.pattern(canvas, value, box, area, state);
  }

  color(value: string, current: string): [RGB, number] | undefined {
    const color = parseColor(value, current);
    return color && [this.recolor(color[0]), color[1]];
  }

  /** The attributes of a gradient or pattern: its own, then those of the one it refers to. */
  private attributes(element: XmlElement): Record<string, string> {
    const attrs: Record<string, string> = {};
    for (let next: XmlElement | undefined = element, steps = 0; next && steps < 8; steps += 1) {
      for (const [key, own] of Object.entries(next.attrs)) attrs[key] ??= own;
      next = this.ids.get((hrefOf(next) ?? '').replace(/^#/, ''));
    }
    return attrs;
  }

  /** Tiles, each drawn where it goes: PDF has patterns too, but its viewers do not agree on where they start. */
  private pattern(canvas: Canvas, value: string, box: Box | undefined, area: Box | undefined, state: State): Paint | undefined {
    const element = this.ids.get(reference(value) ?? '');
    if (element?.tag !== 'pattern' || !box || !area || this.busy.has(element)) return undefined;
    const attrs = this.attributes(element);
    const own = attrs.patternUnits === 'userSpaceOnUse';
    const place = this.region(attrs, own, box, ['0', '0']);
    if (!place) return undefined;
    const [width, height] = [place[2] - place[0], place[3] - place[1]];
    if (!(width > 0 && height > 0)) return undefined;
    // What is in the tile may be in the pattern this one refers to.
    let from = element;
    for (let steps = 0; steps < 8 && !from.children.some(isElement); steps += 1) from = this.ids.get((hrefOf(from) ?? '').replace(/^#/, '')) ?? from;
    const viewBox = numbers(attrs.viewBox);
    const matrix = multiply(parseTransform(attrs.patternTransform), [1, 0, 0, 1, place[0], place[1]]);
    if (Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]) < 1e-12) return undefined;
    const corners = [[area[0], area[1]], [area[2], area[1]], [area[0], area[3]], [area[2], area[3]]].map(([x, y]) => back(matrix, x, y));
    const span = (values: number[], size: number) => [Math.floor(Math.min(...values) / size + 1e-6), Math.ceil(Math.max(...values) / size - 1e-6)];
    const [[left, right], [top, bottom]] = [span(corners.map(([x]) => x), width), span(corners.map(([, y]) => y), height)];
    const [columns, rows] = [right - left, bottom - top];
    if (!(columns > 0 && rows > 0) || columns * rows > MOST_TILES / 100 ** this.busy.size) return undefined;
    this.busy.add(element);
    const tile = canvas.form([0, 0, width, height], () => {
      if (viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0) canvas.raw(cm(viewport(viewBox, width, height, attrs.preserveAspectRatio)));
      else if (attrs.patternContentUnits === 'objectBoundingBox') canvas.raw(cm([box[2] - box[0], 0, 0, box[3] - box[1], 0, 0]));
      this.children(canvas, from, { ...this.enter(from, { style: { color: state.style.color ?? '#000' }, path: [this.root], opacity: 1 }), opacity: 1 });
    }, false);
    this.busy.delete(element);
    const line = (form: Form, count: number, step: Matrix) => canvas.raw(new Array<string>(count).fill(`/${form.key} Do`).join(` ${cm(step)} `));
    return {
      fill: () => {
        canvas.raw(cm(multiply(matrix, [1, 0, 0, 1, left * width, top * height])));
        const row = columns === 1 ? tile : canvas.form([0, 0, columns * width, height], () => line(tile, columns, [1, 0, 0, 1, width, 0]), false);
        line(row, rows, [1, 0, 0, 1, 0, height]);
      },
    };
  }

  /** The colour itself, or for a gradient that cannot be drawn there, the one in its middle. */
  private solid(value: string): string {
    const id = reference(value);
    if (!id) return value;
    const target = this.ids.get(id);
    const keep = this.recolor;
    this.recolor = (color) => color;
    const stops = target && this.stops(target);
    this.recolor = keep;
    if (stops?.length) {
      const [r, g, b] = stops[Math.floor(stops.length / 2)].color.map((part) => Math.round(part * 255));
      return `rgb(${r},${g},${b})`;
    }
    // What follows the reference is used when it leads nowhere.
    return value.replace(/^url\([^)]*\)\s*/, '') || 'none';
  }

  private stops(element: XmlElement, seen: XmlElement[] = []): Array<{ offset: number; color: RGB; opacity: number }> {
    const own = element.children.filter(isElement).filter((child) => child.tag === 'stop');
    if (!own.length) {
      const next = this.ids.get((hrefOf(element) ?? '').replace(/^#/, ''));
      return next && !seen.includes(next) ? this.stops(next, [...seen, element]) : [];
    }
    let last = 0;
    return own.map((stop) => {
      const { style } = this.enter(stop, { style: {}, path: [this.root, element], opacity: 1 });
      const [color, opacity] = parseColor(style['stop-color'] ?? '#000', style.color ?? '#000') ?? [[0, 0, 0] as RGB, 1];
      last = Math.max(last, clamp(length(stop.attrs.offset, 1) ?? 0));
      return { offset: last, color: this.recolor(color), opacity: opacity * this.share(style['stop-opacity']) };
    });
  }

  /** The shading of a gradient, and the soft mask for one that fades. `area` is all it has to cover. */
  private gradient(canvas: Canvas, value: string, box: Box | undefined, area: Box | undefined, state: State): { shading: PdfDict; matrix: Matrix; soft?: Form } | undefined {
    const element = this.ids.get(reference(value) ?? '');
    if (!element || !/^(linear|radial)Gradient$/.test(element.tag)) return undefined;
    let stops = this.stops(element);
    if (stops.length < 2 || !box || !area) return undefined;
    const attrs = this.attributes(element);
    const own = attrs.gradientUnits === 'userSpaceOnUse';
    const [width, height] = [box[2] - box[0], box[3] - box[1]];
    if (!own && !(width > 0 && height > 0)) return undefined;
    const at = (key: string, fallback: string, axis: 'x' | 'y' | 'both') => (own ? this.across(attrs[key] ?? fallback, axis, this.size(state.style)) : length(attrs[key] ?? fallback, 1) ?? 0);
    let coords: number[];
    if (element.tag === 'linearGradient') coords = [at('x1', '0%', 'x'), at('y1', '0%', 'y'), at('x2', '100%', 'x'), at('y2', '0%', 'y')];
    else {
      const [cx, cy, r] = [at('cx', '50%', 'x'), at('cy', '50%', 'y'), at('r', '50%', 'both')];
      coords = [attrs.fx === undefined ? cx : at('fx', '50%', 'x'), attrs.fy === undefined ? cy : at('fy', '50%', 'y'), attrs.fr === undefined ? 0 : at('fr', '0%', 'both'), cx, cy, r];
      if (!(r > 0)) return undefined;
    }
    let matrix: Matrix = own ? IDENTITY : [width, 0, 0, height, box[0], box[1]];
    if (attrs.gradientTransform) matrix = multiply(matrix, parseTransform(attrs.gradientTransform));
    if (Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]) < 1e-12) return undefined;
    if (attrs.spreadMethod === 'repeat' || attrs.spreadMethod === 'reflect') ({ coords, stops } = repeated(coords, stops, area, matrix, attrs.spreadMethod === 'reflect'));
    const shade = (space: string, pick: (stop: (typeof stops)[number]) => number[]): PdfDict => ({
      ShadingType: coords.length === 4 ? 2 : 3,
      ColorSpace: name(space),
      Coords: coords,
      Function: stitched(stops.map((stop) => ({ offset: stop.offset, value: pick(stop) }))),
      Extend: [true, true],
    });
    const soft = stops.some((stop) => stop.opacity < 1)
      ? canvas.form(grown(area, 0.01), () => canvas.raw(`${cm(matrix)} /${canvas.shading(shade('DeviceGray', (stop) => [stop.opacity]))} sh`))
      : undefined;
    return { shading: shade('DeviceRGB', (stop) => stop.color), matrix, soft };
  }

  private clip(canvas: Canvas, value: string | undefined, extent: () => Box | undefined, state: State): void {
    const element = this.ids.get(reference(value) ?? '');
    if (element?.tag !== 'clipPath') return;
    const ops: string[] = [];
    let even = false;
    const collect = (parent: XmlElement, matrix: Matrix, depth: number, from: State) => {
      for (const child of parent.children.filter(isElement)) {
        const inner = this.enter(child, from);
        let own = multiply(matrix, parseTransform(inner.style.transform));
        if (child.tag === 'use' && depth < 4) {
          const target = this.ids.get((hrefOf(child) ?? '').replace(/^#/, ''));
          own = multiply(own, [1, 0, 0, 1, this.across(child.attrs.x, 'x'), this.across(child.attrs.y, 'y')]);
          if (target) collect({ tag: 'g', attrs: {}, children: [target] }, own, depth + 1, inner);
          continue;
        }
        const outline = this.outline(child, inner);
        if (!outline?.length) continue;
        if (inner.style['clip-rule'] === 'evenodd') even = true;
        ops.push(write(outline.map(([op, ...at]) => [op, ...at.map((_, index) => (index % 2 ? own[1] * at[index - 1] + own[3] * at[index] + own[5] : own[0] * at[index] + own[2] * at[index + 1] + own[4]))] as Command)));
      }
    };
    const scaled = element.attrs.clipPathUnits === 'objectBoundingBox';
    const box = scaled ? extent() : undefined;
    if (scaled && !box) return;
    collect(element, scaled && box ? [box[2] - box[0], 0, 0, box[3] - box[1], box[0], box[1]] : parseTransform(element.attrs.transform), 0, { ...state, style: {}, path: [this.root, element] });
    // Nothing in the clip path: nothing of the shape is left.
    canvas.raw(ops.length ? `${ops.join(' ')} W${even ? '*' : ''} n` : '0 0 0 0 re W n');
  }

  /** Arrow heads and dots on the ends and corners of lines. */
  private markers(canvas: Canvas, outline: Command[], state: State): void {
    const { style, path } = state;
    if (!['path', 'line', 'polyline', 'polygon'].includes(path[path.length - 1].tag) || path.some((element) => element.tag === 'marker')) return;
    const find = (key: string) => {
      const element = this.ids.get(reference(style[key]) ?? '');
      return element?.tag === 'marker' ? element : undefined;
    };
    const [first, middle, last] = [find('marker-start'), find('marker-mid'), find('marker-end')];
    if (!first && !middle && !last) return;
    // Each corner, with the directions the line comes in and goes out.
    const corners: Array<{ x: number; y: number; in?: number; out?: number }> = [];
    let start = 0;
    for (const [op, ...v] of outline) {
      const before = corners[corners.length - 1];
      const [x, y] = op === 'h' ? [corners[start].x, corners[start].y] : v.slice(-2);
      const angle = (fromX: number, fromY: number, toX: number, toY: number) => (fromX === toX && fromY === toY ? undefined : Math.atan2(toY - fromY, toX - fromX));
      if (op === 'm') {
        start = corners.length;
        corners.push({ x, y });
      } else {
        before.out = op === 'c' ? angle(before.x, before.y, v[0], v[1]) ?? angle(before.x, before.y, v[2], v[3]) ?? angle(before.x, before.y, x, y) : angle(before.x, before.y, x, y);
        corners.push({ x, y, in: op === 'c' ? angle(v[2], v[3], x, y) ?? angle(v[0], v[1], x, y) ?? before.out : before.out });
      }
    }
    corners.forEach((corner, index) => {
      const marker = index === 0 ? first : index === corners.length - 1 ? last : middle;
      if (!marker) return;
      const { attrs } = marker;
      const both = corner.in !== undefined && corner.out !== undefined;
      let turn = both ? Math.atan2(Math.sin(corner.in!) + Math.sin(corner.out!), Math.cos(corner.in!) + Math.cos(corner.out!)) : corner.in ?? corner.out ?? 0;
      if (attrs.orient === 'auto-start-reverse' && index === 0) turn += Math.PI;
      else if (!/^auto/.test(attrs.orient ?? '')) turn = ((parseFloat(attrs.orient ?? '0') || 0) * Math.PI) / 180;
      const stroke = style['stroke-width'] === undefined ? 1 : this.across(style['stroke-width'], 'both');
      const scale = attrs.markerUnits === 'userSpaceOnUse' ? 1 : stroke;
      const [width, height] = [length(attrs.markerWidth, 3) ?? 3, length(attrs.markerHeight, 3) ?? 3];
      const viewBox = numbers(attrs.viewBox);
      const fit = viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0 ? viewport(viewBox, width, height, attrs.preserveAspectRatio) : IDENTITY;
      const [refX, refY] = [length(attrs.refX, 0) ?? 0, length(attrs.refY, 0) ?? 0];
      canvas.raw('q');
      canvas.raw(cm([Math.cos(turn) * scale, Math.sin(turn) * scale, -Math.sin(turn) * scale, Math.cos(turn) * scale, corner.x, corner.y]));
      canvas.raw(cm([1, 0, 0, 1, -(refX * fit[0] + fit[4]), -(refY * fit[3] + fit[5])]));
      if (marker.attrs.overflow !== 'visible') canvas.raw(`0 0 ${num(width)} ${num(height)} re W n`);
      if (fit !== IDENTITY) canvas.raw(cm(fit));
      // Markers take their colours from where they are defined, not from the line.
      this.children(canvas, marker, { ...this.enter(marker, { style: {}, path: [this.root], opacity: state.opacity }), opacity: state.opacity });
      canvas.raw('Q');
    });
  }

  // ---- text

  /** Draw with a canvas that counts from the top of the page, where the drawing's own axes are in force. */
  upright(canvas: Canvas, draw: () => void): void {
    canvas.raw(`q ${cm([1, 0, 0, -1, 0, canvas.height])}`);
    draw();
    canvas.raw('Q');
  }

  font(style: Style): RunStyle['font'] {
    return {
      bold: /^(?:bold(?:er)?|[6-9]\d\d)$/.test(style['font-weight'] ?? ''),
      italic: /italic|oblique/.test(style['font-style'] ?? ''),
      ...this.fonts.like(style['font-family'] ?? ''),
    };
  }

  /** Where the pieces of a text go. */
  private place(element: XmlElement, state: State): Placed[] {
    interface Piece { text: string; state: State; dx: number; dy: number; angle?: number }
    /** Text from one given position to the next is aligned as a whole. */
    const chunks: Array<{ x?: number; y?: number; path?: { along: ReturnType<typeof walker>; from: number }; pieces: Piece[] }> = [{ pieces: [] }];
    let space = true;
    const visit = (node: XmlElement, own: State) => {
      const list = (key: string, axis: 'x' | 'y') => (node.attrs[key]?.trim() ? node.attrs[key].trim().split(/[\s,]+/).map((value) => this.across(value, axis, this.size(own.style))) : []);
      const [xs, ys, dxs, dys] = [list('x', 'x'), list('y', 'y'), list('dx', 'x'), list('dy', 'y')];
      const turns = numbers(node.attrs.rotate);
      // A place for every letter, as tools that turn pages into SVG write them.
      const single = Math.max(xs.length, ys.length, dxs.length, dys.length) > 1 || turns.length > 0;
      if (!single && (xs.length || ys.length)) chunks.push({ x: xs[0], y: ys[0], pieces: [] });
      let [dx = 0, dy = 0] = [dxs[0], dys[0]];
      let index = 0;
      for (const child of node.children) {
        if (isElement(child)) {
          if (!['tspan', 'a', 'textPath'].includes(child.tag)) continue;
          const inner = this.enter(child, own);
          if (inner.style.display === 'none') continue;
          const target = child.tag === 'textPath' ? this.ids.get((hrefOf(child) ?? '').replace(/^#/, '')) : undefined;
          if (child.tag === 'textPath') {
            const outline = target && this.outline(target, this.enter(target, { style: {}, path: [this.root], opacity: 1 }));
            const along = outline && walker(outline);
            if (!along?.total) continue;
            chunks.push({ path: { along, from: length(child.attrs.startOffset, along.total, this.size(inner.style)) ?? 0 }, pieces: [] });
            space = true;
          }
          visit(child, inner);
          if (child.tag === 'textPath') chunks.push({ pieces: [] });
          continue;
        }
        const keep = node.attrs['xml:space'] === 'preserve' || element.attrs['xml:space'] === 'preserve';
        let text = keep ? child.replace(/[\r\n\t]/g, ' ') : child.replace(/\s+/g, ' ');
        if (space && !keep) text = text.trimStart();
        if (!text) continue;
        space = text.endsWith(' ');
        const add = (piece: Omit<Piece, 'state'>) => chunks[chunks.length - 1].pieces.push({ ...piece, state: own });
        if (single) {
          for (const letter of Array.from(text)) {
            if (xs[index] !== undefined || ys[index] !== undefined) chunks.push({ x: xs[index], y: ys[index], pieces: [] });
            const turn = turns[Math.min(index, turns.length - 1)];
            add({ text: letter, dx: dxs[index] ?? 0, dy: dys[index] ?? 0, angle: turn ? (turn * Math.PI) / 180 : undefined });
            index += 1;
          }
        } else add({ text, dx, dy });
        [dx, dy] = [0, 0];
      }
    };
    visit(element, state);

    const measure = (piece: Piece): Omit<Placed, 'x' | 'y'> => {
      const { style } = piece.state;
      const size = this.size(style);
      const font = this.font(style);
      const color = style.fill === 'none' ? undefined : this.color(this.solid(style.fill ?? '#000'), style.color ?? '#000');
      const run: RunStyle = { font, size, rise: 0, lineSize: size, color: color?.[0] ?? [0, 0, 0], owner: this.owner };
      const items: Item[] = [];
      pushText(items, piece.text, run, this.fonts, true);
      const [line] = breakLines(directItems(items, this.fonts, firstDirection(piece.text) === 'rtl'), Infinity, this.fonts, true, false, firstDirection(piece.text) === 'rtl');
      const face = this.fonts.face(font);
      // Lines leave out the spaces at their end, but the next piece starts after them.
      const spacing = length(style['letter-spacing'], 0, size) ?? 0;
      const width = (line?.width ?? 0) + (/ *$/.exec(piece.text)![0].length * face.width(' ') * size) / 1000 + spacing * Array.from(piece.text).length;
      const opacity = piece.state.opacity * this.share(style['fill-opacity']) * (color?.[1] ?? 0);
      return { state: piece.state, line, width, spacing, size, ascent: face.ascent, descent: face.descent, color: run.color, opacity, angle: piece.angle };
    };
    const out: Placed[] = [];
    let [penX, penY] = [0, 0];
    for (const chunk of chunks) {
      if (chunk.x !== undefined) penX = chunk.x;
      if (chunk.y !== undefined) penY = chunk.y;
      const last = chunk.pieces[chunk.pieces.length - 1];
      if (!last) continue;
      if (last.text.endsWith(' ')) last.text = last.text.trimEnd();
      const rtl = firstDirection(chunk.pieces.map((piece) => piece.text).join('')) === 'rtl';
      const pieces = chunk.path ? chunk.pieces.flatMap((piece) => Array.from(piece.text, (letter, index) => ({ ...piece, text: letter, dx: index ? 0 : piece.dx, dy: index ? 0 : piece.dy }))) : chunk.pieces;
      const set = pieces.map((piece) => ({ ...measure(piece), dx: piece.dx, dy: piece.dy }));
      const width = set.reduce((total, piece) => total + piece.dx + piece.width, 0);
      const anchor = chunk.pieces[0].state.style['text-anchor'] ?? 'start';
      // The start of right-to-left text is its right end.
      const back = anchor === 'middle' ? width / 2 : (anchor === 'end') !== rtl ? width : 0;
      let x = (chunk.path ? chunk.path.from : penX) - back;
      let rise = 0;
      for (const { dx, dy, ...piece } of rtl ? set.slice().reverse() : set) {
        x += dx;
        const { style } = piece.state;
        const { ascent, descent } = piece;
        const base = style['dominant-baseline'] ?? style['alignment-baseline'] ?? '';
        const shift = /middle/.test(base) ? 0.26 : /central/.test(base) ? (ascent + descent) / 2000 : /hanging|before-edge|text-top/.test(base) ? (ascent / 1000) * 0.9 : /after-edge|ideographic|text-bottom/.test(base) ? descent / 1000 : 0;
        const raise = style['baseline-shift'] === 'super' ? -0.35 : style['baseline-shift'] === 'sub' ? 0.2 : 0;
        if (chunk.path) {
          rise += dy;
          const middle = x + piece.width / 2;
          // Letters beyond the ends of the path are not shown.
          if (middle >= 0 && middle <= chunk.path.along.total) {
            const { x: atX, y: atY, angle } = chunk.path.along.at(middle);
            const off = rise + (shift + raise) * piece.size;
            const half = piece.width / 2;
            out.push({ ...piece, x: atX - half * Math.cos(angle) - off * Math.sin(angle), y: atY - half * Math.sin(angle) + off * Math.cos(angle), angle: angle + (piece.angle ?? 0) });
          }
        } else {
          penY += dy;
          out.push({ ...piece, x, y: penY + (shift + raise) * piece.size });
        }
        x += piece.width;
      }
      if (!chunk.path) penX = x;
    }
    return out;
  }

  private text(canvas: Canvas, element: XmlElement, state: State): void {
    const placed = this.place(element, state);
    const box = placed.reduce<Box | undefined>((all, piece) => joined(all, extentOf(piece)), undefined);
    for (const piece of placed) {
      const { line, spacing, x, y, size, angle } = piece;
      const { style } = piece.state;
      if (!line?.fragments.length) continue;
      const turn: Matrix = angle ? [Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), x, y] : IDENTITY;
      const [left, base] = angle ? [0, 0] : [x, y];
      const letters = (ink?: { ops: string; mode: 1 | 2 | 7 }) => canvas.text(line.fragments.map((fragment) => ({ ...fragment, x: left + fragment.x, y: base })), ink);
      const write = (ink?: { ops: string; mode: 1 | 2 }) => {
        if (angle) canvas.raw(cm(turn));
        if (spacing) canvas.raw(`${num(spacing)} Tc`);
        this.upright(canvas, () => letters(ink));
      };
      const width = style['stroke-width'] === undefined ? 1 : this.across(style['stroke-width'], 'both', size);
      const stroke = (style.stroke ?? 'none') === 'none' || !(width > 0) ? undefined : this.color(this.solid(style.stroke), style.color ?? '#000');
      const strokeOpacity = piece.state.opacity * this.share(style['stroke-opacity']) * (stroke?.[1] ?? 0);
      const lines = stroke && strokeOpacity > 0 ? `${stroke[0].map(num).join(' ')} RG ${num(width)} w 1 j` : undefined;
      const paint = style.fill && style.fill !== 'none' ? this.special(canvas, style.fill, box, box && grown(box, size), piece.state) : undefined;
      const filled = !!paint || piece.opacity > 0;
      // An outline below the letters (a halo) is only their shape, so the text is not in the file twice.
      const below = lines && filled && (/^\s*stroke/.test(style['paint-order'] ?? '') || !!paint);
      if (below) {
        const shape = canvas.form(this.room, () => write({ ops: `1 1 1 RG ${num(width)} w 1 j`, mode: 1 }));
        const [left, top, right, bottom] = grown(extentOf(piece), width * 2);
        canvas.raw('q');
        this.alpha(canvas, strokeOpacity, 1);
        canvas.raw(`/${canvas.mask(shape, 'Luminosity')} gs ${stroke![0].map(num).join(' ')} rg ${num(left)} ${num(top)} ${num(right - left)} ${num(bottom - top)} re f Q`);
      }
      if (paint) {
        // The letters clip what is painted, and are still there to be selected.
        const matrix = multiply(turn, [1, 0, 0, -1, 0, canvas.height]);
        canvas.raw(`q ${cm(matrix)}`);
        if (spacing) canvas.raw(`${num(spacing)} Tc`);
        letters({ ops: '', mode: 7 });
        const [backX, backY] = back(matrix, 0, 0);
        const [oneX, oneY] = back(matrix, 1, 0);
        const [upX, upY] = back(matrix, 0, 1);
        canvas.raw(cm([oneX - backX, oneY - backY, upX - backX, upY - backY, backX, backY]));
        this.cover(canvas, paint, piece.state.opacity * this.share(style['fill-opacity']));
        canvas.raw('Q');
      }
      else if (filled || lines) {
        canvas.raw('q');
        this.alpha(canvas, filled ? piece.opacity : 1, strokeOpacity || 1);
        const color = `${piece.color.map(num).join(' ')} rg`;
        write(lines && !below ? { ops: `${color} ${lines}`, mode: filled ? 2 : 1 } : undefined);
        canvas.raw('Q');
      }
      const decoration = style['text-decoration'] ?? '';
      if (filled && !angle && /underline|line-through|overline/.test(decoration)) {
        canvas.raw('q');
        this.alpha(canvas, piece.opacity, 1);
        const bar = (from: number) => canvas.raw(`${piece.color.map(num).join(' ')} rg ${num(x)} ${num(from)} ${num(piece.width)} ${num(size * 0.06)} re f`);
        if (/underline/.test(decoration)) bar(y + size * 0.1);
        if (/line-through/.test(decoration)) bar(y - size * 0.28);
        if (/overline/.test(decoration)) bar(y - size * 0.9);
        canvas.raw('Q');
      }
    }
  }
}

/** The box around a piece of text; for turned letters, one that holds them at any angle. */
function extentOf(piece: Placed): Box {
  const [up, down] = [(piece.ascent * piece.size) / 1000, (-piece.descent * piece.size) / 1000];
  if (!piece.angle) return [piece.x, piece.y - up, piece.x + piece.width, piece.y + down];
  return grown([piece.x, piece.y, piece.x, piece.y], Math.max(up, piece.width));
}

/** How much larger a matrix makes things. */
const growth = ([a, b, c, d]: Matrix) => Math.sqrt(Math.abs(a * d - b * c)) || 1;

const hasPicture = (element: XmlElement): boolean => element.tag === 'image' || element.children.some((child) => isElement(child) && hasPicture(child));

type Stop = { offset: number; color: RGB; opacity: number };

/** A gradient that starts again where it ends (or runs back), as one long enough for the area. */
function repeated(coords: number[], stops: Stop[], area: Box, matrix: Matrix, reflect: boolean): { coords: number[]; stops: Stop[] } {
  const corners = [[area[0], area[1]], [area[2], area[1]], [area[0], area[3]], [area[2], area[3]]].map(([x, y]) => back(matrix, x, y));
  let from = 0;
  let to = 1;
  if (coords.length === 4) {
    const [x1, y1, x2, y2] = coords;
    const size = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    if (!size) return { coords, stops };
    const along = corners.map(([x, y]) => ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / size);
    [from, to] = [Math.floor(Math.min(...along)), Math.ceil(Math.max(...along))];
  } else {
    const [fx, fy, , cx, cy, r] = coords;
    const spare = r - Math.hypot(cx - fx, cy - fy);
    if (spare <= 0) return { coords, stops };
    to = Math.ceil(Math.max(...corners.map(([x, y]) => Math.hypot(x - fx, y - fy))) / spare);
  }
  from = Math.max(from, -100);
  to = Math.max(from + 1, Math.min(to, 100));
  const long: Stop[] = [];
  for (let turn = from; turn < to; turn += 1) {
    const one = reflect && turn % 2 ? stops.slice().reverse().map((stop) => ({ ...stop, offset: 1 - stop.offset })) : stops;
    const full = [{ ...one[0], offset: 0 }, ...one, { ...one[one.length - 1], offset: 1 }];
    long.push(...full.map((stop) => ({ ...stop, offset: (turn - from + stop.offset) / (to - from) })));
  }
  const half = coords.length / 2;
  const at = (t: number) => coords.slice(0, half).map((start, index) => start + t * (coords[half + index] - start));
  return { coords: [...at(from), ...at(to)], stops: long };
}

/** A function through the stops of a gradient. */
function stitched(stops: Array<{ offset: number; value: number[] }>): PdfDict {
  const all = stops.slice();
  if (all[0].offset > 0) all.unshift({ ...all[0], offset: 0 });
  if (all[all.length - 1].offset < 1) all.push({ ...all[all.length - 1], offset: 1 });
  // Two stops at one place are a hard edge; PDF wants the edges in rising order.
  const pairs = all.slice(1).map((stop, index) => [all[index], stop] as const).filter(([from, to]) => to.offset - from.offset > 1e-4);
  const between = ([from, to]: (typeof pairs)[number]): PdfDict => ({ FunctionType: 2, Domain: [0, 1], C0: from.value, C1: to.value, N: 1 });
  if (pairs.length === 1) return between(pairs[0]);
  return { FunctionType: 3, Domain: [0, 1], Functions: pairs.map(between), Bounds: pairs.slice(1).map(([from]) => from.offset), Encode: pairs.flatMap(() => [0, 1]) };
}

/** Read an SVG file; undefined when it is not one. `find` gets the pictures it links to; those inside it are read here. */
export async function readSvg(bytes: Uint8Array, fonts: FontSet, find?: FindPicture): Promise<SvgImage | undefined> {
  const root = parseXml(new TextDecoder().decode(bytes));
  if (root?.tag !== 'svg') return undefined;
  const drawing = new Drawing(root, fonts);
  await drawing.prepare(async (src) => {
    const data = /^data:[^,]*;base64,(.*)$/s.exec(src);
    return find ? find(src) : data ? readImage(fromBase64(data[1])) : undefined;
  });
  return {
    width: drawing.width * 0.75,
    height: drawing.height * 0.75,
    orientation: 1,
    unsupported: Array.from(drawing.unsupported),
    pictures: Array.from(drawing.images.values()),
    draw: (canvas, x, top, width, height) => drawing.draw(canvas, x, top, width, height),
    write: () => Promise.reject(new Error('SVG images are drawn on the page')),
  };
}
