import { Collaboration, type CollaborationOptions } from './collaboration';
import { Comments, type CommentOptions, type CommentThread } from './comments';
import { ImageUploads, type AudioOptions, type FileOptions, type ImageOptions, type PickedAudio, type PickedFile, type PickedImage, type PickedVideo, type VideoOptions } from './images';
import { MentionSearch, type MentionItem, type MentionOptions, type MentionSuggestions } from './mentions';
import { Recording } from './recording';
import {
  INITIAL_STATE,
  scriptFor,
  type AlignValue,
  type AudioValue,
  type ColorValue,
  type CropShapeValue,
  type EditorCommand,
  type CommandValue,
  type EditorState,
  type FileValue,
  type FromPage,
  type ImageUpdate,
  type ImageValue,
  type LinkValue,
  type MediaUpdate,
  type MentionValue,
  type PageConfig,
  type PageOptions,
  type PlainCommand,
  type TableValue,
  type ColumnWidthValue,
  type ToPage,
  type VideoValue,
} from './protocol';
import type { BarColors } from './ui';

/** The part of a WebView the controller drives. */
export interface PageHandle {
  injectJavaScript(script: string): void;
  requestFocus?(): void;
}

export interface EditorCallbacks {
  onChange?: (html: string) => void;
  onReady?: () => void;
  /** A link, a file or a YouTube or Vimeo video was tapped while the editor is read-only, or the user pressed Open for one. */
  onLinkPress?: (url: string) => void;
  onError?: (message: string) => void;
}

const REPLY_TIMEOUT = 5000;
const START_TIMEOUT = 20000;

const DEFAULTS: PageConfig = {
  html: '',
  document: 0,
  editable: true,
  placeholder: '',
  theme: 'light',
  label: '',
  css: '',
  mentionTriggers: '',
  fontScale: 1,
  shared: false,
  autoHeight: false,
};

/** The options that are not what `current` has, or null when they all are. */
function difference(current: PageOptions, options: Partial<PageOptions>): Partial<PageOptions> | null {
  const changed = Object.entries(options).filter(([name, value]) => value !== undefined && value !== current[name as keyof PageOptions]);
  return changed.length ? Object.fromEntries(changed) : null;
}

