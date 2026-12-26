import {
  adoptFigure, adoptFigures, buildFigure, captionOf, captionStyleFor, EMBED_CLASS, FIGURE_SELECTOR, figureOf, getAlign, isGalleryItem, setAlign, setWidth,
} from '../../plugins/media-manager/src/model/figure';
import { insertBlocks } from '../../plugins/media-manager/src/ui/picker/insertMedia';
import { isEmptyParagraph } from '../../plugins/shared/blockPlacement';
import { caretOfDeletion } from './deletion';
import { typeOf } from './crop';
import { untracked } from './commands';
import { commentAround } from './comments';
import { buildAudio, buildFile, buildVideo, bytesOf, FILE, kindOf, mediaIn, paragraphOf, watchUrl } from './media';
import type { AudioValue, FileValue, FromPage, ImageSize, ImageState, ImageUpdate, ImageValue, MediaState, MediaUpdate, NewImage, VideoValue } from '../src/protocol';

/** Where a cropped picture came from: the web editor's name for it, and it goes back to it in the same way. */
const ORIGINAL = 'data-original-src';
/** The editor leaves elements with it out of the HTML it reports. */
const PENDING = 'data-rte-media-pending';
const SHARE: Record<Exclude<ImageSize, 'full'>, number> = { small: 1 / 3, medium: 1 / 2, large: 3 / 4 };
const SMALLEST = 48;
/** How near the side of the screen a finger may start: nearer, Android takes a drag for its Back gesture. */
const EDGE = 64;
/** Without an upload the photo is kept in the document itself: a phone's own size would make that megabytes. */
const EMBEDDED_SIDE = 1600;

interface Pending {
  /** What was picked. */
  item: NewImage;
  figure: HTMLElement;
  progress: number;
  failed: boolean;
  /** The document without what is still uploading, before and after the paragraph was split for it. */
  before: string;
  after: string;
}

/** What is in the document, and another is to take the place of. */
interface Held {
  element: HTMLElement;
  address: string | null;
  progress: number;
  failed: boolean;
}

/** What is next to an element: a block, or the text of the list item or cell that holds both. */
function beside(element: Element, side: 'nextSibling' | 'previousSibling'): Node | null {
  let node = element[side];
  while (node && !(node instanceof Element) && !node.textContent) node = node[side];
  return node;
}

export function checkImageUrl(url: string): void {
  // What the editor keeps when the document is loaded again.
  if (!/^(https?:\/\/|data:image\/(png|jpe?g|gif|webp|avif);)/i.test(url)) throw new Error('A picture needs an https: address, or a data:image one.');
}

/** The HTML without the photos that are on their way, or without one of them. */
const withoutPending = (html: string, id?: string): string => {
  if (!html.includes(PENDING)) return html;
  const template = document.createElement('template');
  template.innerHTML = html;
  template.content.querySelectorAll(id ? `[${PENDING}="${id}"]` : `[${PENDING}]`).forEach((node) => node.remove());
  return template.innerHTML;
};

const loaded = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The picture could not be read.'));
    image.src = url;
  });

