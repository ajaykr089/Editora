import { focusDockedPanel, openDockedPanel, type DockedPanel } from '../../shared/dockedPanel';
import { deepActiveElement } from '../../shared/shadowSelection';
import type { ApprovalStatus } from './types';
import type { Refusal, Workflow } from './workflow';

export const PANEL_CSS = `
  .rte-approval-panel { --rte-approval-draft: #475569; --rte-approval-review: #8a5200; --rte-approval-approved: #11703a; }
  :is([theme="dark"], [data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark) .rte-approval-panel {
    --rte-approval-draft: #cbd5e1; --rte-approval-review: #f5c063; --rte-approval-approved: #7fdca0;
  }
  .rte-approval-status { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin: 0 0 12px; font-size: 14px; }
  .rte-approval-status svg { flex: none; }
  .rte-approval-status strong { font-weight: 600; }
  .rte-approval-status[data-status="draft"] :is(svg, strong) { color: var(--rte-approval-draft); }
  .rte-approval-status[data-status="review"] :is(svg, strong) { color: var(--rte-approval-review); }
  .rte-approval-status[data-status="approved"] :is(svg, strong) { color: var(--rte-approval-approved); }
  .rte-approval-count { color: var(--rte-color-text-secondary, #475569); font-size: 13px; }
  .rte-approval-note {
    margin: 0 0 12px; padding: 8px 10px; border-left: 3px solid var(--rte-approval-review); border-radius: 0 6px 6px 0;
    background: var(--rte-color-bg-hover, #f1f5f9);
  }
  .rte-approval-label { display: block; margin: 0 0 10px; font-weight: 600; }
  .rte-approval-field {
    display: block; width: 100%; margin-top: 4px; padding: 7px 10px; border: 1px solid var(--rte-color-border, #8791a0); border-radius: 8px;
    background: var(--rte-color-bg-primary, #ffffff); color: inherit; font: inherit; font-weight: 400; resize: vertical;
  }
  .rte-approval-field::placeholder { color: var(--rte-color-text-secondary, #526071); opacity: 1; }
  .rte-approval-field[aria-invalid="true"] { border-color: #c0362c; }
  .rte-approval-who { margin: 0 0 10px; color: var(--rte-color-text-secondary, #475569); }
  .rte-approval-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .rte-approval-btn {
    min-height: 34px; padding: 5px 14px; border: 1px solid var(--rte-color-border, #d1d5db); border-radius: 8px;
    background: transparent; color: inherit; font: inherit; font-weight: 500; cursor: pointer;
  }
  .rte-approval-btn:hover { background: var(--rte-color-bg-hover, #f1f5f9); }
  .rte-approval-btn[data-primary="true"] { border-color: transparent; background: var(--rte-ui-accent, #2563eb); color: var(--rte-ui-on-accent, #ffffff); }
  .rte-approval-btn[data-primary="true"]:hover { background: var(--rte-ui-accent-hover, #1d4ed8); }
  .rte-approval-live { min-height: 1.45em; margin: 8px 0 4px; }
  .rte-approval-live[data-error="true"] { color: #b42318; }
  :is([theme="dark"], [data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark) .rte-approval-live[data-error="true"] { color: #ffb4a8; }
  .rte-approval-section-title { margin: 14px 0 6px; font-size: 13px; font-weight: 600; line-height: 1.4; color: inherit; }
  .rte-approval-list { margin: 0; padding: 0; list-style: none; }
  .rte-approval-item { padding: 9px 0; border-top: 1px solid var(--rte-color-border-light, #e5e7eb); overflow-wrap: anywhere; }
  .rte-approval-item-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 10px; }
  .rte-approval-item-author { font-weight: 600; }
  .rte-approval-item time, .rte-approval-empty, .rte-approval-withdrawn { color: var(--rte-color-text-secondary, #475569); font-size: 12px; }
  .rte-approval-item-message { margin: 2px 0 0; white-space: pre-wrap; }
  .rte-approval-item[data-kind="system"] .rte-approval-item-message { color: var(--rte-color-text-secondary, #475569); }
  .rte-approval-item[data-withdrawn="true"] .rte-approval-item-author { text-decoration: line-through; font-weight: 400; }
  .rte-approval-empty { margin: 0; font-size: 13px; }
  .rte-docked-panel[data-layout="sheet"] .rte-approval-btn { min-height: 42px; }
  .rte-docked-panel[data-layout="sheet"] .rte-approval-field { font-size: 16px; }
`;

