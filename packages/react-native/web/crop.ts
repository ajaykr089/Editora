import { drawTransformed, loadImage } from '../../plugins/media-manager/src/imaging/canvas';
import {
  cropPixels, editedFileName, flipVisual, initialState, isUnchanged, rectWithAspect, rotate, transformedSize, type EditState, type Rect,
} from '../../plugins/media-manager/src/imaging/geometry';
import { CropOverlay } from '../../plugins/media-manager/src/ui/imageEditor/cropOverlay';
import type { CropShape, CropState, FromPage } from '../src/protocol';
import type { PickedImage } from '../src/images';

/** What an iPhone can hold in a canvas is about 16 million pixels: past that it draws nothing, and says nothing. */
const MOST_PIXELS = 16_000_000;
const LONGEST_SIDE = 4096;
/** A frame smaller than a finger could not be made larger again. */
const SMALLEST_FRAME = 56;
/** A small picture is drawn larger, so that there is something to hold. */
const MOST_ENLARGED = 3;
const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };
const RATIOS: Partial<Record<CropShape, number>> = { '1:1': 1, '4:3': 4 / 3, '3:4': 3 / 4, '16:9': 16 / 9, '9:16': 9 / 16 };
const TURNED: Partial<Record<CropShape, CropShape>> = { '4:3': '3:4', '3:4': '4:3', '16:9': '9:16', '9:16': '16:9' };

const isWhole = ({ width, height }: Rect) => width > 0.995 && height > 0.995;