async function madeSmaller(url: string): Promise<string> {
  const image = await loaded(url);
  const scale = Math.min(1, EMBEDDED_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const photo = !/^data:image\/(png|webp|gif|avif)/i.test(url);
  // A photo is always drawn again: the file also says where it was taken.
  if (scale === 1 && !photo) return url;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  // A PNG can be see-through, which a JPEG would draw black.
  return photo ? canvas.toDataURL('image/jpeg', 0.82) : canvas.toDataURL('image/png');
}

/** What goes into the document: an address as it is, a photo itself made smaller. */
async function addressOf(source: string | null): Promise<string> {
  if (!source) throw new Error('The picture has no address, and its data was not given.');
  checkImageUrl(source);
  return source.startsWith('data:') ? madeSmaller(source) : source;
}

const addressIn = (element: Element) => element.getAttribute('src') ?? element.getAttribute('href');

/** YouTube's player and a video of one's own can take each other's place. */
const sortOf = (kind: string) => (kind === 'player' ? 'video' : kind);

const isApple = () => document.documentElement.classList.contains('apple');

/** The pictures, videos and files of the document: adding, selecting and changing them, and those that are still being uploaded. */
export class Images {
  private selected: HTMLElement | null = null;
  /** By a finger, not by a deletion beside it. */
  private tapped = false;
  private pending = new Map<string, Pending>();
  private held = new Map<string, Held>();
  private nextEdit = 1;
  private stepping = false;
  private frame = document.createElement('div');
  private handle = document.createElement('div');

  constructor(
    private content: HTMLElement,
    private hooks: {
      post: (message: FromPage) => void;
      changed: () => void;
      record: (before: string) => void;
      /** Who writes, when changes are tracked. */
      author?: string;
      /** Others may be writing in the same document. */
      isShared: () => boolean;
      caret: () => Range | null;
    },
  ) {
    this.frame.className = 'image-frame';
    this.frame.hidden = true;
    this.handle.className = 'image-handle';
    this.frame.append(this.handle);
    document.body.append(this.frame);
    this.handle.addEventListener('pointerdown', this.resize);
    // Pressing one selects it. Left to the browser, it would also open the keyboard.
    content.addEventListener('mousedown', (event) => this.imageAt(event.target) && event.preventDefault());
    content.addEventListener('beforeinput', this.beforeInput, true);
    window.addEventListener('keydown', this.keyDown, true);
    content.addEventListener('input', () => this.tidy());
    content.addEventListener('load', () => this.draw(), true);
    content.addEventListener('paste', this.pasteFile, true);
    window.addEventListener('scroll', () => this.draw(), { passive: true });
    window.addEventListener('resize', () => this.draw());
    // Android shows nothing of a video that stands at its very beginning.
    content.addEventListener(
      'loadedmetadata',
      ({ target }) => {
        const video = target as HTMLVideoElement;
        if (video.localName === 'video' && video.paused && !video.currentTime && !isApple()) video.currentTime = 0.001;
      },
      true,
    );
    // The app lets the page play, as the button for it is outside the page. Nothing in the document starts by itself.
    content.addEventListener(
      'play',
      ({ target }) => {
        if (content.contentEditable === 'true' || !navigator.userActivation?.isActive) (target as HTMLMediaElement).pause();
      },
      true,
    );
    // An iPhone forgets the picture of a video while the app is in the background, and leaves its place empty.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !isApple()) return;
      content.querySelectorAll('video').forEach((video) => video.load());
    });
    adoptFigures(content);
  }

  get uploading(): number {
    return [...this.pending.values(), ...this.held.values()].filter(({ failed }) => !failed).length;
  }

  /** After the document was replaced, or rebuilt by Undo. */
  tidy(): void {
    adoptFigures(this.content);
    // The caption is written from the app's side, where there is room for a keyboard. In the web editor it is not.
    if (!this.hooks.isShared()) this.content.querySelectorAll(`${FIGURE_SELECTOR} > figcaption`).forEach((caption) => caption.setAttribute('contenteditable', 'false'));
    this.content.querySelectorAll<HTMLElement>(`[${PENDING}]`).forEach((figure) => {
      const entry = this.pending.get(figure.getAttribute(PENDING)!);
      if (!entry) figure.remove();
      else if (entry.figure !== figure) {
        // Undo and Redo rebuild the document. The upload goes on in the stand-in that is there now.
        if (this.selected === entry.figure) this.selected = figure;
        entry.figure = figure;
        this.show(entry);
      }
    });
    this.pending.forEach(({ figure }, id) => {
      if (this.stepping || this.content.contains(figure)) return;
      this.pending.delete(id);
      this.hooks.post({ type: 'imageCancelled', id });
    });
    this.held.forEach((entry, id) => {
      if (this.content.contains(entry.element)) return;
      // Undo and Redo rebuild the document: the same picture is another element now.
      const taken = [...this.held.values()].map(({ element }) => element);
      const same = [...this.content.querySelectorAll<HTMLElement>(entry.element.localName)].find((element) => addressIn(element) === entry.address && !taken.includes(element));
      if (same) entry.element = same;
      else if (!this.stepping) this.letGo(id);
    });
    if (this.selected && !this.content.contains(this.selected)) this.selected = null;
    this.draw();
  }

  /** Another document: what was on its way was for the one before. */
  forget(): void {
    [...this.held.keys()].forEach((id) => this.letGo(id));
  }

  /** Undo and Redo go to a document from before or after an upload began. It goes on all the same. */
  throughHistory(step: () => void): void {
    this.stepping = true;
    try {
      step();
    } finally {
      this.stepping = false;
    }
    const lost = [...this.pending.values()].filter(({ figure }) => !this.content.contains(figure));
    if (lost.length) this.place(lost.map(({ figure }) => figure));
    this.tidy();
  }

  /** The element of what is selected that a change is marked on. */
  get block(): HTMLElement | null {
    return this.selected && this.wholeOf(this.selected);
  }

  /** What is selected and can be commented on. A picture of a gallery has to stay right in it for the web editor to find it. */
  get commentable(): HTMLElement | null {
    const { selected } = this;
    return selected && !selected.hasAttribute(PENDING) && !isGalleryItem(selected) ? selected : null;
  }

  /** With its caption, or the paragraph that only holds it. */
  private wholeOf(element: HTMLElement): HTMLElement {
    return figureOf(element) ?? (element.matches(FILE) ? paragraphOf(element) : null) ?? commentAround(element);
  }

  /** What a tap was on. Returns whether it was one of these. */
  tap(target: EventTarget | null): boolean {
    if (this.frame.contains(target as Node)) return true;
    const image = this.imageAt(target);
    this.select(image);
    this.tapped = !!image;
    if (image) this.content.blur();
    return !!image;
  }

  select(element: HTMLElement | null): void {
    if (this.selected === element) return;
    this.selected = element;
    this.draw();
    this.hooks.changed();
  }

  /** The selected video, player, recording or file. */
  media(): MediaState | null {
    const { selected } = this;
    if (!selected) return null;
    const entry = this.pending.get(selected.getAttribute(PENDING) ?? '');
    const kind = entry ? entry.item.kind ?? 'image' : kindOf(selected);
    if (kind === 'image') return null;
    const base = { kind, canMoveUp: !!this.neighbour(-1), canMoveDown: !!this.neighbour(1), replaces: false, bytes: null, description: '', caption: '', align: 'left' as const, size: null };
    if (entry) {
      const { id, name = '', size } = entry.item;
      return { ...base, id, status: entry.failed ? 'failed' : 'uploading', progress: entry.progress, url: null, name, bytes: size ?? null };
    }
    const change = this.heldFor(selected);
    const ready = { ...base, ...this.progressOf(change), replaces: !!change };
    if (kind === 'file') return { ...ready, url: selected.getAttribute('href'), name: selected.textContent?.trim() ?? '', bytes: bytesOf(selected) };
    const src = selected.getAttribute('src') ?? '';
    const figure = figureOf(selected);
    return {
      ...ready,
      url: src.startsWith('data:') ? null : kind === 'player' ? watchUrl(src) : src,
      name: '',
      description: selected.getAttribute(kind === 'player' ? 'title' : 'aria-label') ?? '',
      caption: (figure && captionOf(figure)?.textContent) || '',
      align: getAlign(selected as HTMLVideoElement),
      size: kind === 'audio' ? null : this.sizeOf(selected),
    };
  }

  state(): ImageState | null {
    const { selected } = this;
    if (!selected || this.media()) return null;
    const id = selected.getAttribute(PENDING);
    const pending = id ? this.pending.get(id) : undefined;
    const change = this.heldFor(selected);
    const base = { canMoveUp: !!this.neighbour(-1), canMoveDown: !!this.neighbour(1), replaces: !!change, canComment: !!this.commentable, canCrop: false, canRestore: false };
    if (id && pending) {
      return { ...base, id, status: pending.failed ? 'failed' : 'uploading', progress: pending.progress, url: null, alt: '', caption: '', align: 'left', size: null };
    }
    const image = selected as HTMLImageElement;
    const figure = figureOf(image);
    const src = image.getAttribute('src') ?? '';
    return {
      ...base,
      ...this.progressOf(change),
      canCrop: !change && typeOf(src) !== 'image/gif',
      canRestore: !change && image.hasAttribute(ORIGINAL),
      // The state is sent often: not with a whole photo in it.
      url: src.startsWith('data:') ? null : src,
      alt: image.alt,
      caption: (figure && captionOf(figure)?.textContent) || '',
      align: getAlign(image),
      size: this.sizeOf(image),
    };
  }

  private progressOf(change: [string, Held] | undefined): Pick<ImageState, 'id' | 'status' | 'progress'> {
    return { id: change?.[0] ?? null, status: !change ? 'ready' : change[1].failed ? 'failed' : 'uploading', progress: change?.[1].progress ?? 1 };
  }

  insert({ url, alt, width, align, caption }: ImageValue): void {
    checkImageUrl(url);
    const image = document.createElement('img');
    image.src = url;
    image.alt = alt;
    image.style.height = 'auto';
    if (width && width > 0) {
      image.setAttribute('width', String(Math.round(width)));
      image.style.width = `${Math.round(width)}px`;
    }
    const figure = buildFigure(image, align ?? 'left');
    if (caption) this.writeCaption(figure, caption);
    this.insertBlock(figure);
  }

  insertVideo(value: VideoValue): void {
    this.insertBlock(buildVideo(value));
  }

  insertAudio(value: AudioValue): void {
    this.insertBlock(buildAudio(value));
  }

  insertFile(value: FileValue): void {
    this.insertBlock(buildFile(value));
  }

  private insertBlock(block: HTMLElement): void {
    const before = this.content.innerHTML;
    this.place([block]);
    this.hooks.record(before);
    this.tidy();
    block.scrollIntoView({ block: 'nearest' });
  }

  updateMedia({ url, align, size, caption, description, name }: MediaUpdate): void {
    let { selected } = this;
    if (!selected || selected.hasAttribute(PENDING) || kindOf(selected) === 'image') return;
    const before = this.content.innerHTML;
    const own = this.isOwnAddition(selected);
    if (url !== undefined) this.selected = selected = this.swap(selected, { url, name }, own);
    const kind = kindOf(selected);
    if (kind === 'file') {
      if (name?.trim() && name.trim() !== selected.textContent) {
        selected.textContent = name.trim();
        // Track changes compares letter by letter, with their formatting. The names would be mixed, each piece of them
        // a file of its own: with a title that differs, the link is replaced whole.
        if (selected.title || !own) selected.title = name.trim();
      }
    } else {
      const media = selected as HTMLVideoElement;
      if (align || caption) this.asBlock(media);
      if (align) setAlign(media, align);
      if (size && kind !== 'audio') this.setSize(media, size);
      if (caption !== undefined) {
        const figure = figureOf(media);
        if (figure) this.writeCaption(figure, caption);
      }
      if (description !== undefined) {
        const label = kind === 'player' ? 'title' : 'aria-label';
        if (description.trim()) media.setAttribute(label, description.trim());
        else media.removeAttribute(label);
      }
    }
    if (this.content.innerHTML !== before) this.record(before, own);
    this.tidy();
    this.hooks.changed();
  }

  /** Another video or file takes the place of `element`, with its size, side and caption. Returns the new one. */
  private swap(element: HTMLElement, value: { url: string; name?: string; size?: number; type?: string; width?: number; height?: number }, own: boolean): HTMLElement {
    if (kindOf(element) === 'file') {
      const file = buildFile({ ...value, name: value.name ?? '' }).querySelector<HTMLElement>(FILE)!;
      // See `updateMedia`: the link is replaced whole.
      if (!own) file.title = file.textContent!;
      element.replaceWith(file);
      return file;
    }
    const isAudio = kindOf(element) === 'audio';
    const made = (isAudio ? buildAudio : buildVideo)({ ...value, align: getAlign(element as HTMLVideoElement) });
    const wide = isAudio || this.sizeOf(element) === 'full' ? null : element.getBoundingClientRect().width;
    const figure = this.asBlock(element);
    const media = mediaIn(made)!;
    element.replaceWith(media);
    // The figure stays: it can hold a suggestion. What YouTube's is and a video's is not, or the other way round, changes.
    figure.classList.toggle(EMBED_CLASS, made.classList.contains(EMBED_CLASS));
    if (made.dataset.provider) figure.dataset.provider = made.dataset.provider;
    else delete figure.dataset.provider;
    figure.style.cssText = made.style.cssText;
    if (wide) setWidth(media as HTMLVideoElement, wide);
    return media;
  }

  /** Whether it is the writer's own suggestion, new in the document: it is not yet there to suggest a change of. */
  private isOwnAddition(element: HTMLElement): boolean {
    const mark = element.closest<HTMLElement>('.rte-track-insert, .rte-track-block[data-track-change="block"]');
    if (!mark || !this.content.contains(mark) || mark.dataset.trackAuthor !== this.hooks.author) return false;
    if (mark.matches('.rte-track-insert')) return true;
    // A changed block is marked in the same way. The first one of the change holds what was there before.
    const group = Array.from(this.content.querySelectorAll<HTMLElement>('[data-track-before]')).filter((one) => one.dataset.trackGroup === mark.dataset.trackGroup);
    return !group.some((one) => {
      const template = document.createElement('template');
      template.innerHTML = one.dataset.trackBefore!;
      return Array.from(template.content.querySelectorAll('[src], [href]')).some((was) => addressIn(was) === addressIn(element));
    });
  }

  /** Records a change of something's text or looks: a plain one when it is the writer's `own` addition. */
  private record(before: string, own: boolean): void {
    if (own) untracked(this.content, () => this.hooks.record(before));
    else this.hooks.record(before);
  }

  private setSize(media: HTMLVideoElement, size: ImageSize): void {
    if (size !== 'full') setWidth(media, this.content.clientWidth * SHARE[size]);
    else if (media.tagName === 'IFRAME') setWidth(media, null);
    else {
      // Its shape stays known: without it, a video is a small box until it is loaded.
      const { videoWidth, videoHeight } = media;
      const box = media.getBoundingClientRect();
      const shape = videoWidth && videoHeight ? videoHeight / videoWidth : box.height / box.width;
      const width = videoWidth || Math.max(Number(media.getAttribute('width')) || 0, this.content.clientWidth);
      setWidth(media, null);
      if (!shape) return;
      media.setAttribute('width', String(Math.round(width)));
      media.setAttribute('height', String(Math.round(width * shape)));
      media.style.height = 'auto';
      media.style.maxWidth = '100%';
    }
  }

  /** The selected video or recording, when there is something to play. */
  get playable(): HTMLElement | null {
    return this.selected?.matches('video[src], audio[src]') ? this.selected : null;
  }

  update({ url, alt, align, size, caption }: ImageUpdate): void {
    const image = this.selected as HTMLImageElement | null;
    if (!(image instanceof HTMLImageElement)) return;
    if (url !== undefined) checkImageUrl(url);
    const before = this.content.innerHTML;
    const own = this.isOwnAddition(image);
    if (align || caption) this.asBlock(image);
    if (url !== undefined) this.setSource(image, url, null);
    if (alt !== undefined) image.alt = alt;
    if (align) setAlign(image, align);
    if (size) setWidth(image, size === 'full' ? null : this.content.clientWidth * SHARE[size]);
    if (caption !== undefined) {
      const figure = figureOf(image);
      if (figure) this.writeCaption(figure, caption);
    }
    if (this.content.innerHTML !== before) this.record(before, own);
    this.tidy();
    this.hooks.changed();
  }

  /** The selected picture, when it is one that can be changed. */
  get picture(): HTMLImageElement | null {
    return this.selected instanceof HTMLImageElement ? this.selected : null;
  }

  /** Something is on its way to take the place of what is selected. It does, whatever is selected by then. */
  hold(id = `edit-${this.nextEdit++}`, kind: NewImage['kind'] = 'image'): string {
    const { selected } = this;
    if (!selected || selected.hasAttribute(PENDING) || sortOf(kindOf(selected)) !== kind) {
      this.hooks.post({ type: 'imageCancelled', id });
      return id;
    }
    const before = this.heldFor(selected);
    if (before) this.letGo(before[0]);
    this.held.set(id, { element: selected, address: addressIn(selected), progress: 0, failed: false });
    this.hooks.changed();
    return id;
  }

  /** The other photo is stored. It keeps the size, the side and the caption. `alt` is null when it is the same one, cropped. */
  async replace(id: string, url: string | null, data: string | null, alt: string | null): Promise<void> {
    if (!this.held.has(id)) return;
    try {
      const src = await addressOf(url ?? data);
      await Promise.race([loaded(src).catch(() => null), new Promise((resolve) => setTimeout(resolve, 5000))]);
      const entry = this.held.get(id);
      if (!entry || !this.content.contains(entry.element)) return;
      const image = entry.element as HTMLImageElement;
      const original = image.getAttribute(ORIGINAL) ?? image.getAttribute('src')!;
      const before = this.content.innerHTML;
      this.setSource(image, src, alt === null && !original.startsWith('data:') ? original : null);
      if (alt !== null) image.alt = alt;
      this.hooks.record(before);
    } finally {
      this.held.delete(id);
      this.tidy();
      this.hooks.changed();
    }
  }

  /** The other video or file is stored. */
  replaceMedia(id: string, url: string, { name, size, type, width, height }: NewImage): void {
    const entry = this.held.get(id);
    if (!entry) return;
    const { element } = entry;
    try {
      const before = this.content.innerHTML;
      const own = this.isOwnAddition(element);
      const media = this.swap(element, { url, name, size, type, width, height }, own);
      if (this.selected === element) this.selected = media;
      this.record(before, own);
    } finally {
      this.held.delete(id);
      this.tidy();
      this.hooks.changed();
    }
  }

  /** The picture as it was before it was cropped. */
  restore(): void {
    const image = this.picture;
    const original = image?.getAttribute(ORIGINAL);
    if (!image || !original || this.heldFor(image)) return;
    checkImageUrl(original);
    const before = this.content.innerHTML;
    this.setSource(image, original, null);
    this.hooks.record(before);
    this.tidy();
    this.hooks.changed();
  }

  /** What is selected stays as it is. */
  cancelChange(): void {
    const change = this.selected && this.heldFor(this.selected);
    if (change) this.letGo(change[0]);
  }

  private heldFor(element: HTMLElement): [string, Held] | undefined {
    return [...this.held].find(([, entry]) => entry.element === element);
  }

  private letGo(id: string): void {
    this.held.delete(id);
    this.hooks.post({ type: 'imageCancelled', id });
    this.hooks.changed();
  }

  /** The width stays, and the height follows the shape of the new picture. */
  private setSource(image: HTMLImageElement, src: string, original: string | null): void {
    image.src = src;
    image.removeAttribute('height');
    image.style.height = 'auto';
    if (original) image.setAttribute(ORIGINAL, original);
    else image.removeAttribute(ORIGINAL);
  }

  remove(): void {
    const { selected } = this;
    if (!selected) return;
    const id = selected.getAttribute(PENDING);
    this.selected = null;
    if (id) this.cancel(id);
    else {
      const before = this.content.innerHTML;
      const whole = this.wholeOf(selected);
      const parent = whole.parentElement!;
      const after = beside(whole, 'nextSibling');
      const next = after ?? beside(whole, 'previousSibling');
      whole.remove();
      if (!this.content.firstElementChild) this.content.innerHTML = '<p><br></p>';
      else if (parent !== this.content && isEmptyParagraph(parent)) parent.innerHTML = '<br>';
      if (next && this.content.contains(next)) this.caretIn(next, !after);
      else this.caretIn(parent === this.content ? this.content.firstElementChild! : parent);
      this.hooks.record(before);
    }
    this.draw();
    this.hooks.changed();
  }

  move(step: -1 | 1): void {
    const target = this.neighbour(step);
    const image = this.selected;
    if (!target || !image) return;
    const before = this.content.innerHTML;
    const block = this.asBlock(image);
    if (step < 0) target.before(block);
    else target.after(block);
    // Still somewhere to write after a picture that is now last.
    if (!block.nextElementSibling && block.parentElement === this.content) block.insertAdjacentHTML('afterend', '<p><br></p>');
    this.hooks.record(before);
    block.scrollIntoView({ block: 'nearest' });
    this.draw();
    this.hooks.changed();
  }

  /** Puts a stand-in in the document for each photo that is on its way. */
  add(images: NewImage[]): void {
    const before = withoutPending(this.content.innerHTML);
    const added = images.map((item) => {
      const { id, kind = 'image', preview, width, height, name } = item;
      const figure = document.createElement('figure');
      figure.className = 'rte-media';
      figure.setAttribute(PENDING, id);
      figure.setAttribute('contenteditable', 'false');
      figure.dataset.kind = kind;
      // Drawn by page.css: text in the document would be part of it.
      if (name && kind !== 'image') figure.dataset.name = name;
      if (kind === 'image' || kind === 'video') figure.style.aspectRatio = width && height ? `${width} / ${height}` : '16 / 10';
      if (preview) figure.style.backgroundImage = `url("${preview}")`;
      const entry: Pending = { item, figure, progress: 0, failed: false, before, after: before };
      this.pending.set(id, entry);
      return entry;
    });
    this.place(added.map(({ figure }) => figure));
    const after = withoutPending(this.content.innerHTML);
    added.forEach((entry) => {
      entry.after = after;
      this.show(entry);
    });
    added.at(-1)?.figure.scrollIntoView({ block: 'nearest' });
    this.hooks.changed();
  }

  progress(id: string, progress: number): void {
    const change = this.held.get(id);
    if (change) {
      Object.assign(change, { progress, failed: false });
      this.hooks.changed();
    }
    const entry = this.pending.get(id);
    if (!entry) return;
    Object.assign(entry, { progress, failed: false });
    this.show(entry);
    this.hooks.changed();
  }

  fail(id: string): void {
    const change = this.held.get(id);
    if (change) {
      change.failed = true;
      this.hooks.changed();
    }
    const entry = this.pending.get(id);
    if (!entry) return;
    entry.failed = true;
    this.show(entry);
    this.hooks.changed();
  }

  /** It is stored, and has an address. Without one, a photo itself goes into the document. */
  async finish(id: string, url: string | null, alt: string): Promise<void> {
    const entry = this.pending.get(id);
    if (!entry) return;
    const { kind = 'image', name = '', size, type, preview, width, height } = entry.item;
    if (kind !== 'image') {
      if (!url) throw new Error('There is no address for it.');
      const block = kind === 'video' ? buildVideo({ url, width, height }) : kind === 'audio' ? buildAudio({ url }) : buildFile({ url, name: alt || name, size, type });
      const media = kind === 'file' ? block.querySelector<HTMLElement>(FILE) : mediaIn(block);
      if (alt && kind !== 'file') media!.setAttribute('aria-label', alt);
      this.settle(id, entry, block, media!);
      return;
    }
    const src = await addressOf(url ?? preview);
    // Drawn as soon as it is there, not after an empty moment. An address that does not answer goes in all the same.
    await Promise.race([loaded(src).catch(() => null), new Promise((resolve) => setTimeout(resolve, 5000))]);
    if (this.pending.get(id) !== entry || !this.content.contains(entry.figure)) return;
    const image = document.createElement('img');
    image.src = src;
    image.alt = alt;
    image.style.height = 'auto';
    this.settle(id, entry, buildFigure(image), image);
  }

  /** What was picked takes the place of its stand-in. */
  private settle(id: string, entry: Pending, block: HTMLElement, media: HTMLElement): void {
    const html = this.content.innerHTML;
    const before = withoutPending(html) === entry.after ? entry.before : withoutPending(html, id);
    const wasSelected = this.selected === entry.figure;
    this.pending.delete(id);
    entry.figure.replaceWith(block);
    // Undo takes the photo away and what was typed meanwhile stays; with nothing typed, the paragraph is whole again.
    // The report is of the document as it is, with the photos still on their way: track changes marks nothing otherwise.
    this.hooks.record(before);
    if (wasSelected) this.selected = media;
    this.tidy();
    this.hooks.changed();
  }

  cancel(id: string): void {
    const entry = this.pending.get(id);
    if (!entry) return;
    this.pending.delete(id);
    if (this.selected === entry.figure) this.selected = null;
    entry.figure.remove();
    if (!this.pending.size && this.content.innerHTML === entry.after && entry.before !== entry.after) this.content.innerHTML = entry.before;
    this.tidy();
    this.hooks.post({ type: 'imageCancelled', id });
    this.hooks.changed();
  }

  private imageAt(target: EventTarget | null): HTMLElement | null {
    if (this.content.contentEditable !== 'true' || !(target instanceof Element) || !this.content.contains(target)) return null;
    const pending = target.closest<HTMLElement>(`[${PENDING}]`);
    if (pending) return pending;
    if (target.matches('img, video, audio')) return target as HTMLElement;
    const file = target.closest<HTMLElement>(FILE) ?? target.closest('p')?.querySelector<HTMLElement>(FILE);
    // Beside a file, there is nothing else in its paragraph. In a line of text, only a tap on the file itself is one.
    if (file && (file.contains(target) || paragraphOf(file))) return file;
    // The caption belongs to its picture.
    return mediaIn(target.closest(FIGURE_SELECTOR));
  }

  /** The block a picture would trade places with. */
  private neighbour(step: -1 | 1): Element | null {
    let block: Element | null = this.block;
    while (block && block.parentElement !== this.content) block = block.parentElement;
    const next = step < 0 ? block?.previousElementSibling : block?.nextElementSibling;
    // The empty last line is there to write in, not to move past.
    return next && !(step > 0 && !next.nextElementSibling && isEmptyParagraph(next as HTMLElement)) ? next : null;
  }

  /** The figure of a picture. One that is in a line of text (from elsewhere) gets a place of its own, as figures have. */
  private asBlock(element: HTMLElement): HTMLElement {
    const whole = this.wholeOf(element);
    const comment = commentAround(element);
    if (whole !== comment || element.hasAttribute(PENDING)) return whole;
    const range = document.createRange();
    range.selectNode(comment);
    range.collapse(true);
    if (element.matches(FILE)) {
      const paragraph = document.createElement('p');
      paragraph.append(comment);
      insertBlocks(range, this.content, [paragraph]);
      return paragraph;
    }
    const image = element as HTMLImageElement;
    const align = getAlign(image);
    const inside = image.parentElement!;
    comment.remove();
    const figure = buildFigure(image, align);
    if (comment !== image) {
      figure.prepend(comment);
      inside.append(image);
    }
    insertBlocks(range, this.content, [figure]);
    return figure;
  }

  private place(figures: HTMLElement[]): void {
    const { selected } = this;
    const caret = this.hooks.caret();
    const range = document.createRange();
    if (selected && this.content.contains(selected)) {
      range.setStartAfter(this.wholeOf(selected));
    } else if (caret && this.content.contains(caret.endContainer)) {
      // The selection stays: a picture is added after it.
      range.setStart(caret.endContainer, caret.endOffset);
    } else {
      range.selectNodeContents(this.content);
      range.collapse(false);
    }
    range.collapse(true);
    // Beside the paragraphs, as the caret of an empty document can be, is not a place to write.
    if (range.startContainer === this.content && !selected) {
      const block = this.content.childNodes[range.startOffset] ?? this.content.lastElementChild;
      if (block instanceof HTMLElement && isEmptyParagraph(block)) range.selectNodeContents(block);
      range.collapse(false);
    }
    this.selected = null;
    const next = insertBlocks(range, this.content, figures);
    const after = next ?? beside(figures.at(-1)!, 'nextSibling');
    if (after) this.caretIn(after);
  }

  private caretIn(node: Node, atEnd = false): void {
    const range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(!atEnd);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  private writeCaption(figure: HTMLElement, text: string): void {
    const existing = captionOf(figure);
    if (!text.trim()) {
      existing?.remove();
      return;
    }
    const caption = existing ?? document.createElement('figcaption');
    if (!existing) {
      caption.style.cssText = captionStyleFor(figure);
      figure.append(caption);
    }
    caption.textContent = text.trim();
    adoptFigure(figure);
  }

  private sizeOf(image: HTMLElement): ImageSize | null {
    if (image.tagName === 'VIDEO' && !image.style.width) return 'full';
    if (image.tagName === 'IFRAME' && ['', '720px'].includes(figureOf(image)?.style.maxWidth ?? '')) return 'full';
    if (image.tagName === 'IMG' && !image.style.width && !image.hasAttribute('width')) return 'full';
    const share = image.getBoundingClientRect().width / (this.content.clientWidth || 1);
    const near = (Object.keys(SHARE) as Array<keyof typeof SHARE>).find((name) => Math.abs(SHARE[name] - share) < 0.01);
    return near ?? null;
  }

  private show({ figure, progress, failed }: Pending): void {
    figure.classList.toggle('failed', failed);
    figure.style.setProperty('--progress', `${Math.round(progress * 100)}%`);
    this.draw();
  }

  private draw(): void {
    const target = this.selected;
    this.frame.hidden = !target;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    Object.assign(this.frame.style, {
      left: `${rect.left + window.scrollX}px`, top: `${rect.top + window.scrollY}px`, width: `${rect.width}px`, height: `${rect.height}px`,
    });
    this.handle.hidden = target.hasAttribute(PENDING) || target.matches('a, audio');
    const inward = Math.max(0, rect.right - (document.documentElement.clientWidth - EDGE));
    this.handle.style.transform = `translateX(${-inward}px)`;
  }

  private resize = (down: PointerEvent): void => {
    const image = this.selected as HTMLImageElement | null;
    if (!image) return;
    down.preventDefault();
    const before = this.content.innerHTML;
    const start = image.getBoundingClientRect().width;
    // The handle is on the right, which stays in place when the picture is on the right.
    const side = getAlign(image) === 'center' ? 2 : 1;
    this.handle.setPointerCapture(down.pointerId);
    const drag = (event: PointerEvent) => {
      const width = Math.min(Math.max(start + (event.clientX - down.clientX) * side, SMALLEST), this.content.clientWidth);
      setWidth(image, width);
      this.draw();
    };
    const end = () => {
      this.handle.removeEventListener('pointermove', drag);
      this.handle.removeEventListener('pointerup', end);
      this.handle.removeEventListener('pointercancel', end);
      if (this.content.innerHTML !== before) this.hooks.record(before);
      this.hooks.changed();
    };
    this.handle.addEventListener('pointermove', drag);
    this.handle.addEventListener('pointerup', end);
    this.handle.addEventListener('pointercancel', end);
  };

  /** Of a keyboard that is connected: the one on the screen is closed while a picture is selected. */
  private keyDown = (event: KeyboardEvent): void => {
    if (!this.selected || !this.tapped || (event.key !== 'Backspace' && event.key !== 'Delete') || this.content.contentEditable !== 'true') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.remove();
  };

  /** Deleting beside a picture, a video or a file selects it first, so that one never goes by one key too many. */
  private beforeInput = (event: InputEvent): void => {
    const { inputType } = event;
    const isDeletion = inputType.startsWith('delete');
    if (this.selected && (isDeletion || inputType.startsWith('insert'))) {
      // There is no caret now. An iPhone would write at the start of the document, and delete where the caret was.
      event.preventDefault();
      event.stopImmediatePropagation();
      // Not what a key that is held down has only just selected.
      if (isDeletion && this.tapped) this.remove();
      return;
    }
    if (!inputType.startsWith('deleteContent')) {
      this.select(null);
      return;
    }
    const range = caretOfDeletion(this.content, event);
    if (!range) return;
    const forward = inputType.endsWith('Forward');
    let block: Node | null = range.startContainer;
    while (block && block.parentNode !== this.content) block = block.parentNode;
    if (!(block instanceof HTMLElement)) return;
    const beside = forward ? block.nextElementSibling : block.previousElementSibling;
    const own = block.querySelector<HTMLElement>(FILE);
    // In a file's own paragraph, it is the file that goes, not a letter of its name.
    const file = own && paragraphOf(own) === block ? own : beside?.querySelector<HTMLElement>(FILE);
    const media = !file && beside?.matches(`${FIGURE_SELECTOR}, [${PENDING}]`) ? (beside.hasAttribute(PENDING) ? (beside as HTMLElement) : mediaIn(beside)) : null;
    if (!media && !(file && (file === own || paragraphOf(file) === beside))) return;
    const rest = range.cloneRange();
    if (forward) rest.setEnd(block, block.childNodes.length);
    else rest.setStart(block, 0);
    if (!(own && file === own) && rest.toString().replace(/\u200B/g, '')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    document.getSelection()?.collapse(range.startContainer, range.startOffset);
    this.select(media ?? file!);
    this.content.blur();
  };

  /** A screenshot or a photo from the clipboard: the app stores it as one the user picked. */
  private pasteFile = (event: ClipboardEvent): void => {
    const files = [...(event.clipboardData?.files ?? [])].filter(({ type }) => type.startsWith('image/'));
    // With text beside it, a picture is only how the text looked where it came from.
    if (!files.length || event.clipboardData!.getData('text/plain').trim()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const data = String(reader.result);
        void loaded(data).then(
          ({ naturalWidth: width, naturalHeight: height }) =>
            this.hooks.post({ type: 'imagePasted', image: { uri: data, base64: data.slice(data.indexOf(',') + 1), mimeType: file.type, fileName: file.name || 'image', width, height } }),
          (error: Error) => this.hooks.post({ type: 'error', message: error.message }),
        );
      };
      reader.readAsDataURL(file);
    });
  };
}