const STATUS_ICON: Record<ApprovalStatus, string> = {
  draft: '<path d="M4 20l1-4L16 5l3 3L8 19l-4 1z"/>',
  review: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  approved: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.3l2.4 2.4 4.6-5"/>',
};

const ACTIONS = ['request-review', 'approve', 'request-changes', 'add-comment'] as const;
type Action = (typeof ACTIONS)[number];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

const written = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

let sequence = 0;

export class ApprovalPanel {
  readonly panel: DockedPanel;
  private readonly status = el('p', 'rte-approval-status');
  private readonly notes = el('div');
  private readonly who = el('p', 'rte-approval-who');
  private readonly nameLabel = el('label', 'rte-approval-label');
  private readonly name = el('input', 'rte-approval-field');
  private readonly comment = el('textarea', 'rte-approval-field');
  private readonly buttons = {} as Record<Action, HTMLButtonElement>;
  private readonly live = el('p', 'rte-approval-live');
  private readonly signoffs = el('ul', 'rte-approval-list rte-approval-signoffs-list');
  private readonly activity = el('ul', 'rte-approval-list rte-approval-comments-list');

  constructor(private readonly workflow: Workflow, onClose: () => void) {
    const { labels, content } = workflow;
    this.panel = openDockedPanel({
      content,
      className: 'rte-approval-panel',
      title: labels.panelTitle,
      onClose: () => {
        workflow.onChange = null;
        onClose();
      },
    });
    const { body, element } = this.panel;
    element.setAttribute('aria-label', labels.panelAriaLabel);
    element.querySelector('.rte-docked-close')?.setAttribute('aria-label', `${labels.closeText} ${labels.panelTitle}`);

    this.name.type = 'text';
    this.name.autocomplete = 'name';
    this.name.maxLength = 120;
    this.name.dataset.field = 'actor';
    this.name.placeholder = labels.actorPlaceholder;
    this.name.value = workflow.options.defaultActor ?? '';
    this.nameLabel.append(labels.actorLabel, this.name);
    this.comment.rows = 3;
    this.comment.dataset.field = 'comment';
    this.comment.placeholder = labels.commentPlaceholder;
    const commentLabel = el('label', 'rte-approval-label', labels.commentLabel);
    commentLabel.append(this.comment);
    this.live.id = `rte-approval-live-${++sequence}`;
    this.live.setAttribute('role', 'status');

    const actions = el('div', 'rte-approval-actions');
    for (const action of ACTIONS) {
      const button = el('button', 'rte-approval-btn');
      button.type = 'button';
      button.dataset.action = action;
      button.addEventListener('click', () => this.act(action));
      this.buttons[action] = button;
      actions.append(button);
    }

    const section = (heading: string, list: HTMLElement) => {
      const title = el('h4', 'rte-approval-section-title', heading);
      list.setAttribute('aria-label', heading);
      return [title, list];
    };
    body.append(
      this.status, this.notes, this.who, this.nameLabel, commentLabel, actions, this.live,
      ...section(labels.signoffsHeading, this.signoffs),
      ...section(labels.commentsHeading, this.activity),
    );
    workflow.onChange = (message) => this.draw(message);
    this.draw();
  }

  /** Puts the focus where a decision is written. */
  focusForm(): void {
    const field = !this.nameLabel.hidden && !this.name.value.trim() ? this.name : this.comment;
    field.focus({ preventScroll: true });
    if (deepActiveElement() !== field) focusDockedPanel(this.panel);
  }

  private act(action: Action): void {
    const { workflow } = this;
    const { labels } = workflow;
    this.say('');
    const entry = { author: this.name.value, comment: this.comment.value };
    if (!workflow.options.user && !entry.author.trim()) return this.say(labels.nameRequiredText, this.name);
    const from = this.buttons[action];
    let done: boolean;
    if (action === 'approve') {
      const refusal = workflow.approve(entry);
      const messages: Record<Refusal, string> = {
        name: labels.nameRequiredText, comment: labels.approveCommentRequiredText, again: labels.alreadyApprovedText,
        'not-allowed': labels.notAllowedText, approved: labels.statusApprovedText,
      };
      if (refusal) return this.say(messages[refusal], refusal === 'comment' ? this.comment : refusal === 'name' && !this.nameLabel.hidden ? this.name : undefined);
      done = true;
    } else if (action === 'request-review') done = workflow.requestReview(entry);
    else if (action === 'request-changes') done = workflow.reopen(entry);
    else {
      done = workflow.comment(entry);
      if (!done) this.comment.focus();
    }
    if (done) this.comment.value = '';
    // The button that was pressed may have gone.
    if (from.hidden && !this.panel.element.contains(deepActiveElement())) {
      (ACTIONS.map((name) => this.buttons[name]).find((button) => !button.hidden) ?? this.comment).focus({ preventScroll: true });
    }
  }

