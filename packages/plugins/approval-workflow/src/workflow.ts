import { getCleanEditorHTML } from '../../shared/editorOutput';
import { whilePageLives } from '../../shared/whilePageLives';
import { sha256 } from './sha256';
import type {
  ApprovalComment, ApprovalSignoff, ApprovalStatus, ApprovalUser, ApprovalWorkflowLabels, ApprovalWorkflowPluginOptions, ApprovalWorkflowState,
} from './types';

export const LABELS: Required<ApprovalWorkflowLabels> = {
  panelTitle: 'Approval',
  panelAriaLabel: 'Approval workflow',
  statusLabel: 'Status',
  statusDraftText: 'Draft',
  statusReviewText: 'In review',
  statusApprovedText: 'Approved',
  requestReviewText: 'Request review',
  approveText: 'Approve',
  requestChangesText: 'Request changes',
  reopenDraftText: 'Reopen',
  addCommentText: 'Add comment',
  actorLabel: 'Your name',
  actorPlaceholder: 'Name to sign with',
  signingAsText: 'Signing as',
  commentLabel: 'Comment',
  commentPlaceholder: 'A note to go with your decision',
  closeText: 'Close',
  commentsHeading: 'Activity',
  signoffsHeading: 'Sign-offs',
  noCommentsText: 'Nothing here yet.',
  noSignoffsText: 'Nobody has approved this yet.',
  summaryPrefix: '',
  lockedSuffix: 'Locked for editing',
  shortcutText: '',
  approveCommentRequiredText: 'Write a comment to approve.',
  nameRequiredText: 'Enter your name first.',
  alreadyApprovedText: 'You have already approved this text.',
  notAllowedText: 'You can comment on this document, but not approve it.',
  withdrawnText: 'No longer counts',
  contentChangedText: 'The text here is not exactly the text that was approved.',
  openSuggestionsText: 'There are still suggested changes in the text that nobody has accepted or rejected.',
};

export type Refusal = 'name' | 'comment' | 'again' | 'not-allowed' | 'approved';

interface Entry {
  author?: string;
  comment?: string;
}

