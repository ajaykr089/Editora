/** Adding photos: picking them, showing them at once, and storing them while the user goes on writing. */
import type { ToPage } from './protocol';

/** A photo the user picked. What `expo-image-picker` returns in `assets` can be used as it is. */
export interface PickedImage {
  /** Where the file is on the phone, for your upload. */
  uri: string;
  /** The file itself. It is shown while it uploads, and kept in the document when there is no `upload`. */
  base64?: string | null;
  mimeType?: string | null;
  fileName?: string | null;
  width?: number;
  height?: number;
  /** What the photo shows, if you know. */
  alt?: string;
}

export interface UploadContext {
  /** From 0 to 1. */
  onProgress: (progress: number) => void;
  /** Aborted when the user cancels the photo, or the editor is closed. */
  signal: AbortSignal;
}

export interface ImageOptions {
  /** Lets the user pick photos. Return what they picked, or null when they picked nothing. */
  pick: (options: { multiple: boolean }) => Promise<PickedImage | PickedImage[] | null | undefined>;
  /**
   * Stores a photo and returns its `https:` address. Without it, photos are made smaller and kept in the document
   * itself, which only suits a few small ones.
   */
  upload?: (image: PickedImage, context: UploadContext) => Promise<string | { url: string; alt?: string }>;
}

interface Upload {
  image: PickedImage;
  abort: AbortController;
  /** For a photo that takes the place of another: the document is only changed once it is stored. */
  replaces: boolean;
}

/** Past this the preview costs more than it shows: a grey box stands in. */
const LONGEST_PREVIEW = 12_000_000;

export const dataUrl = ({ base64, mimeType }: PickedImage): string | null =>
  base64 ? `data:${mimeType && /^image\/(png|jpe?g|gif|webp|avif)$/.test(mimeType) ? mimeType : 'image/jpeg'};base64,${base64}` : null;

const messageOf = (error: unknown): string => String((error as Error)?.message ?? error);

export class ImageUploads {
  options: ImageOptions | undefined;
  /** How far the photo that replaces the selected one is, or null. */
  replacing: number | null = null;
  private uploads = new Map<string, Upload>();
  private nextId = 1;
  private picking = false;

  constructor(
    private hooks: { send: (message: ToPage) => void; error: (message: string) => void; changed: () => void },
  ) {}

  /** Lets the user pick photos and adds them at the caret. */
  async add(): Promise<void> {
    const images = await this.pick(true);
    if (images.length) this.start(images);
  }

  /** Lets the user pick a photo to take the place of the selected one. */
  async replace(): Promise<void> {
    const [image] = await this.pick(false);
    if (!image) return;
    const id = this.register(image, true);
    this.replacing = 0;
    this.hooks.changed();
    await this.store(id);
  }

  start(images: PickedImage[]): void {
    const added = images.map((image) => ({ id: this.register(image, false), image }));
    this.hooks.send({
      type: 'addImages',
      images: added.map(({ id, image }) => {
        const preview = dataUrl(image);
        return { id, preview: preview && preview.length <= LONGEST_PREVIEW ? preview : null, width: image.width, height: image.height };
      }),
    });
    added.forEach(({ id }) => void this.store(id));
  }

  retry(id: string): void {
    if (!this.uploads.has(id)) return;
    this.hooks.send({ type: 'imageProgress', id, progress: 0 });
    void this.store(id);
  }

  /** The user took it out of the document. */
  cancelled(id: string): void {
    this.uploads.get(id)?.abort.abort();
    this.uploads.delete(id);
  }

  /** The editor is gone. */
  stop(): void {
    if (this.uploads.size) this.hooks.error('The editor was closed before every photo was stored.');
    this.uploads.forEach(({ abort }) => abort.abort());
    this.uploads.clear();
    this.replacing = null;
  }

  private async pick(multiple: boolean): Promise<PickedImage[]> {
    // A second tap while the picker is opening would open it twice.
    if (!this.options || this.picking) return [];
    this.picking = true;
    try {
      const picked = await this.options.pick({ multiple });
      return (Array.isArray(picked) ? picked : [picked]).filter((image): image is PickedImage => !!image);
    } catch (error) {
      this.hooks.error(messageOf(error));
      return [];
    } finally {
      this.picking = false;
    }
  }

  private register(image: PickedImage, replaces: boolean): string {
    const id = `image-${this.nextId++}`;
    this.uploads.set(id, { image, abort: new AbortController(), replaces });
    return id;
  }

  private async store(id: string): Promise<void> {
    const upload = this.uploads.get(id);
    if (!upload) return;
    const { image, abort, replaces } = upload;
    const ours = () => this.uploads.get(id) === upload && !abort.signal.aborted;
    let shown = 0;
    try {
      let url: string | null = null;
      let alt = image.alt ?? '';
      if (this.options?.upload) {
        const stored = await this.options.upload(image, {
          signal: abort.signal,
          onProgress: (progress) => {
            const now = Math.min(Math.max(progress, 0), 1);
            // Often enough to look smooth, not for every packet.
            if (!ours() || (now < 1 && Math.abs(now - shown) < 0.02)) return;
            shown = now;
            if (replaces) {
              this.replacing = now;
              this.hooks.changed();
            } else this.hooks.send({ type: 'imageProgress', id, progress: now });
          },
        });
        url = typeof stored === 'string' ? stored : stored.url;
        if (typeof stored !== 'string' && stored.alt !== undefined) alt = stored.alt;
        if (!/^https?:\/\//i.test(url) && !/^data:image\//i.test(url)) throw new Error('The upload did not return an https: address.');
      }
      if (!ours()) return;
      this.uploads.delete(id);
      if (replaces) {
        this.replacing = null;
        this.hooks.send({ type: 'replaceImage', url, data: url ? null : dataUrl(image), alt });
        this.hooks.changed();
      } else this.hooks.send({ type: 'imageDone', id, url, alt });
    } catch (error) {
      if (!ours()) return;
      this.hooks.error(messageOf(error));
      if (replaces) {
        // The old photo is still there: nothing to try again from.
        this.uploads.delete(id);
        this.replacing = null;
        this.hooks.changed();
      } else this.hooks.send({ type: 'imageFailed', id });
    }
  }
}