  private say(message: string, field?: HTMLElement): void {
    this.live.textContent = message;
    this.live.dataset.error = String(Boolean(message));
    for (const input of [this.name, this.comment]) {
      input.toggleAttribute('aria-invalid', input === field);
      if (input === field) {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', this.live.id);
      } else input.removeAttribute('aria-describedby');
    }
    field?.focus();
  }

  draw(message?: string): void {
    const { workflow } = this;
    const { labels, status, required } = workflow;
    const active = workflow.active.length;

    const statusText = { draft: labels.statusDraftText, review: labels.statusReviewText, approved: labels.statusApprovedText }[status];
    this.status.dataset.status = status;
    this.status.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${STATUS_ICON[status]}</svg>`;
    const hidden = el('span', 'rte-approval-count');
    const facts = [required > 1 ? `${active} of ${required} approvals` : '', workflow.locked ? labels.lockedSuffix : ''].filter(Boolean);
    hidden.textContent = facts.join(' \u00b7 ');
    this.status.append(el('strong', '', statusText), ...(facts.length ? [hidden] : []));
    this.status.setAttribute('aria-label', `${labels.statusLabel}: ${[statusText, ...facts].join(', ')}`);
    this.status.setAttribute('role', 'group');

    const notes = [
      workflow.contentChanged ? labels.contentChangedText : '',
      status !== 'approved' && workflow.hasOpenSuggestions ? labels.openSuggestionsText : '',
      status !== 'approved' && !workflow.mayApprove ? labels.notAllowedText : '',
    ].filter(Boolean);
    this.notes.replaceChildren(...notes.map((note) => el('p', 'rte-approval-note', note)));

    const user = workflow.options.user ? workflow.user : null;
    this.nameLabel.hidden = Boolean(workflow.options.user);
    this.who.hidden = !workflow.options.user;
    this.who.textContent = user ? `${labels.signingAsText} ${user.name}` : labels.nameRequiredText;

    const show = (action: Action, visible: boolean, text: string, primary = false) => {
      const button = this.buttons[action];
      button.hidden = !visible;
      button.textContent = text;
      button.dataset.primary = String(primary);
    };
    const mayApprove = workflow.mayApprove && status !== 'approved';
    show('request-review', status === 'draft', labels.requestReviewText, true);
    show('approve', mayApprove, labels.approveText, status === 'review');
    show('request-changes', status !== 'draft', status === 'approved' ? labels.reopenDraftText : labels.requestChangesText);
    show('add-comment', true, labels.addCommentText);

    this.fill(
      this.signoffs,
      labels.noSignoffsText,
      workflow.signoffs.map((item) => {
        const row = this.row(item.author, item.createdAt, item.comment ?? '');
        if (item.withdrawnAt) {
          row.dataset.withdrawn = 'true';
          row.append(el('span', 'rte-approval-withdrawn', labels.withdrawnText));
        }
        return row;
      }),
    );
    this.fill(
      this.activity,
      labels.noCommentsText,
      workflow.comments.map((item) => {
        const row = this.row(item.author === 'system' ? '' : item.author, item.createdAt, item.message);
        row.dataset.kind = item.kind;
        return row;
      }),
    );
    if (message !== undefined) {
      this.say('');
      this.live.textContent = message;
    }
  }

  private fill(list: HTMLElement, empty: string, rows: HTMLElement[]): void {
    // Newest first.
    list.replaceChildren(...(rows.length ? rows.reverse() : [el('li', 'rte-approval-empty', empty)]));
  }

  private row(author: string, createdAt: string, message: string): HTMLLIElement {
    const item = el('li', 'rte-approval-item');
    const head = el('div', 'rte-approval-item-head');
    const time = el('time', '', written(createdAt));
    time.dateTime = createdAt;
    if (author) head.append(el('span', 'rte-approval-item-author', author));
    head.append(time);
    item.append(head);
    if (message) item.append(el('p', 'rte-approval-item-message', message));
    return item;
  }
}
