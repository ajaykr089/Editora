/** What was said about the text, and by whom. The document only holds which text it is about. */
import type { CommentMark, ToPage } from './protocol';

/** These are the web editor's: threads saved by one can be loaded in the other. */
export interface CommentUser {
  /** What your server knows the person by. With one on both sides, only the author can edit or delete what they wrote. */
  id?: string;
  name: string;
  /** The address of a picture. Without one, the first letters of the name are shown. */
  avatar?: string;
}

export interface CommentReply {
  id: string;
  author: CommentUser;
  text: string;
  /** ISO time. */
  createdAt: string;
  editedAt?: string;
}

export interface CommentThread extends CommentReply {
  /** The `id` of the highlighted text in the HTML. Missing for a note about the whole document. */
  anchorId?: string;
  /** The text that was selected, or what a picture, a video, a recording or a file is called. */
  quote?: string;
  resolved: boolean;
  resolvedAt?: string;
  resolvedBy?: CommentUser;
  replies: CommentReply[];
}

export interface CommentsChange {
  /** `document`: Undo, or an edit of the text, brought a comment back, or resolved or reopened it. */
  reason: 'create' | 'reply' | 'edit' | 'resolve' | 'reopen' | 'delete' | 'document';
  threadId?: string;
}

export interface CommentOptions {
  /** Who is commenting. */
  currentUser?: CommentUser | string;
  /** The comments saved with `initialHTML`. Later changes are ignored: use `editor.comments.set()`. */
  initialThreads?: CommentThread[];
  /** After every change by the user, with all of them. Save them, and the HTML: the highlights are in there. */
  onChange?: (threads: CommentThread[], change: CommentsChange) => void;
  /** Who may edit and delete what someone wrote. By default its author, or anyone when there are no ids. */
  canModify?: (author: CommentUser, user: CommentUser) => boolean;
  /** The comments can be read, and nothing else. */
  readOnly?: boolean;
}

/** What is open above the toolbar. */
export type CommentPanel = { view: 'list' } | { view: 'thread'; id: string } | { view: 'new'; quote: string | null; object?: CommentMark['object'] };

interface Entry {
  thread: CommentThread;
  /** Deleted together with its highlight. Undo brings both back. */
  deleted?: boolean;
  /** As the others have it, when the document is shared. */
  shared?: CommentThread;
}

const SAFE_ID = /^[A-Za-z0-9_:.-]{1,200}$/;
const isId = (value: unknown): value is string => typeof value === 'string' && SAFE_ID.test(value);
const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(new Date(value).getTime());
const trimmed = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

function toUser(value: unknown): CommentUser | null {
  const raw = (typeof value === 'string' ? { name: value } : value ?? {}) as Record<string, unknown>;
  const name = trimmed(raw.name);
  if (!name) return null;
  const user: CommentUser = { name };
  if (raw.id !== undefined && raw.id !== null && raw.id !== '') user.id = String(raw.id);
  const avatar = trimmed(raw.avatar);
  if (/^(https?:\/\/|data:image\/)/i.test(avatar)) user.avatar = avatar;
  return user;
}

const NOBODY: CommentUser = { name: 'User' };

function toReply(value: unknown, id: string, now: string): CommentReply | null {
  const raw = value as Record<string, unknown>;
  const text = trimmed(raw?.text);
  if (!text) return null;
  const reply: CommentReply = { id, author: toUser(raw.author) ?? NOBODY, text, createdAt: isTime(raw.createdAt) ? raw.createdAt : now };
  if (isTime(raw.editedAt)) reply.editedAt = raw.editedAt;
  return reply;
}

/** Threads as they come from a server: what cannot be shown is left out. */
export function toThreads(input: unknown): CommentThread[] {
  const now = new Date().toISOString();
  const threads = new Map<string, CommentThread>();
  for (const value of Array.isArray(input) ? input : []) {
    const id = value?.id;
    const first = isId(id) && !threads.has(id) ? toReply(value, id, now) : null;
    if (!first) continue;
    const thread: CommentThread = { ...first, resolved: value.resolved === true, replies: [] };
    if (isId(value.anchorId)) thread.anchorId = value.anchorId;
    const quote = trimmed(value.quote);
    if (quote) thread.quote = quote;
    if (thread.resolved) {
      if (isTime(value.resolvedAt)) thread.resolvedAt = value.resolvedAt;
      const by = toUser(value.resolvedBy);
      if (by) thread.resolvedBy = by;
    }
    const ids = new Set<string>();
    (Array.isArray(value.replies) ? value.replies : []).forEach((raw: { id?: unknown }, index: number) => {
      let replyId = isId(raw?.id) ? raw.id : `${id}-reply-${index + 1}`;
      while (ids.has(replyId)) replyId += '-x';
      const reply = toReply(raw, replyId, now);
      if (!reply) return;
      ids.add(replyId);
      thread.replies.push(reply);
    });
    threads.set(id, thread);
  }
  return [...threads.values()];
}