/** One editor: its state, its commands, and the messages to and from the page that runs it. */
export class EditorController {
  callbacks: EditorCallbacks = {};
  private images = new ImageUploads({
    send: (message) => this.send(message),
    error: (message) => this.callbacks.onError?.(message),
  });
  /** The recording being made, when `useEditora` has `audio.record`. */
  readonly recording = new Recording({
    changed: () => this.notify(),
    error: (message) => this.callbacks.onError?.(message),
    done: (audio) => this.images.startAudio([audio]),
  });
  private mentions = new MentionSearch({
    changed: () => this.notify(),
    error: (message) => this.callbacks.onError?.(message),
  });
  /** Comments on the text, when `useEditora` has `comments`. */
  readonly comments = new Comments({
    // Before the page has started there is no text to mark: `started()` tells it everything.
    send: (message) => this.ready && this.post(message),
    changed: () => this.notify(),
    isFocused: () => this.state.focused,
    focus: () => this.focus(),
    blur: () => this.blur(),
    isOpen: () => this.collaboration.isOpen,
    share: (set, removed, before) => this.collaboration.shareThreads(set, removed, before),
  });
  /** The connection to the others, when `useEditora` has `collaboration`. */
  readonly collaboration = new Collaboration({
    send: (message) => this.ready && this.post(message),
    changed: () => this.notify(),
    error: (message) => this.callbacks.onError?.(message),
    share: (shared) => this.configure({ shared }),
    clear: () => this.load('', []),
    onlySuggests: () => this.config.trackChanges?.role === 'reviewer',
    threads: (message) => this.comments.received(message),
  });
  private page: PageHandle | null = null;
  private ready = false;
  private state = INITIAL_STATE;
  private height = 0;
  /** What was asked for before the page was ready, in order. */
  private queue: ToPage[] = [];
  private listeners = new Set<() => void>();
  private replies = new Map<number, { resolve: (value: string | boolean) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private nextId = 1;
  private config: PageConfig;
  /** What the page was started with: what changed since has to follow once it is ready. */
  private started: PageConfig | null = null;
  private startTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(config: Partial<PageConfig> = {}) {
    this.config = { ...DEFAULTS, ...config };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): EditorState => this.state;
  getHeight = (): number => this.height;
  getTheme = (): 'light' | 'dark' => this.config.theme;
  private barColors: Partial<BarColors> | undefined;
  getBarColors = (): Partial<BarColors> | undefined => this.barColors;

  /** Colors for every bar of this editor. */
  setBarColors(colors: Partial<BarColors> | undefined): void {
    if (JSON.stringify(colors) === JSON.stringify(this.barColors)) return;
    this.barColors = colors;
    this.notify();
  }

  /** Runs a command on the current selection, which a tap on a native button does not lose. */
  run(name: 'setLink', value: LinkValue): void;
  run(name: 'insertMention', value: MentionValue): void;
  run(name: 'insertImage', value: ImageValue): void;
  run(name: 'updateImage', value: ImageUpdate): void;
  run(name: 'insertVideo', value: VideoValue): void;
  run(name: 'insertAudio', value: AudioValue): void;
  run(name: 'insertFile', value: FileValue): void;
  run(name: 'updateMedia', value: MediaUpdate): void;
  run(name: 'insertTable', value: TableValue): void;
  run(name: 'setColumnWidth', value: ColumnWidthValue): void;
  run(name: 'setTextColor' | 'setHighlight', value: ColorValue): void;
  run(name: 'align', value: AlignValue): void;
  run(name: 'setCropShape', value: CropShapeValue): void;
  run(name: PlainCommand): void;
  run(name: EditorCommand, value?: CommandValue): void {
    this.send({ type: 'command', name, value });
  }

  /** Lets the user pick photos, with the `images.pick` you gave, and adds them at the caret. */
  addImages(): Promise<void> {
    return this.images.add();
  }

  /** Adds photos you already have, for example from your own camera screen. They are uploaded like picked ones. */
  addPickedImages(images: PickedImage[]): void {
    this.images.startImages(images);
  }

  /** Lets the user pick a photo to take the place of the selected one. */
  replaceImage(): Promise<void> {
    return this.images.replace();
  }

  /** Lets the user pick videos, with the `videos.pick` you gave, and adds them at the caret. */
  addVideos(): Promise<void> {
    return this.images.add('video');
  }

  /** Adds videos you already have, for example from your own camera screen. They are uploaded like picked ones. */
  addPickedVideos(videos: PickedVideo[]): void {
    this.images.startVideos(videos);
  }

  /** Begins a recording, with the `audio.record` you gave: `editor.recording` then ends it. */
  recordAudio(): Promise<void> {
    const { audio } = this.images;
    return audio?.record ? this.recording.start(() => audio.record!()) : Promise.resolve();
  }

  /** Lets the user pick recordings, with the `audio.pick` you gave, and adds them at the caret. */
  addAudio(): Promise<void> {
    return this.images.add('audio');
  }

  addPickedAudio(recordings: PickedAudio[]): void {
    this.images.startAudio(recordings);
  }

  /** Lets the user pick files, with the `files.pick` you gave, and adds them at the caret. */
  addFiles(): Promise<void> {
    return this.images.add('file');
  }

  addPickedFiles(files: PickedFile[]): void {
    this.images.startFiles(files);
  }

  /**
   * Lets the user pick another video, recording or file to take the place of the selected one. It keeps the size, the side and the
   * caption. For one by its address: `run('updateMedia', { url })`.
   */
  async replaceMedia(): Promise<void> {
    const { media } = this.state;
    if (media) await this.images.replace(media.kind === 'player' ? 'video' : media.kind);
  }

  /** Hands an address to your `onLinkPress`. */
  openLink(url: string): void {
    this.callbacks.onLinkPress?.(url);
  }

  /** Tries again to store a photo, a video, a recording or a file: `state.image.id`, `state.media.id`. */
  retryUpload(id: string): void {
    this.images.retry(id);
  }

  /** @internal For what a screen reader says: the sign in the text is only seen. */
  onUploadFailed = (listener: (name: string) => void): (() => void) => {
    this.images.failures.add(listener);
    return () => void this.images.failures.delete(listener);
  };

  /** @internal */
  setImages(options: ImageOptions | undefined): void {
    const had = this.hasImages();
    this.images.options = options;
    if (had !== this.hasImages()) this.notify();
  }

  hasImages = (): boolean => !!this.images.options;

  /** @internal */
  setMedia(videos: VideoOptions | undefined, files: FileOptions | undefined, audio?: AudioOptions): void {
    const has = () => [this.hasVideos(), this.canPickVideos(), this.hasFiles(), this.canRecord(), this.canPickAudio()].join();
    const had = has();
    Object.assign(this.images, { videos, files, audio });
    if (had !== has()) this.notify();
  }

  hasVideos = (): boolean => !!this.images.videos;
  canPickVideos = (): boolean => !!this.images.videos?.pick;
  hasFiles = (): boolean => !!this.images.files;
  canRecord = (): boolean => !!this.images.audio?.record;
  canPickAudio = (): boolean => !!this.images.audio?.pick;

  /** @internal */
  setMentions(options: MentionOptions | undefined): void {
    this.mentions.options = options;
    this.configure({ mentionTriggers: options ? (options.triggers ?? ['@']).map((trigger) => [...trigger][0] ?? '').join('') : '' });
  }

  hasMentions = (): boolean => !!this.config.mentionTriggers;
  /** Who the user may mean by the mention being typed, for a list of your own. null while there is none to show. */
  getMentions = (): MentionSuggestions | null => this.mentions.suggestions;

  /** Puts one of `getMentions()` in the place of what was typed. */
  chooseMention({ id, label, value }: MentionItem): void {
    const { suggestions } = this.mentions;
    // A second tap, while the first is being carried out.
    if (!suggestions) return;
    this.mentions.close();
    this.run('insertMention', { id, label, value, trigger: suggestions.trigger });
  }

  /** Leaves what was typed as text. */
  closeMentions(): void {
    this.mentions.close();
  }

  /** Asks again, after the search failed. */
  retryMentions(): void {
    this.mentions.retry();
  }

  /** @internal */
  setComments(options: CommentOptions | undefined): void {
    this.comments.setOptions(options);
  }

  /** @internal */
  setCollaboration(options: CollaborationOptions | undefined): void {
    this.collaboration.setOptions(options);
  }

  /** The current HTML, with nothing still waiting to be reported. An empty document is ''. */
  getHTML(): Promise<string> {
    return this.ask((id) => ({ type: 'getHTML', id }));
  }

  /**
   * Puts other text in the same document, such as what an AI made of it. It is one step for Undo, `onChange` is called,
   * the comments stay, and it works in a shared document too.
   *
   * Give `from`, the text it was made from, and nothing is lost that was written since: when the document is not that
   * text any more, it stays as it is, and this gives `false`. So it does while a photo is uploaded, and where the user
   * may not write.
   */
  replaceHTML(html: string, { from }: { from?: string } = {}): Promise<boolean> {
    return this.ask((id) => ({ type: 'replaceHTML', id, html, from }));
  }

  private ask<T extends string | boolean>(question: (id: number) => ToPage): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.replies.delete(id);
        reject(new Error('The editor did not answer in time.'));
      }, REPLY_TIMEOUT);
      this.replies.set(id, { resolve: resolve as (value: string | boolean) => void, reject, timer });
      this.send(question(id));
    });
  }

  /**
   * Loads another document. For other text in the same one, use `replaceHTML`. Undo does not go back to the one before, and `onChange` is not called: what was typed there
   * in the last moment is not reported any more, so ask `getHTML()` first. The comments go with the document: give those
   * of this one, or it has none. A shared document is the server's: for another one, change the `room`.
   */
  setHTML(html: string, { comments = [] }: { comments?: CommentThread[] } = {}): void {
    if (this.config.shared) this.callbacks.onError?.('setHTML would replace the text for everyone who writes in it. For another document, change the room.');
    else this.load(html, comments);
  }

  private load(html: string, comments: CommentThread[]): void {
    const document = this.config.document + 1;
    this.config = { ...this.config, html, document };
    this.send({ type: 'setHTML', html, document });
    this.comments.load(comments);
  }

  setEditable(editable: boolean): void {
    this.configure({ editable });
  }

  /** @internal Changes options of a running editor. The text, the selection and the undo history stay. */
  configure(options: Partial<PageOptions>): void {
    const changed = difference(this.config, options);
    if (!changed) return;
    this.config = { ...this.config, ...changed };
    this.send({ type: 'configure', options: changed });
    if (changed.theme || changed.mentionTriggers !== undefined) this.notify();
  }

  focus(): void {
    // Android opens the keyboard only for the view that has the focus.
    this.page?.requestFocus?.();
    this.send({ type: 'focus' });
  }

  blur(): void {
    this.send({ type: 'blur' });
  }

  /** @internal How the view lays the page out; read when the page starts. */
  setAutoHeight(autoHeight: boolean): void {
    this.config = { ...this.config, autoHeight };
  }

  /** @internal */
  attach(page: PageHandle | null): void {
    this.page = page;
    if (page) {
      this.expectStart();
      return;
    }
    this.stop();
    // A page that starts again is there at once, and a recording goes on. Without one, nobody could end it.
    setTimeout(() => !this.page && this.recording.cancel(), 0);
  }

  /** @internal The page is gone (the system ended its process, or the view closed). */
  stop(): void {
    this.ready = false;
    this.started = null;
    clearTimeout(this.startTimer);
    this.images.stop();
    this.collaboration.ended();
    this.mentions.update(null);
    if (this.state.focused || this.state.image || this.state.media || this.state.uploading) {
      this.state = { ...this.state, focused: false, image: null, media: null, playing: false, crop: null, mention: null, comment: null, uploading: 0 };
      this.notify();
    }
    this.replies.forEach(({ reject, timer }) => {
      clearTimeout(timer);
      reject(new Error('The editor was closed.'));
    });
    this.replies.clear();
    this.queue = this.queue.filter((message) => message.type !== 'getHTML' && message.type !== 'replaceHTML');
  }

  /** @internal */
  receive(message: FromPage): void {
    switch (message.type) {
      case 'loaded':
        // Also after the system reloaded the page: `config.html` is the last text it reported.
        this.ready = false;
        this.started = this.config;
        this.post({ type: 'init', config: this.config });
        break;
      case 'ready': {
        this.ready = true;
        clearTimeout(this.startTimer);
        this.catchUp();
        this.comments.started();
        this.collaboration.started();
        const queued = this.queue;
        this.queue = [];
        queued.forEach((queuedMessage) => this.post(queuedMessage));
        this.callbacks.onReady?.();
        break;
      }
      case 'state':
        this.state = message.state;
        this.mentions.update(message.state.mention);
        this.notify();
        break;
      case 'change':
        // Of the document before, on its way while the app loaded another.
        if (message.document !== this.config.document) break;
        this.config = { ...this.config, html: message.html };
        this.callbacks.onChange?.(message.html);
        break;
      case 'height':
        this.height = message.height;
        this.notify();
        break;
      case 'html':
      case 'replaced': {
        const reply = this.replies.get(message.id);
        if (!reply) break;
        clearTimeout(reply.timer);
        this.replies.delete(message.id);
        reply.resolve(message.type === 'html' ? message.html : message.done);
        break;
      }
      case 'comments':
        if (message.document === this.config.document) this.comments.reported(message.seq, message.marks);
        break;
      case 'commentStarted':
        this.comments.quoted(message.quote, message.object);
        break;
      case 'commentPressed':
        this.comments.pressed(message.id);
        break;
      case 'commentAdded':
        this.comments.added(message.id, message.placed);
        break;
      case 'imageCancelled':
        this.images.cancelled(message.id);
        break;
      case 'imagePasted':
        // Without `images`, the app has nowhere to keep one.
        if (this.hasImages()) this.images.startImages([message.image]);
        break;
      case 'imageEdited':
        this.images.edited(message.id, message.image);
        break;
      case 'pictureNeeded':
        void this.images.read(message.url);
        break;
      case 'socketOpen':
      case 'socketSend':
      case 'socketClose':
      case 'collaboration':
      case 'documentState':
      case 'threads':
        this.collaboration.receive(message);
        break;
      case 'link':
        this.callbacks.onLinkPress?.(message.url);
        break;
      case 'mention':
        this.mentions.options?.onPress?.({ id: message.id, text: message.text });
        break;
      case 'error':
        this.comments.failed();
        this.callbacks.onError?.(message.message);
        break;
    }
  }

  /** The page takes a moment to start. What the app set meanwhile was not in its `init`. */
  private catchUp(): void {
    const { started, config } = this;
    if (!started) return;
    this.started = null;
    if (config.document !== started.document) this.post({ type: 'setHTML', html: config.html, document: config.document });
    const { editable, placeholder, theme, label, css, fontScale, mentionTriggers, shared } = config;
    const changed = difference(started, { editable, placeholder, theme, label, css, fontScale, mentionTriggers, shared });
    if (changed) this.post({ type: 'configure', options: changed });
  }

  private expectStart(): void {
    clearTimeout(this.startTimer);
    this.startTimer = setTimeout(() => {
      if (!this.ready) this.callbacks.onError?.('The editor did not start. The WebView on this device may be too old.');
    }, START_TIMEOUT);
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }

  private send(message: ToPage): void {
    if (this.ready) this.post(message);
    // The text and the options are in `config`, which `init` and `catchUp` send.
    else if (message.type !== 'setHTML' && message.type !== 'configure') this.queue.push(message);
  }

  private post(message: ToPage): void {
    this.page?.injectJavaScript(scriptFor(message));
  }
}
