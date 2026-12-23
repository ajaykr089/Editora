import {
  INITIAL_STATE,
  scriptFor,
  type EditorCommand,
  type EditorState,
  type FromPage,
  type LinkValue,
  type PageConfig,
  type ToPage,
} from './protocol';

/** The part of a WebView the controller drives. */
export interface PageHandle {
  injectJavaScript(script: string): void;
  requestFocus?(): void;
}

export interface EditorCallbacks {
  onChange?: (html: string) => void;
  onReady?: () => void;
  /** A link was tapped while the editor is read-only. */
  onLinkPress?: (url: string) => void;
  onError?: (message: string) => void;
}

const REPLY_TIMEOUT = 5000;

/** One editor: its state, its commands, and the messages to and from the page that runs it. */
export class EditorController {
  callbacks: EditorCallbacks = {};
  private page: PageHandle | null = null;
  private ready = false;
  private state = INITIAL_STATE;
  private height = 0;
  /** What was asked for before the page was ready, in order. */
  private queue: ToPage[] = [];
  private listeners = new Set<() => void>();
  private replies = new Map<number, { resolve: (html: string) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private nextId = 1;

  constructor(private config: PageConfig) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = (): EditorState => this.state;
  getHeight = (): number => this.height;

  /** Runs a command on the current selection, which a tap on a native button does not lose. */
  run(name: EditorCommand, value?: LinkValue): void {
    this.send({ type: 'command', name, value });
  }

  /** The current HTML, with nothing still waiting to be reported. An empty document is ''. */
  getHTML(): Promise<string> {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.replies.delete(id);
        reject(new Error('The editor did not answer in time.'));
      }, REPLY_TIMEOUT);
      this.replies.set(id, { resolve, reject, timer });
      this.send({ type: 'getHTML', id });
    });
  }

  /** Replaces the document. Does not call onChange. */
  setHTML(html: string): void {
    this.config = { ...this.config, html };
    this.send({ type: 'setHTML', html });
  }

  setEditable(editable: boolean): void {
    if (editable === this.config.editable) return;
    this.config = { ...this.config, editable };
    this.send({ type: 'setEditable', editable });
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
    if (!page) this.stop();
  }

  /** @internal The page is gone (the system ended its process, or the view closed). */
  stop(): void {
    this.ready = false;
    this.replies.forEach(({ reject, timer }) => {
      clearTimeout(timer);
      reject(new Error('The editor was closed.'));
    });
    this.replies.clear();
    this.queue = this.queue.filter((message) => message.type !== 'getHTML');
  }

  /** @internal */
  receive(message: FromPage): void {
    switch (message.type) {
      case 'loaded':
        // Also after the system reloaded the page: `config.html` is the last text it reported.
        this.ready = false;
        this.post({ type: 'init', config: this.config });
        break;
      case 'ready': {
        this.ready = true;
        const queued = this.queue;
        this.queue = [];
        queued.forEach((queuedMessage) => this.post(queuedMessage));
        this.callbacks.onReady?.();
        break;
      }
      case 'state':
        this.state = message.state;
        this.notify();
        break;
      case 'change':
        this.config = { ...this.config, html: message.html };
        this.callbacks.onChange?.(message.html);
        break;
      case 'height':
        this.height = message.height;
        this.notify();
        break;
      case 'html': {
        const reply = this.replies.get(message.id);
        if (!reply) break;
        clearTimeout(reply.timer);
        this.replies.delete(message.id);
        reply.resolve(message.html);
        break;
      }
      case 'link':
        this.callbacks.onLinkPress?.(message.url);
        break;
      case 'error':
        this.callbacks.onError?.(message.message);
        break;
    }
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }

  private send(message: ToPage): void {
    if (this.ready) this.post(message);
    // `init` already carries the text and whether it can be edited.
    else if (message.type !== 'setHTML' && message.type !== 'setEditable') this.queue.push(message);
  }

  private post(message: ToPage): void {
    this.page?.injectJavaScript(scriptFor(message));
  }
}