const newId = (what: string) => `${what}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

interface Hooks {
  send: (message: ToPage) => void;
  changed: () => void;
  isFocused: () => boolean;
  focus: () => void;
  blur: () => void;
  /** False while a shared document is not there, or for someone who can only read it. */
  isOpen: () => boolean;
  /** For the others who write in the same document. */
  share: (set: CommentThread[], removed: string[], before?: CommentThread[]) => void;
}

/** The comments of one editor: `editor.comments`. */
export class Comments {
  private options: CommentOptions | undefined;
  private entries = new Map<string, Entry>();
  /** Those whose text is in the document, in its order. null until the page has told. */
  private marks: CommentMark[] | null = null;
  private seq = 0;
  private visible: CommentThread[] = [];
  private panel: CommentPanel | null = null;
  private drafts = new Map<string, string>();
  /** The text had the focus when the panel opened, and gets it back. */
  private returns = false;
  /** Waits for the page to mark the text. */
  private posting: Entry | null = null;

  constructor(private hooks: Hooks) {}

  /** @internal */
  setOptions(options: CommentOptions | undefined): void {
    const before = this.options;
    this.options = options;
    if (!before && options) {
      if (options.initialThreads && !this.entries.size) this.set(options.initialThreads);
      else this.align([...this.entries.values()]);
    }
    if (!before !== !options || before?.readOnly !== options?.readOnly) {
      if (!options) this.panel = null;
      this.hooks.changed();
    }
  }

  isOn = (): boolean => !!this.options;
  canWrite = (): boolean => !!this.options && !this.options.readOnly && this.hooks.isOpen();
  canModify(author: CommentUser): boolean {
    if (!this.canWrite()) return false;
    const { user } = this;
    if (this.options!.canModify) return this.options!.canModify(author, user);
    return !author.id || !user.id || author.id === user.id;
  }

  private get user(): CommentUser {
    return toUser(this.options?.currentUser) ?? NOBODY;
  }

  /** All of them, for saving: also those whose text is not in the document now, which Undo may bring back. */
  getAll(): CommentThread[] {
    return [...this.entries.values()].filter(({ deleted }) => !deleted).map(({ thread }) => thread);
  }

  /** Those to show: in the order of the text, then the notes about the whole document. */
  getVisible = (): CommentThread[] => this.visible;
  /** What the comment is on, when that is not text. */
  getObject = (id: string): CommentMark['object'] => this.marks?.find((mark) => mark.id === id)?.object;
  getPanel = (): CommentPanel | null => this.panel;

  /** Takes the place of all there are. `onChange` is not called. */
  set(threads: CommentThread[]): void {
    this.entries = new Map(toThreads(threads).map((thread) => [thread.id, { thread }]));
    this.align([...this.entries.values()]);
  }

  /** Adds a thread, or takes in a newer version: for what other people write meanwhile. `onChange` is not called. */
  upsert(thread: CommentThread): void {
    const [known] = toThreads([thread]);
    if (!known) return;
    const entry = { thread: known };
    this.entries.set(known.id, entry);
    this.align([entry]);
  }

  /** Takes a thread away that someone else deleted. `onChange` is not called. */
  remove(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    this.align([]);
  }

  /** Begins a comment on the selected text, picture, video, recording or file. Without a selection, it opens the comment the caret is in, or all of them. */
  start(): void {
    if (this.canWrite()) this.hooks.send({ type: 'startComment' });
    else this.open();
  }

  /** Shows a thread, or without an id all of them. */
  open(id?: string): void {
    if (!this.options) return;
    if (id && !this.visible.some((thread) => thread.id === id)) return;
    // Its text comes into view. Going back to the caret would lose that place.
    if (id && this.panel?.view === 'list') this.returns = false;
    this.show(id ? { view: 'thread', id } : { view: 'list' });
  }

  /** Begins a note about the whole document. */
  startNote(): void {
    if (this.canWrite()) this.show({ view: 'new', quote: null });
  }

  close(): void {
    if (!this.panel) return;
    const { returns } = this;
    this.show(null);
    this.returns = false;
    if (returns) this.hooks.focus();
  }

  private show(panel: CommentPanel | null): void {
    const before = this.panel;
    if (before?.view === 'new' && panel?.view !== 'new') this.hooks.send({ type: 'cancelComment' });
    if (!before && panel) {
      this.returns = this.hooks.isFocused();
      // The field of a new comment takes the focus itself, and the keyboard stays.
      if (this.returns && panel.view !== 'new') this.hooks.blur();
    }
    this.panel = panel;
    const shown = panel?.view === 'thread' ? panel.id : null;
    if (shown !== (before?.view === 'thread' ? before.id : null)) this.hooks.send({ type: 'showComment', id: shown });
    this.hooks.changed();
  }

  /** Text that was typed and not sent: of a thread, or of the new comment. */
  getDraft(id = ''): string {
    return this.drafts.get(id) ?? '';
  }

  setDraft(text: string, id = ''): void {
    if (text) this.drafts.set(id, text);
    else this.drafts.delete(id);
  }

  /** Adds the comment that `start()` or `startNote()` began. */
  post(text: string): void {
    const { panel } = this;
    if (panel?.view !== 'new' || !text.trim() || !this.canWrite() || this.posting) return;
    const thread: CommentThread = { id: newId('comment'), author: this.user, text: text.trim(), createdAt: new Date().toISOString(), resolved: false, replies: [] };
    if (panel.quote === null) {
      this.entries.set(thread.id, { thread });
      this.align([]);
      this.posted('create', thread.id);
      return;
    }
    if (panel.quote) thread.quote = panel.quote;
    thread.anchorId = newId('comment-anchor');
    this.posting = { thread };
    this.hooks.send({ type: 'addComment', id: thread.id, anchorId: thread.anchorId });
  }

  /** @internal The page has marked the text, or found it gone: what was written is then kept as a note. */
  added(id: string, placed: boolean): void {
    const entry = this.posting;
    if (entry?.thread.id !== id) return;
    this.posting = null;
    if (!placed) delete entry.thread.anchorId;
    this.entries.set(id, entry);
    // Until the page tells, it stands with the others.
    if (placed) this.marks = [...(this.marks ?? []), { id, resolved: false, object: this.panel?.view === 'new' ? this.panel.object : undefined }];
    this.align([]);
    this.posted('create', id);
  }

  /** @internal The page could not do something. What was typed is still there, to send again. */
  failed(): void {
    this.posting = null;
  }

  private posted(reason: 'create', id: string): void {
    this.drafts.delete('');
    this.emit(reason, id);
    if (this.panel?.view === 'new') this.close();
  }

  reply(id: string, text: string): void {
    const reply = { id: newId('reply'), author: this.user, text: text.trim(), createdAt: new Date().toISOString() };
    if (!reply.text) return;
    this.change(id, 'reply', (thread) => ({ ...thread, replies: [...thread.replies, reply] }));
    this.drafts.delete(id);
  }

  /** Of a reply, or of the comment itself. */
  edit(id: string, text: string, replyId?: string): void {
    const edited = { text: text.trim(), editedAt: new Date().toISOString() };
    if (!edited.text) return;
    this.change(id, 'edit', (thread) =>
      replyId ? { ...thread, replies: thread.replies.map((reply) => (reply.id === replyId ? { ...reply, ...edited } : reply)) } : { ...thread, ...edited },
    );
  }

  resolve(id: string): void {
    this.change(id, 'resolve', (thread) => ({ ...thread, resolved: true, resolvedAt: new Date().toISOString(), resolvedBy: this.user }));
  }

  reopen(id: string): void {
    this.change(id, 'reopen', ({ resolvedAt, resolvedBy, ...thread }) => ({ ...thread, resolved: false }));
  }

  /** A reply, or the thread. That of a thread on text can be undone, like a change of the text. */
  delete(id: string, replyId?: string): void {
    if (replyId) {
      this.change(id, 'delete', (thread) => ({ ...thread, replies: thread.replies.filter((reply) => reply.id !== replyId) }));
      return;
    }
    const entry = this.entries.get(id);
    if (!entry || !this.canWrite()) return;
    // Kept: Undo may bring it back, and someone's change to it may still be on its way.
    entry.deleted = true;
    this.align(entry.thread.anchorId ? [entry] : [], true);
    this.emit('delete', id);
  }

  private change(id: string, reason: CommentsChange['reason'], change: (thread: CommentThread) => CommentThread): void {
    const entry = this.entries.get(id);
    if (!entry || !this.canWrite()) return;
    const before = entry.thread;
    entry.thread = change(before);
    if (before.resolved !== entry.thread.resolved && before.anchorId) this.align([entry], true);
    else this.refresh();
    this.emit(reason, id);
  }

  private emit(reason: CommentsChange['reason'], threadId: string): void {
    this.options?.onChange?.(this.getAll(), { reason, threadId });
    const entry = this.entries.get(threadId);
    // The highlight is part of the text, and gets to the others by itself. What Undo does to it they see there too.
    if (reason === 'document' && entry?.shared) return;
    if (entry && !entry.deleted) {
      const before = entry.shared ? [entry.shared] : [];
      entry.shared = entry.thread;
      this.hooks.share([entry.thread], [], before);
    } else {
      if (entry) entry.shared = undefined;
      this.hooks.share([], [threadId]);
    }
  }

  /** @internal What others have changed, or, as a shared document is entered, all there is. */
  received({ first, set, removed }: { first: boolean; set: CommentThread[]; removed: string[] }): void {
    const threads = toThreads(set);
    // Changed there before it was known to be deleted here.
    const late = first ? [] : threads.filter(({ id }) => this.entries.get(id)?.deleted).map(({ id }) => id);
    threads.forEach((thread) => late.includes(thread.id) || this.entries.set(thread.id, { thread, shared: thread }));
    if (late.length) this.hooks.share([], late);
    removed.forEach((id) => this.entries.delete(id));
    if (first) {
      const theirs = new Set(threads.map(({ id }) => id));
      const mine: CommentThread[] = [];
      this.entries.forEach((entry, id) => {
        if (theirs.has(id)) return;
        // Someone deleted it while there was no connection. The others are new to the document.
        if (entry.shared || entry.deleted) this.entries.delete(id);
        else if (this.hooks.isOpen()) {
          entry.shared = entry.thread;
          mine.push(entry.thread);
        }
      });
      this.hooks.share(mine, []);
    }
    this.align([]);
  }

  /** Makes the document follow in `entries`. What it reported before no longer counts. */
  private align(entries: Entry[], record = false): void {
    this.seq += 1;
    this.tell(entries, record);
    entries.forEach(({ thread, deleted }) => {
      if (deleted) this.marks = this.marks?.filter(({ id }) => id !== thread.id) ?? null;
      else this.marks?.forEach((mark) => mark.id === thread.id && (mark.resolved = thread.resolved));
    });
    this.refresh();
  }

  private tell(entries: Entry[], record: boolean): void {
    // Without comments, their highlights are to the page like other text.
    if (!this.options) return;
    const known = [...this.entries.values()].flatMap(({ thread: { id, anchorId } }) => (anchorId ? [{ id, anchorId }] : []));
    const set = entries.filter(({ thread }) => thread.anchorId).map(({ thread: { id, resolved }, deleted }) => ({ id, resolved, removed: deleted }));
    this.hooks.send({ type: 'comments', seq: this.seq, known, set, record });
  }

  /** @internal The page starts, again if the system had ended it: it learns all there is. */
  started(): void {
    this.posting = null;
    if (!this.options) return;
    this.tell([...this.entries.values()], false);
    this.hooks.send({ type: 'showComment', id: this.panel?.view === 'thread' ? this.panel.id : null });
    // The text a new comment was for is selected no more. What was typed is still in the draft.
    if (this.panel?.view === 'new' && this.panel.quote !== null) this.show(null);
  }

  /** @internal Another document takes the place of the one before, with its own comments. */
  load(threads: CommentThread[]): void {
    this.marks = null;
    this.posting = null;
    this.drafts.clear();
    if (this.panel) this.show(null);
    this.returns = false;
    this.set(threads);
  }

  /** @internal What the document holds. It has the last word: Undo can take away a comment, or bring one back. */
  reported(seq: number, marks: CommentMark[]): void {
    if (seq !== this.seq || !this.options) return;
    this.marks = marks;
    let changed: string | undefined;
    marks.forEach(({ id, resolved }) => {
      const entry = this.entries.get(id);
      if (!entry || (!entry.deleted && entry.thread.resolved === resolved)) return;
      entry.deleted = false;
      entry.thread = { ...entry.thread, resolved };
      // Someone else did, and the text was here before the comment was.
      if (resolved && entry.shared?.resolved) entry.thread = { ...entry.thread, resolvedAt: entry.shared.resolvedAt, resolvedBy: entry.shared.resolvedBy };
      if (!resolved) {
        delete entry.thread.resolvedAt;
        delete entry.thread.resolvedBy;
      }
      changed = id;
    });
    this.refresh();
    if (changed) this.emit('document', changed);
  }

  private refresh(): void {
    const threads = this.getAll();
    const place = new Map(this.marks?.map(({ id }, index) => [id, index]));
    const onText = threads.filter(({ id, anchorId }) => anchorId && (!this.marks || place.has(id)));
    if (this.marks) onText.sort((a, b) => place.get(a.id)! - place.get(b.id)!);
    const notes = threads.filter(({ anchorId }) => !anchorId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    this.visible = [...onText, ...notes];
    const { panel } = this;
    if (panel?.view === 'thread' && !this.visible.some(({ id }) => id === panel.id)) this.show({ view: 'list' });
    else this.hooks.changed();
  }

  /** @internal */
  pressed(id: string | null): void {
    this.open(id ?? undefined);
  }

  /** @internal */
  quoted(quote: string, object?: CommentMark['object']): void {
    if (this.canWrite()) this.show({ view: 'new', quote, object });
  }
}
