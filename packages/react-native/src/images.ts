/** Adding photos, videos, recordings and files: picking them, showing them at once, and storing them while the user goes on writing. */
import type { NewImage, ToPage } from './protocol';
import type { AudioRecorder } from './recording';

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

/** A video the user picked. What `expo-image-picker` returns in `assets` can be used as it is. */
export interface PickedVideo {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
  /** In bytes. */
  fileSize?: number | null;
  /** How large it was filmed, for its shape. */
  width?: number;
  height?: number;
}

/** A recording the user made or picked. */
export interface PickedAudio {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
  /** In bytes. */
  fileSize?: number | null;
}

/** A file the user picked. What `expo-document-picker` returns in `assets` can be used as it is. */
export interface PickedFile {
  uri: string;
  name: string;
  mimeType?: string | null;
  /** In bytes. */
  size?: number | null;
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

/** Videos. Without `pick` and `upload`, the user can still add one of YouTube or Vimeo, or another by its address. */
export interface VideoOptions {
  /** Lets the user pick a video. Return it, or null when they picked none. */
  pick?: (options: { multiple: boolean }) => Promise<PickedVideo | PickedVideo[] | null | undefined>;
  /** Stores a video and returns its `https:` address. Needed with `pick`: a video is too large for the document. */
  upload?: (video: PickedVideo, context: UploadContext) => Promise<string | { url: string }>;
}

export interface FileOptions {
  /** Lets the user pick files. Return what they picked, or null when they picked nothing. */
  pick: (options: { multiple: boolean }) => Promise<PickedFile | PickedFile[] | null | undefined>;
  /** Stores a file and returns its `https:` address, and another `name` if it has one now. */
  upload: (file: PickedFile, context: UploadContext) => Promise<string | { url: string; name?: string }>;
}

/** Recordings: made with the recorder of your app, or picked, or both. */
export interface AudioOptions {
  /**
   * Begins to record, after asking for the microphone. The toolbar then shows how long it is, with buttons to pause, to
   * throw it away and to add it to the text. Return null when the user does not allow it.
   */
  record?: () => Promise<AudioRecorder | null | undefined>;
  /** Lets the user pick a recording. Return it, or null when they picked none. */
  pick?: (options: { multiple: boolean }) => Promise<PickedAudio | PickedAudio[] | null | undefined>;
  /** Stores a recording and returns its `https:` address. */
  upload: (audio: PickedAudio, context: UploadContext) => Promise<string | { url: string }>;
}

type Kind = 'image' | 'video' | 'audio' | 'file';
type Picked = ({ kind: 'image' } & PickedImage) | ({ kind: 'video' } & PickedVideo) | ({ kind: 'audio' } & PickedAudio) | ({ kind: 'file' } & PickedFile);

interface Upload {
  image: Picked;
  abort: AbortController;
  /** For what takes the place of another: the document is only changed once it is stored. */
  replaces: 'another' | 'edited' | null;
}

/** Past this the preview costs more than it shows: a grey box stands in. */
const LONGEST_PREVIEW = 12_000_000;

export const dataUrl = ({ base64, mimeType }: PickedImage): string | null =>
  base64 ? `data:${mimeType && /^image\/(png|jpe?g|gif|webp|avif)$/.test(mimeType) ? mimeType : 'image/jpeg'};base64,${base64}` : null;

/** What the page has to know of it. */
function describe(id: string, item: Picked): NewImage {
  if (item.kind === 'file') return { id, kind: 'file', preview: null, name: item.name, size: item.size ?? undefined, type: item.mimeType ?? undefined };
  if (item.kind === 'audio') return { id, kind: 'audio', preview: null, name: item.fileName ?? undefined, size: item.fileSize ?? undefined };
  const { width, height } = item;
  if (item.kind === 'video') return { id, kind: 'video', preview: null, name: item.fileName ?? undefined, size: item.fileSize ?? undefined, width, height };
  const preview = dataUrl(item);
  return { id, preview: preview && preview.length <= LONGEST_PREVIEW ? preview : null, width, height };
}

const messageOf = (error: unknown): string => String((error as Error)?.message ?? error);

export class ImageUploads {
  options: ImageOptions | undefined;
  videos: VideoOptions | undefined;
  audio: AudioOptions | undefined;
  files: FileOptions | undefined;
  /** Told the name of what could not be stored, or nothing where it has none. */
  failures = new Set<(name: string) => void>();
  private uploads = new Map<string, Upload>();
  private nextId = 1;
  private picking = false;

  constructor(
    private hooks: { send: (message: ToPage) => void; error: (message: string) => void },
  ) {}

  /** Lets the user pick some and adds them at the caret. */
  async add(kind: Kind = 'image'): Promise<void> {
    this.start(await this.pick(kind, true));
  }

  startVideos(videos: PickedVideo[]): void {
    this.start(videos.map((video) => ({ kind: 'video', ...video })));
  }

  startAudio(recordings: PickedAudio[]): void {
    this.start(recordings.map((audio) => ({ kind: 'audio', ...audio })));
  }

  startFiles(files: PickedFile[]): void {
    this.start(files.map((file) => ({ kind: 'file', ...file })));
  }

