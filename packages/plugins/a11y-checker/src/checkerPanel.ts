import { checkContent, type CheckResult, type Fix, type Issue } from '@editora/content-a11y';
import { focusDockedPanel, openDockedPanel, revealBesidePanel, type DockedPanel } from '../../shared/dockedPanel';
import { whilePageLives } from '../../shared/whilePageLives';
import { recordDomHistory } from '../../shared/historyHelpers';
import { createStyleElement } from '../../shared/injectedStyles';
import { deepActiveElement } from '../../shared/shadowSelection';
import type { A11yCheckerPluginOptions } from './A11yCheckerPlugin.native';

const STYLE_ID = 'rte-a11y-panel-styles';
const RECHECK_DELAY = 400;

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${path}</svg>`;

const SEVERITY = {
  error: { one: 'error', many: 'errors', icon: icon('<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16.2v.1"/>') },
  warning: { one: 'warning', many: 'warnings', icon: icon('<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.1"/>') },
  info: { one: 'suggestion', many: 'suggestions', icon: icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>') },
} as const;

const CHECK_ICON =
  '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/></svg>';

const CSS = `
  .rte-a11y-panel { --rte-a11y-error: #b42318; --rte-a11y-warning: #8a4b00; --rte-a11y-info: #275eaa; }
  :is([theme="dark"], [data-theme="dark"], .dark, .editora-theme-dark) .rte-a11y-panel {
    --rte-a11y-error: #ff9a8f; --rte-a11y-warning: #f5c26b; --rte-a11y-info: #9cc3ff;
  }
  .rte-a11y-summary { margin: 0 0 12px; color: var(--rte-color-text-secondary, #475569); }
  .rte-a11y-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .rte-a11y-issue {
    border: 1px solid var(--rte-color-border-light, #e5e7eb);
    border-radius: 10px;
    background: var(--rte-color-bg-primary, #ffffff);
  }
  .rte-a11y-issue[data-open="true"] { border-color: var(--rte-ui-accent-line, #2563eb); }
  .rte-a11y-toggle {
    display: flex; gap: 8px; width: 100%; margin: 0; padding: 10px 12px; border: 0; border-radius: 10px;
    background: transparent; color: inherit; font: inherit; font-weight: 500; text-align: left; cursor: pointer;
  }
  .rte-a11y-toggle:hover { background: var(--rte-color-bg-hover, #f1f5f9); }
  .rte-a11y-toggle svg { flex: none; margin-top: 1px; }
  .rte-a11y-issue[data-severity="error"] .rte-a11y-toggle svg { color: var(--rte-a11y-error); }
  .rte-a11y-issue[data-severity="warning"] .rte-a11y-toggle svg { color: var(--rte-a11y-warning); }
  .rte-a11y-issue[data-severity="info"] .rte-a11y-toggle svg { color: var(--rte-a11y-info); }
  .rte-a11y-toggle span { min-width: 0; overflow-wrap: anywhere; }
  .rte-a11y-details { padding: 6px 12px 12px 36px; }
  .rte-a11y-details p { margin: 0 0 8px; color: var(--rte-color-text-secondary, #475569); }
  .rte-a11y-details .rte-a11y-meta { font-size: 12px; }
  .rte-a11y-fixes { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
  .rte-a11y-input { display: flex; flex-wrap: wrap; gap: 6px; width: 100%; }
  .rte-a11y-fixes label { flex-basis: 100%; font-weight: 500; }
  .rte-a11y-fixes input {
    flex: 1; min-width: 0; height: 32px; padding: 0 10px; border: 1px solid var(--rte-color-border, #8b95a5); border-radius: 7px;
    background: var(--rte-color-bg-primary, #ffffff); color: inherit; font: inherit;
  }
  .rte-a11y-button {
    min-height: 32px; padding: 4px 12px; border: 1px solid var(--rte-color-border, #d1d5db); border-radius: 7px;
    background: var(--rte-color-bg-primary, #ffffff); color: var(--rte-color-text-primary, #111827);
    font: inherit; font-weight: 500; text-align: left; cursor: pointer;
  }
  .rte-a11y-button:hover { background: var(--rte-color-bg-hover, #f1f5f9); }
  .rte-a11y-none { padding: 24px 8px; text-align: center; color: var(--rte-color-text-secondary, #475569); }
  .rte-a11y-none strong { display: block; margin: 8px 0 4px; font-size: 14px; color: var(--rte-color-text-primary, #111827); }
  .rte-a11y-status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .rte-a11y-outline {
    position: absolute; box-sizing: border-box; pointer-events: none; z-index: 5; border: 2px solid var(--rte-color-primary, #2563eb); border-radius: 4px;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--rte-color-primary, #2563eb) 25%, transparent);
  }
  .rte-docked-panel[data-layout="sheet"] .rte-a11y-fixes input { height: 40px; font-size: 16px; }
  .rte-docked-panel[data-layout="sheet"] .rte-a11y-button { min-height: 40px; }
`;

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = createStyleElement();
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

const plural = (count: number, kind: keyof typeof SEVERITY) => `${count} ${count === 1 ? SEVERITY[kind].one : SEVERITY[kind].many}`;

function summaryOf(result: CheckResult): string {
  const parts = [
    result.errors ? plural(result.errors, 'error') : '',
    result.warnings ? plural(result.warnings, 'warning') : '',
    result.infos ? plural(result.infos, 'info') : '',
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : 'No problems found';
}

let idCounter = 0;

class CheckerPanel {
  private readonly panel: DockedPanel;
  private readonly status = el('div', 'rte-a11y-status');
  private readonly summary = el('p', 'rte-a11y-summary');
  private readonly list = el('ul', 'rte-a11y-list');
  private readonly none = el('div', 'rte-a11y-none');
  private readonly outline = el('div', 'rte-a11y-outline');
  private readonly observer: MutationObserver;
  private result: CheckResult;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The issue that is open: which element it is on, and which rule found it. */
  private open: { element: Element; rule: string } | null = null;
  /** What the list shows now; it is only drawn again when that changes, so a half-written description is kept. */
  private drawn = '';
  private readonly elementIds = new WeakMap<Element, number>();

  constructor(
    private readonly content: HTMLElement,
    private readonly options: A11yCheckerPluginOptions,
    onClose: () => void,
  ) {
    ensureStyles();
    this.panel = openDockedPanel({
      content,
      className: 'rte-a11y-panel',
      title: 'Accessibility',
      onClose: () => {
        clearTimeout(this.timer);
        this.observer?.disconnect();
        this.outline.remove();
        window.removeEventListener('scroll', this.placeOutline, true);
        window.removeEventListener('resize', this.placeOutline);
        onClose();
      },
    });
    this.status.setAttribute('role', 'status');
    this.outline.setAttribute('aria-hidden', 'true');
    this.outline.hidden = true;
    this.none.innerHTML = CHECK_ICON;
    this.none.append(el('strong', '', 'No problems found'), 'Nothing here was caught by the automatic checks.');
    this.panel.body.append(this.status, this.summary, this.list, this.none);
    this.panel.footer.hidden = false;
    this.panel.footer.textContent =
      'Automatic checks find some problems, not all. Whether text makes sense out of context still needs a person.';
    this.panel.root.appendChild(this.outline);

    this.result = checkContent(content, options);
    this.draw();
    focusDockedPanel(this.panel);

    // Typing, undo, setContent and other people's edits all end up here.
    this.observer = new MutationObserver(() => {
      clearTimeout(this.timer);
      this.timer = setTimeout(whilePageLives(() => this.recheck()), RECHECK_DELAY);
      this.placeOutline();
    });
    this.observer.observe(content, { childList: true, subtree: true, characterData: true, attributes: true });
    window.addEventListener('scroll', this.placeOutline, true);
    window.addEventListener('resize', this.placeOutline);
  }

  close(): void {
    this.panel.close();
  }

  get connected(): boolean {
    return this.panel.element.isConnected && this.content.isConnected;
  }

  private get editable(): boolean {
    return this.content.getAttribute('contenteditable') === 'true';
  }

  private recheck(): void {
    clearTimeout(this.timer);
    this.result = checkContent(this.content, this.options);
    if (this.open && !this.result.issues.some((issue) => this.isOpen(issue))) this.open = null;
    this.draw();
  }

  private isOpen(issue: Issue): boolean {
    return this.open?.element === issue.element && this.open.rule === issue.rule;
  }

  private idOf(element: Element): number {
    let id = this.elementIds.get(element);
    if (!id) {
      id = ++idCounter;
      this.elementIds.set(element, id);
    }
    return id;
  }

  private draw(): void {
    const key = JSON.stringify([this.editable, this.result.issues.map((issue) => [issue.rule, issue.message, this.idOf(issue.element)])]);
    if (key === this.drawn) {
      this.placeOutline();
      return;
    }
    this.drawn = key;

    // Drawing again removes the control that has the focus: note where it was, and give the focus back there.
    const hadFocus = this.list.contains(deepActiveElement());
    const count = this.result.issues.length;
    this.summary.textContent = summaryOf(this.result);
    this.summary.hidden = count === 0;
    this.list.hidden = count === 0;
    this.none.hidden = count > 0;
    this.list.replaceChildren(...this.result.issues.map((issue) => this.drawIssue(issue)));
    this.syncOpen();
    if (hadFocus) this.focusList();
  }

  private focusList(): void {
    const target =
      this.list.querySelector<HTMLElement>('[data-open="true"] .rte-a11y-toggle') ?? this.list.querySelector<HTMLElement>('.rte-a11y-toggle');
    if (target) target.focus({ preventScroll: true });
    else this.panel.element.querySelector<HTMLElement>('.rte-docked-close')?.focus({ preventScroll: true });
  }

  private drawIssue(issue: Issue): HTMLLIElement {
    const item = el('li', 'rte-a11y-issue');
    item.dataset.severity = issue.severity;
    item.dataset.rule = issue.rule;
    const detailsId = `rte-a11y-${++idCounter}`;

    const toggle = el('button', 'rte-a11y-toggle');
    toggle.type = 'button';
    toggle.innerHTML = SEVERITY[issue.severity].icon;
    const label = el('span', '', issue.message);
    const hiddenSeverity = el('span', 'rte-a11y-status', `${SEVERITY[issue.severity].one}: `);
    label.prepend(hiddenSeverity);
    toggle.append(label);
    toggle.setAttribute('aria-controls', detailsId);
    toggle.addEventListener('click', () => {
      this.open = this.isOpen(issue) ? null : { element: issue.element, rule: issue.rule };
      this.syncOpen();
      if (!this.open) return;
      // The details may have opened below what the list shows.
      const { body } = this.panel;
      const below = item.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom + 8;
      const above = item.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
      if (below > 0) body.scrollTop += Math.min(below, above);
      revealBesidePanel(this.panel, issue.element);
      this.placeOutline();
    });

    const details = el('div', 'rte-a11y-details');
    details.id = detailsId;
    details.append(el('p', '', issue.help));
    details.append(el('p', 'rte-a11y-meta', issue.wcag && issue.level !== 'best-practice' ? `WCAG ${issue.wcag}, level ${issue.level}` : 'Best practice'));
    if (this.editable && issue.fixes.length > 0) {
      const fixes = el('div', 'rte-a11y-fixes');
      issue.fixes.forEach((fix) => fixes.append(this.drawFix(issue, fix)));
      details.append(fixes);
    }
    item.append(toggle, details);
    return item;
  }

  private drawFix(issue: Issue, fix: Fix): HTMLElement {
    if (!fix.input) {
      const button = el('button', 'rte-a11y-button', fix.label);
      button.type = 'button';
      button.addEventListener('click', () => this.applyFix(issue, fix));
      return button;
    }
    // Not a <form>: the editor may sit in the host's own form, and forms cannot be nested.
    const row = el('div', 'rte-a11y-input');
    const label = el('label', '', fix.input.label);
    const input = el('input');
    input.type = 'text';
    input.id = `rte-a11y-${++idCounter}`;
    input.value = fix.input.initial ?? '';
    input.placeholder = fix.input.placeholder ?? '';
    label.htmlFor = input.id;
    const submit = () => {
      if (input.value.trim()) this.applyFix(issue, fix, input.value);
      else input.focus();
    };
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      submit();
    });
    const apply = el('button', 'rte-a11y-button', 'Apply');
    apply.type = 'button';
    apply.addEventListener('click', submit);
    row.append(label, input, apply);
    return row;
  }

  private applyFix(shown: Issue, shownFix: Fix, value?: string): void {
    // The document may have changed since the list was drawn, and a fix remembers what it found: find it again.
    this.result = checkContent(this.content, this.options);
    const index = this.result.issues.findIndex((issue) => issue.rule === shown.rule && issue.element === shown.element);
    const fix = this.result.issues[index]?.fixes.find((candidate) => candidate.label === shownFix.label);
    if (!fix) {
      this.recheck();
      this.focusList();
      return;
    }
    const before = this.content.innerHTML;
    fix.apply(value);
    if (this.content.innerHTML !== before) {
      recordDomHistory(this.content, before);
      this.content.dispatchEvent(new Event('input', { bubbles: true }));
    }
    this.open = null;
    this.result = checkContent(this.content, this.options);
    this.draw();
    this.status.textContent = `Fixed. ${summaryOf(this.result)}.`;
    // On to the problem that took this one's place, so the list can be worked through from the keyboard.
    const toggles = this.list.querySelectorAll<HTMLElement>('.rte-a11y-toggle');
    const next = toggles[Math.min(index, toggles.length - 1)];
    if (next) next.focus({ preventScroll: true });
    else this.focusList();
    this.placeOutline();
  }

  private syncOpen(): void {
    Array.from(this.list.children).forEach((node, index) => {
      const item = node as HTMLElement;
      const open = this.isOpen(this.result.issues[index]);
      item.dataset.open = String(open);
      item.querySelector('.rte-a11y-toggle')?.setAttribute('aria-expanded', String(open));
      item.querySelector<HTMLElement>('.rte-a11y-details')!.hidden = !open;
    });
    this.placeOutline();
  }

  /** The frame around the open problem is drawn over the text, never as a style in it, so it cannot be saved with it. */
  private readonly placeOutline = (): void => {
    const target = this.open?.element;
    if (!target || !this.content.contains(target)) {
      this.outline.hidden = true;
      return;
    }
    const box = target.getBoundingClientRect();
    const text = this.content.getBoundingClientRect();
    const root = this.panel.root.getBoundingClientRect();
    const top = Math.max(box.top - 3, text.top);
    const bottom = Math.min(box.bottom + 3, text.bottom);
    const left = Math.max(box.left - 3, text.left);
    const right = Math.min(box.right + 3, text.right);
    this.outline.hidden = bottom <= top || right <= left;
    Object.assign(this.outline.style, {
      top: `${top - root.top - this.panel.root.clientTop + this.panel.root.scrollTop}px`,
      left: `${left - root.left - this.panel.root.clientLeft + this.panel.root.scrollLeft}px`,
      width: `${right - left}px`,
      height: `${bottom - top}px`,
    });
  };
}

const openCheckers = new Map<HTMLElement, CheckerPanel>();

/** Opens the checker for the editor with this content, or closes it if it is open. */
export function toggleChecker(content: HTMLElement, options: A11yCheckerPluginOptions): void {
  openCheckers.forEach((checker, element) => {
    if (!checker.connected) checker.close();
    if (!element.isConnected) openCheckers.delete(element);
  });
  const existing = openCheckers.get(content);
  if (existing) {
    existing.close();
    content.focus({ preventScroll: true });
    return;
  }
  openCheckers.set(content, new CheckerPanel(content, options, () => openCheckers.delete(content)));
}