/** What a picture is, by its address. null when that does not say. */
export function typeOf(src: string): string | null {
  const data = /^data:([^;,]+)/i.exec(src);
  if (data) return data[1].toLowerCase();
  const extension = /\.(jpe?g|png|gif|webp|avif)(?:[?#]|$)/i.exec(src)?.[1].toLowerCase();
  return extension ? `image/${extension === 'jpg' ? 'jpeg' : extension}` : null;
}

function nameOf(src: string): string {
  if (src.startsWith('data:')) return 'image';
  try {
    return decodeURIComponent(new URL(src).pathname.split('/').pop() ?? '') || 'image';
  } catch {
    return 'image';
  }
}

function isSeeThrough(picture: HTMLImageElement): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d')!;
  context.drawImage(picture, 0, 0, 64, 64);
  const { data } = context.getImageData(0, 0, 64, 64);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
}

/** The finished picture, drawn at once at its own size: a whole turned photo beside it would not fit in a phone's memory. */
function render(picture: HTMLImageElement, state: EditState, type: string): HTMLCanvasElement {
  const { naturalWidth: width, naturalHeight: height } = picture;
  const turned = transformedSize(width, height, state.rotation);
  const crop = cropPixels(state.crop, turned.width, turned.height);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(crop.width, crop.height), Math.sqrt(MOST_PIXELS / (crop.width * crop.height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(crop.width * scale));
  canvas.height = Math.max(1, Math.round(crop.height * scale));
  const context = canvas.getContext('2d')!;
  if (type === 'image/jpeg') {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.imageSmoothingQuality = 'high';
  context.scale(canvas.width / crop.width, canvas.height / crop.height);
  context.translate(turned.width / 2 - crop.x, turned.height / 2 - crop.y);
  context.rotate((state.rotation * Math.PI) / 180);
  context.scale(state.flipH ? -1 : 1, state.flipV ? -1 : 1);
  context.drawImage(picture, -width / 2, -height / 2);
  return canvas;
}

/** Cropping and turning a picture, over the text. The buttons for it are the app's. */
export class Crop {
  private stage = document.createElement('div');
  private src: string | null = null;
  private status: CropState['status'] = 'loading';
  private picture: HTMLImageElement | null = null;
  private edit: EditState = initialState();
  private shape: CropShape = 'free';
  private frame: Rect = WHOLE;
  /** How large the picture is drawn, in CSS pixels. */
  private shown = { width: 1, height: 1 };
  private overlay: CropOverlay | null = null;

  constructor(
    /** The editor, which the picture covers. */
    private behind: HTMLElement,
    private hooks: {
      post: (message: FromPage) => void;
      changed: () => void;
      /** The picture to store in place of the one that was opened. */
      done: (image: PickedImage) => void;
    },
  ) {
    this.stage.className = 'crop-stage';
    // The page behind stays where it is.
    this.stage.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
    this.stage.addEventListener('mousedown', (event) => event.preventDefault());
    window.addEventListener('resize', () => this.draw());
  }

  get isOpen(): boolean {
    return this.src !== null;
  }

  contains(target: EventTarget | null): boolean {
    return target instanceof Node && this.stage.contains(target);
  }

  state(): CropState | null {
    if (!this.isOpen) return null;
    const { picture, edit, status, shape } = this;
    const turned = picture ? transformedSize(picture.naturalWidth, picture.naturalHeight, edit.rotation) : null;
    const { width, height } = turned ? cropPixels(edit.crop, turned.width, turned.height) : { width: 0, height: 0 };
    return { status, shape, width, height, changed: !isUnchanged(edit) };
  }

  open(src: string, around: DOMRect): void {
    this.close();
    // An editor as tall as its text can be taller than the screen: then where the picture is, which is in sight.
    const tall = window.innerHeight > window.screen.height;
    const height = window.screen.height * 0.6;
    const top = Math.min(Math.max((around.top + around.bottom - height) / 2, 0), window.innerHeight - height);
    this.stage.style.cssText = tall ? `top: ${top}px; bottom: auto; height: ${height}px` : '';
    this.src = src;
    this.status = 'loading';
    this.edit = initialState();
    this.shape = 'free';
    this.frame = WHOLE;
    this.overlay = new CropOverlay((rect) => this.framed(rect), () => {});
    // Moved by touch and nothing else here. The app's buttons do the rest, in the user's language.
    this.stage.setAttribute('aria-hidden', 'true');
    document.body.append(this.stage);
    // Out of sight, so not to be read out either.
    this.behind.setAttribute('aria-hidden', 'true');
    this.hooks.changed();
    void this.load(src, () => this.hooks.post({ type: 'pictureNeeded', url: src }));
  }

  /** The picture as the app got it: it may read what the page may not (CORS). null when it could not either. */
  provide(url: string, data: string | null): void {
    if (this.src !== url || this.picture) return;
    if (data) void this.load(data, () => this.fail());
    else this.fail();
  }

  setShape(shape: CropShape): void {
    if (!this.picture) return;
    this.shape = shape;
    const ratio = this.ratio();
    this.overlay!.setAspect(ratio);
    if (ratio) {
      const { width, height } = this.turned();
      this.setFrame(rectWithAspect(ratio, width, height, this.frame));
    }
    this.hooks.changed();
  }

  turn(direction: 1 | -1): void {
    if (!this.picture) return;
    this.edit = rotate({ ...this.edit, crop: this.frame }, direction);
    this.shape = TURNED[this.shape] ?? this.shape;
    this.redrawn();
  }

  flip(axis: 'h' | 'v'): void {
    if (!this.picture) return;
    this.edit = flipVisual({ ...this.edit, crop: this.frame }, axis);
    this.redrawn();
  }

  /** Hands over the finished picture. With nothing changed, there is none. */
  apply(): void {
    const { picture, src, edit } = this;
    if (!picture || !src || this.status !== 'ready') return;
    if (isUnchanged(edit)) {
      this.close();
      return;
    }
    this.status = 'saving';
    this.hooks.changed();
    // A large photo takes a moment: the button says so first.
    setTimeout(() => {
      if (this.picture !== picture || this.status !== 'saving') return;
      try {
        const known = typeOf(src);
        const type = known === 'image/jpeg' || (known !== 'image/png' && !isSeeThrough(picture)) ? 'image/jpeg' : 'image/png';
        const canvas = render(picture, edit, type);
        const data = canvas.toDataURL(type, 0.9);
        if (data.length < 32) throw new Error('The picture is too large to change on this phone.');
        this.close();
        this.hooks.done({
          uri: data,
          base64: data.slice(data.indexOf(',') + 1),
          mimeType: type,
          fileName: editedFileName(nameOf(src), type),
          width: canvas.width,
          height: canvas.height,
        });
      } catch (error) {
        this.status = 'ready';
        this.hooks.changed();
        this.hooks.post({ type: 'error', message: String((error as Error)?.message ?? error) });
      }
    }, 50);
  }

  close(): void {
    if (!this.isOpen) return;
    this.src = null;
    this.picture = null;
    this.overlay?.dispose();
    this.overlay = null;
    this.stage.replaceChildren();
    this.stage.remove();
    this.behind.removeAttribute('aria-hidden');
    this.hooks.changed();
  }

  private async load(address: string, failed: () => void): Promise<void> {
    const { overlay } = this;
    try {
      const picture = await loadImage(address);
      if (this.overlay !== overlay || !overlay) return;
      if (!picture.naturalWidth) throw new Error('No size');
      this.picture = picture;
      this.status = 'ready';
      this.redrawn();
    } catch {
      if (overlay && this.overlay === overlay) failed();
    }
  }

  private fail(): void {
    this.status = 'failed';
    this.hooks.changed();
  }

  private turned(): { width: number; height: number } {
    return transformedSize(this.picture!.naturalWidth, this.picture!.naturalHeight, this.edit.rotation);
  }

  private ratio(): number | null {
    const { width, height } = this.turned();
    return this.shape === 'original' ? width / height : RATIOS[this.shape] ?? null;
  }

  private framed(rect: Rect): void {
    const { width, height } = this.shown;
    const tooSmall = (now: number, before: number, side: number) => now < before && now * side < Math.min(SMALLEST_FRAME, side) - 0.5;
    if (tooSmall(rect.width, this.frame.width, width) || tooSmall(rect.height, this.frame.height, height)) {
      this.overlay!.setRect(this.frame);
      return;
    }
    this.setFrame(rect);
    this.hooks.changed();
  }

  private setFrame(rect: Rect): void {
    this.frame = rect;
    this.edit = { ...this.edit, crop: isWhole(rect) ? null : rect };
    this.overlay!.setRect(rect);
  }

  private redrawn(): void {
    const { width, height } = this.turned();
    this.overlay!.setImageSize(width, height);
    this.overlay!.setAspect(this.ratio());
    this.setFrame(this.edit.crop ?? WHOLE);
    this.draw();
    this.hooks.changed();
  }

  private draw(): void {
    const { picture, stage, overlay } = this;
    if (!picture || !overlay) return;
    const { width, height } = this.turned();
    const style = getComputedStyle(stage);
    const room = {
      width: stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      height: stage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
    };
    const scale = Math.max(0.01, Math.min(MOST_ENLARGED, room.width / width, room.height / height));
    this.shown = { width: width * scale, height: height * scale };
    // No sharper than the picture is.
    const canvas = drawTransformed(picture, picture.naturalWidth, picture.naturalHeight, this.edit, Math.min(1, scale * window.devicePixelRatio));
    canvas.style.cssText = 'display: block; width: 100%; height: 100%';
    const wrap = document.createElement('div');
    wrap.className = 'crop-picture';
    wrap.style.width = `${this.shown.width}px`;
    wrap.style.height = `${this.shown.height}px`;
    wrap.append(canvas, overlay.element);
    stage.replaceChildren(wrap);
  }
}