  /** Lets the user pick one to take the place of the selected one. */
  async replace(kind: Kind = 'image'): Promise<void> {
    const [item] = await this.pick(kind, false);
    if (!item || !this.canStore(item)) return;
    const id = this.register(item, 'another');
    this.hooks.send(kind === 'image' ? { type: 'holdImage', id } : { type: 'holdImage', id, kind });
    await this.store(id);
  }

  private canStore({ kind }: Picked): boolean {
    if (kind === 'video' && !this.videos?.upload) this.hooks.error('Videos need `videos.upload`: they are too large for the document.');
    else if (kind === 'audio' && !this.audio) this.hooks.error('Recordings need `audio.upload`.');
    else if (kind === 'file' && !this.files) this.hooks.error('Files need `files.upload`.');
    else return true;
    return false;
  }

  /** The page cropped a picture, which holds its place under `id`. */
  edited(id: string, image: PickedImage): void {
    this.register({ kind: 'image', ...image }, 'edited', id);
    void this.store(id);
  }

  /** Reads a picture for the page, which may not when the server does not allow other sites to (CORS). */
  async read(url: string): Promise<void> {
    let data: string | null = null;
    try {
      if (!/^https?:\/\//i.test(url)) throw new Error('Not a web address.');
      const response = await fetch(url);
      if (!response.ok) throw new Error(`The server answered ${response.status}.`);
      const blob = await response.blob();
      const read = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('The picture could not be read.'));
        reader.readAsDataURL(blob);
      });
      // Servers do not always say what it is. The browser looks for itself, once it is called a picture.
      data = /^data:image\//i.test(read) ? read : `data:image/jpeg;base64,${read.slice(read.indexOf(',') + 1)}`;
    } catch (error) {
      this.hooks.error(messageOf(error));
    }
    this.hooks.send({ type: 'picture', url, data });
  }

  startImages(images: PickedImage[]): void {
    this.start(images.map((image) => ({ kind: 'image', ...image })));
  }

  private start(items: Picked[]): void {
    if (!items.length || !this.canStore(items[0])) return;
    const added = items.map((item) => ({ id: this.register(item, null), item }));
    this.hooks.send({ type: 'addImages', images: added.map(({ id, item }) => describe(id, item)) });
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
    if (this.uploads.size) this.hooks.error('The editor was closed before everything was stored.');
    this.uploads.forEach(({ abort }) => abort.abort());
    this.uploads.clear();
  }

  private async pick(kind: Kind, multiple: boolean): Promise<Picked[]> {
    const source = { image: this.options, video: this.videos, audio: this.audio, file: this.files }[kind];
    // A second tap while the picker is opening would open it twice.
    if (!source?.pick || this.picking) return [];
    this.picking = true;
    try {
      const picked = await source.pick({ multiple });
      return (Array.isArray(picked) ? picked : [picked]).filter((item) => !!item).map((item) => ({ kind, ...item }) as Picked);
    } catch (error) {
      this.hooks.error(messageOf(error));
      return [];
    } finally {
      this.picking = false;
    }
  }

  private register(image: Picked, replaces: Upload['replaces'], id = `image-${this.nextId++}`): string {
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
      let alt = (image.kind === 'image' && image.alt) || '';
      const context: UploadContext = {
        signal: abort.signal,
        onProgress: (progress) => {
          const now = Math.min(Math.max(progress, 0), 1);
          // Often enough to look smooth, not for every packet.
          if (!ours() || (now < 1 && Math.abs(now - shown) < 0.02)) return;
          shown = now;
          this.hooks.send({ type: 'imageProgress', id, progress: now });
        },
      };
      const { kind, ...item } = image;
      const uploading =
        kind === 'image' ? this.options?.upload?.(item as PickedImage, context)
        : kind === 'video' ? this.videos?.upload?.(item as PickedVideo, context)
        : kind === 'audio' ? this.audio?.upload(item as PickedAudio, context)
        : this.files?.upload(item as PickedFile, context);
      if (uploading) {
        const stored: string | { url: string; alt?: string; name?: string } = await uploading;
        url = typeof stored === 'string' ? stored : stored.url;
        // The page takes the name of a file in the place of a description.
        const said = typeof stored === 'string' ? undefined : kind === 'file' ? stored.name : stored.alt;
        if (said !== undefined) alt = said;
        const inDocument = kind === 'image' ? /^data:image\//i : kind === 'video' ? /^data:video\//i : kind === 'audio' ? /^data:audio\//i : null;
        if (!/^https?:\/\//i.test(url) && !inDocument?.test(url)) throw new Error('The upload did not return an https: address.');
      } else if (kind !== 'image') throw new Error('There is no upload for it.');
      if (!ours()) return;
      this.uploads.delete(id);
      if (replaces && kind !== 'image') this.hooks.send({ type: 'replaceMedia', id, url: url!, item: { ...describe(id, image), ...(kind === 'file' && alt ? { name: alt } : {}) } });
      else if (replaces) this.hooks.send({ type: 'replaceImage', id, url, data: url || image.kind !== 'image' ? null : dataUrl(image), alt: replaces === 'edited' ? null : alt });
      else this.hooks.send({ type: 'imageDone', id, url, alt });
    } catch (error) {
      if (!ours()) return;
      this.hooks.error(messageOf(error));
      this.hooks.send({ type: 'imageFailed', id });
      const { name = '' } = describe(id, image);
      this.failures.forEach((listener) => listener(name));
    }
  }
}