const CHECK_DELAY = 200;
const clean = (value: string) => value.replace(/\u00A0/g, ' ').replace(/[^\S\n]+/g, ' ').trim();
const now = () => new Date().toISOString();
let sequence = 0;
const makeId = (kind: string) => `approval-${kind}-${Date.now().toString(36)}-${(++sequence).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const statusOf = (value: unknown): ApprovalStatus => (value === 'review' || value === 'approved' ? value : 'draft');

/**
 * The document without the marks editing leaves in it: which picture or cell is selected, which words have a comment
 * thread, and the wrapper a table gets when somebody clicks in it. None of them changes what was approved.
 */
function substance(html: string): string {
  // Nothing in a <template> runs or loads.
  const template = document.createElement('template');
  template.innerHTML = html;
  const body = template.content;
  body.querySelectorAll('.rte-comment, [data-comment-id]').forEach((anchor) => {
    if (anchor.tagName === 'SPAN' || anchor.tagName === 'MARK') anchor.replaceWith(...Array.from(anchor.childNodes));
  });
  body.querySelectorAll('div.rte-table-wrapper:not([style])').forEach((wrapper) => wrapper.replaceWith(...Array.from(wrapper.childNodes)));
  body.querySelectorAll('[class], [contenteditable]').forEach((element) => {
    element.removeAttribute('contenteditable');
    const classes = Array.from(element.classList).filter((name) => !/^(?:active|focused|(?:.*-)?selected(?:-.*)?)$/.test(name));
    if (classes.length) element.setAttribute('class', classes.join(' '));
    else element.removeAttribute('class');
  });
  body.normalize();
  return template.innerHTML;
}

const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
const records = (value: unknown): Array<Record<string, unknown>> => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : []);

/** A saved state comes from a server or a file: take from it only what has the right shape. */
function readState(raw: unknown, limit: number): Pick<ApprovalWorkflowState, 'status' | 'comments' | 'signoffs' | 'updatedAt'> {
  const from = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const person = (item: Record<string, unknown>) => ({ author: text(item.author) ?? '', ...(text(item.authorId) ? { authorId: text(item.authorId) } : {}) });
  return {
    status: statusOf(from.status),
    updatedAt: text(from.updatedAt) ?? now(),
    comments: records(from.comments).slice(-limit).map((item): ApprovalComment => ({
      id: text(item.id) ?? makeId('comment'),
      ...person(item),
      message: text(item.message) ?? '',
      kind: item.kind === 'system' ? 'system' : 'comment',
      createdAt: text(item.createdAt) ?? '',
    })),
    signoffs: records(from.signoffs).slice(-limit).map((item): ApprovalSignoff => ({
      id: text(item.id) ?? makeId('signoff'),
      ...person(item),
      createdAt: text(item.createdAt) ?? '',
      ...(text(item.comment) ? { comment: text(item.comment) } : {}),
      ...(text(item.contentHash) ? { contentHash: text(item.contentHash) } : {}),
      ...(text(item.withdrawnAt) ? { withdrawnAt: text(item.withdrawnAt) } : {}),
    })),
  };
}

/** The approval of the document in one editor. */
export class Workflow {
  content!: HTMLElement;
  /** Redraws whatever shows the workflow. `message` is something to announce. */
  onChange: ((message?: string) => void) | null = null;
  status: ApprovalStatus;
  comments: ApprovalComment[];
  signoffs: ApprovalSignoff[];
  locked = false;
  contentChanged = false;

  private updatedAt: string;
  /** What was signed off, once the text in the editor has been seen to be just that. */
  private approved: string | null = null;
  /** The exact HTML the sign-offs were given for. Every one of them has its hash. */
  private signed: string | null = null;
  private lastHtml: string | null = null;
  private edited = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private observer: MutationObserver;
  private before: { editable: string | null; readonly: string | null; tabindex: string | null } | null = null;

  constructor(content: HTMLElement, public options: ApprovalWorkflowPluginOptions) {
    const { status, comments, signoffs, updatedAt } = options.state ? readState(options.state, this.limit) : readState({ status: options.defaultStatus }, this.limit);
    this.status = status;
    this.comments = comments;
    this.signoffs = signoffs;
    this.updatedAt = updatedAt;
    this.observer = new MutationObserver((changes) => {
      if (this.locked && changes.some((change) => change.type === 'attributes' && change.target === this.content)) this.holdLock();
      this.scheduleCheck();
    });
    this.attach(content);
  }

  /** Takes on an editor's text element: at the start, and when the editor makes itself a new one. */
  attach(content: HTMLElement): void {
    if (this.content === content && content.hasAttribute('data-approval-status')) return;
    if (this.content) this.detach();
    this.content = content;
    this.observer.observe(content, { childList: true, subtree: true, characterData: true, attributes: true });
    content.addEventListener('input', this.onInput);
    content.addEventListener('keydown', this.onKeydown);
    this.apply();
    this.check(true);
    // For the toolbar, which greys its buttons out when the text is locked.
    this.announce();
  }

  detach(): void {
    clearTimeout(this.timer);
    this.observer.disconnect();
    this.content.removeEventListener('input', this.onInput);
    this.content.removeEventListener('keydown', this.onKeydown);
    this.unlock();
    this.content.classList.remove('rte-approval-locked-editor');
    this.content.removeAttribute('data-approval-status');
    this.content.removeAttribute('data-approval-locked');
  }

  get labels(): Required<ApprovalWorkflowLabels> {
    return { ...LABELS, ...this.options.labels };
  }

  get required(): number {
    return Math.max(1, Math.floor(Number(this.options.requiredApprovals) || 1));
  }

  private get limit(): number {
    return Math.max(10, Math.min(500, Number(this.options.maxHistoryEntries ?? 120) || 120));
  }

  /** The sign-offs that count now. */
  get active(): ApprovalSignoff[] {
    return this.signoffs.filter((signoff) => !signoff.withdrawnAt);
  }

  get user(): ApprovalUser | null {
    const { user } = this.options;
    const current = typeof user === 'function' ? user() : user;
    const name = clean(String(current?.name ?? ''));
    return name ? { name, ...(current!.id !== undefined ? { id: String(current!.id) } : {}) } : null;
  }

  /** The name to record: the signed-in user's, whatever name was passed along. */
  private personFor(author?: string): ApprovalUser | null {
    if (this.options.user) return this.user;
    const name = this.normalize(author ?? '') || clean(this.options.defaultActor ?? '');
    return name ? { name } : null;
  }

  get mayApprove(): boolean {
    const { canApprove = true } = this.options;
    return typeof canApprove === 'function' ? Boolean(canApprove(this.user)) : canApprove !== false;
  }

  private normalize(value: string): string {
    return (this.options.normalizeText ?? clean)(String(value ?? ''));
  }

  get hasOpenSuggestions(): boolean {
    return this.content.querySelector('.rte-track-insert, .rte-track-delete, [data-track-change]') !== null;
  }

  // ---- What people do

  approve({ author, comment }: Entry): Refusal | null {
    this.check();
    if (!this.mayApprove) return 'not-allowed';
    if (this.status === 'approved') return 'approved';
    const person = this.personFor(author);
    if (!person) return 'name';
    const note = this.normalize(comment ?? '');
    if (this.options.requireCommentOnApprove && !note) return 'comment';
    const key = (id: string | undefined, name: string) => (id !== undefined ? `id ${id}` : `name ${name.toLowerCase()}`);
    // Sign-offs restored for some other text do not stand in the way here, and do not add up with this one.
    if (!this.contentChanged && this.active.some((signoff) => key(signoff.authorId, signoff.author) === key(person.id, person.name))) return 'again';

    if (this.contentChanged) this.withdraw();
    const html = getCleanEditorHTML(this.content);
    // A click in a table leaves a wrapper in the HTML. The next approver still signs the same text, so the same hash.
    this.signed ??= html;
    this.signoffs.push({
      id: makeId('signoff'),
      author: person.name,
      ...(person.id !== undefined ? { authorId: person.id } : {}),
      ...(note ? { comment: note } : {}),
      createdAt: now(),
      contentHash: sha256(this.signed),
    });
    this.signoffs = this.signoffs.slice(-this.limit);
    this.approved = substance(html);
    this.lastHtml = html;
    this.edited = false;
    const done = this.active.length >= this.required;
    this.status = done ? 'approved' : 'review';
    this.commit(done ? 'Approved.' : `${this.active.length} of ${this.required} approvals.`);
    return null;
  }

  requestReview(entry: Entry = {}): boolean {
    return this.move('review', 'Review requested.', entry);
  }

  /** Back to draft: "Request changes" during a review, "Reopen" after an approval. */
  reopen(entry: Entry = {}): boolean {
    return this.move('draft', this.status === 'approved' ? 'Reopened as a draft.' : 'Returned to draft.', entry);
  }

  private move(status: ApprovalStatus, message: string, { author, comment }: Entry): boolean {
    if (this.status === status) return false;
    if (status === 'draft' || this.status === 'approved') this.withdraw();
    this.status = status;
    this.log(message, author, 'system');
    const note = this.normalize(comment ?? '');
    if (note) this.log(note, author, 'comment');
    this.commit(message);
    return true;
  }

  comment({ author, comment }: Entry): boolean {
    const message = this.normalize(comment ?? '');
    if (!message) return false;
    this.log(message, author, 'comment');
    this.commit('Comment added.');
    return true;
  }

  private log(message: string, author: string | undefined, kind: ApprovalComment['kind']): void {
    const person = this.personFor(author);
    this.comments.push({
      id: makeId('comment'),
      author: person?.name ?? 'system',
      ...(person?.id !== undefined ? { authorId: person.id } : {}),
      message,
      kind,
      createdAt: now(),
    });
    this.comments = this.comments.slice(-this.limit);
  }

  private withdraw(): void {
    const at = now();
    this.active.forEach((signoff) => (signoff.withdrawnAt = at));
    this.approved = null;
    this.signed = null;
    this.contentChanged = false;
  }

  // ---- The state

  get state(): ApprovalWorkflowState {
    this.check();
    return this.snapshot();
  }

  private snapshot(): ApprovalWorkflowState {
    return {
      status: this.status,
      locked: this.locked,
      comments: this.comments.map((item) => ({ ...item })),
      signoffs: this.signoffs.map((item) => ({ ...item })),
      updatedAt: this.updatedAt,
      ...(this.contentChanged ? { contentChanged: true } : {}),
    };
  }

  /** Continues from a saved state. It is not reported to `onStateChange`: whoever passes it has it already. */
  restore(raw: unknown): void {
    Object.assign(this, readState(raw, this.limit));
    this.approved = null;
    this.signed = null;
    this.contentChanged = false;
    this.edited = false;
    this.apply();
    this.check(true);
    this.announce();
    this.onChange?.();
  }

  /** New options apply at once. */
  refresh(): void {
    this.apply();
    this.announce();
    this.onChange?.();
  }

  private commit(message?: string): void {
    this.updatedAt = now();
    this.apply();
    this.announce();
    this.onChange?.(message);
    try {
      this.options.onStateChange?.(this.snapshot(), { html: this.signed ?? getCleanEditorHTML(this.content), editor: this.content });
    } catch (error) {
      console.error('[ApprovalWorkflowPlugin] onStateChange failed:', error);
    }
  }

  private announce(): void {
    this.publish('editora:approval-state-changed', this.snapshot());
  }

  publish(name: string, state: ApprovalWorkflowState): void {
    (this.content as unknown as Record<string, unknown>).__approvalWorkflowState = state;
    this.content.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: { state } }));
  }

  // ---- An approval is of one exact text

  private readonly onInput = () => {
    this.edited = true;
    this.scheduleCheck();
  };

  private scheduleCheck(): void {
    if (this.active.length === 0) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(whilePageLives(() => this.check()), CHECK_DELAY);
  }

  /** Withdraws the sign-offs when the text is no longer the one they were given for. */
  private check(fresh = false): void {
    clearTimeout(this.timer);
    if (this.active.length === 0) return;
    const html = getCleanEditorHTML(this.content);
    if (html === this.lastHtml && !fresh && !(this.edited && this.contentChanged)) return;
    this.lastHtml = html;
    if (this.approved === null) {
      // Restored. Its text may still be loading, so a difference is shown first and only acted on once somebody edits.
      const hash = sha256(html);
      const matches = this.active.every((signoff) => signoff.contentHash === hash);
      if (matches) {
        this.approved = substance(html);
        this.signed = html;
      }
      if (matches || !this.edited) {
        if (this.contentChanged === !matches) return;
        this.contentChanged = !matches;
        this.onChange?.();
        return;
      }
    } else if (substance(html) === this.approved) return;

    const several = this.active.length > 1;
    this.withdraw();
    this.edited = false;
    if (this.status === 'approved') this.status = 'review';
    const message = several ? 'The text was changed, so the approvals no longer count.' : 'The text was changed, so the approval no longer counts.';
    this.comments.push({ id: makeId('comment'), author: 'system', message, kind: 'system', createdAt: now() });
    this.comments = this.comments.slice(-this.limit);
    this.commit(message);
  }

  // ---- The lock

  private apply(): void {
    const lock = this.status === 'approved' && this.options.lockOnApproval !== false;
    this.content.setAttribute('data-approval-status', this.status);
    this.content.setAttribute('data-approval-locked', String(lock));
    this.content.classList.toggle('rte-approval-locked-editor', lock);
    this.locked = lock;
    if (!lock) return this.unlock();
    if (!this.before) {
      const read = (name: string) => this.content.getAttribute(name);
      this.before = { editable: read('contenteditable'), readonly: read('data-readonly'), tabindex: read('tabindex') };
      // Text that cannot be edited cannot be reached with the keyboard either, unless it is told to be.
      if (this.before.tabindex === null) this.content.tabIndex = 0;
    }
    this.holdLock();
  }

  /** The application may switch the editor to editable again while it is approved: keep that for when it is reopened. */
  private holdLock(): void {
    const { content, before } = this;
    if (!before) return;
    if (content.getAttribute('contenteditable') !== 'false') {
      before.editable = content.getAttribute('contenteditable') ?? before.editable;
      content.setAttribute('contenteditable', 'false');
    }
    if (content.getAttribute('data-readonly') !== 'true') {
      before.readonly = content.getAttribute('data-readonly') ?? before.readonly;
      content.setAttribute('data-readonly', 'true');
    }
  }

  /** In a text that is not editable, Backspace takes some browsers back a page, away from the document. */
  private readonly onKeydown = (event: KeyboardEvent) => {
    if (this.locked && event.key === 'Backspace') event.preventDefault();
  };

  private unlock(): void {
    const { content, before } = this;
    this.before = null;
    if (!before) return;
    const put = (name: string, value: string | null) => (value === null ? content.removeAttribute(name) : content.setAttribute(name, value));
    put('contenteditable', before.editable ?? 'true');
    put('data-readonly', before.readonly);
    put('tabindex', before.tabindex);
  }
}
