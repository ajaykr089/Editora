import type { Plugin } from '@editora/core';
import { leavingEditors } from '../../shared/editorPlugins';
import { recordDomHistory } from '../../shared/historyHelpers';
import { whilePageLives } from '../../shared/whilePageLives';
import {
  expandReplacement,
  findInElement,
  replaceAllInElement,
  replaceMatch,
  type FindOptions,
  type TextMatch,
} from './search';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';

export interface FindReplaceLabels {
  panel: string;
  find: string;
  replace: string;
  previous: string;
  next: string;
  close: string;
  matchCase: string;
  wholeWord: string;
  regex: string;
  /** The replace field's toggle: the replacement takes the case of each match. */
  preserveCase: string;
  replaceOne: string;
  replaceAll: string;
  noResults: string;
  /** "3 of 12". */
  count: (current: number, total: number, truncated: boolean) => string;
  invalidRegex: string;
  /** Announced after Replace all. */
  replaced: (count: number) => string;
}

export interface FindReplacePluginOptions {
  /** Text for the panel, for other languages. */
  labels?: Partial<FindReplaceLabels>;
  /** Stop counting at this many matches, so a one-letter search in a long document stays fast. Default 5000. */
  maxMatches?: number;
  /**
   * Cmd/Ctrl+F in the editor opens this panel instead of the browser's find bar. Default true. Set false to leave
   * the key to the browser; the toolbar button and the `openFindReplace` command still open the panel.
   */
  captureBrowserFind?: boolean;
}

export interface FindReplaceParams extends FindOptions {
  /** The text to find. */
  find?: string;
  /** The text to replace it with. */
  replace?: string;
}

type CommandContext = {
  editorElement?: HTMLElement | null;
  contentElement?: HTMLElement | null;
};

const DEFAULT_LABELS: FindReplaceLabels = {
  panel: 'Find and replace',
  find: 'Find',
  replace: 'Replace with',
  previous: 'Previous match',
  next: 'Next match',
  close: 'Close',
  matchCase: 'Match case',
  wholeWord: 'Whole words only',
  regex: 'Regular expression',
  preserveCase: 'Preserve case',
  replaceOne: 'Replace',
  replaceAll: 'Replace all',
  noResults: 'No results',
  count: (current, total, truncated) =>
    `${current > 0 ? `${current} of ` : ''}${total.toLocaleString()}${truncated ? '+' : ''}${current > 0 ? '' : total === 1 ? ' result' : ' results'}`,
  invalidRegex: 'Not a valid regular expression',
  replaced: (count) => (count === 1 ? 'Replaced 1 match' : `Replaced ${count.toLocaleString()} matches`),
};

const EDITOR_CONTENT_SELECTOR = '.rte-content, .editora-content, [contenteditable="true"]';
const EDITOR_ROOT_SELECTOR = '[data-editora-editor], editora-editor, .rte-editor, .editora-editor';
const TOGGLE_COMMAND = 'toggleFindReplace';
const STYLE_ID = 'editora-find-replace-styles';
const MATCH_HIGHLIGHT = 'editora-find-match';
const CURRENT_HIGHLIGHT = 'editora-find-current';

const ICONS = {
  search:
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" stroke="currentColor" stroke-width="1.8"/><path d="M15 15l5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  up: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 10l4-4 4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  down: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  close: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
};

const STYLES = `
.rte-find-replace {
  position: fixed;
  z-index: 1000;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border: 1px solid #d0d7de;
  border-radius: 8px;
  background: #ffffff;
  color: #1f2328;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.16);
  font: 13px/1.3 system-ui, -apple-system, "Segoe UI", sans-serif;
}
.rte-find-replace[hidden] { display: none; }
.rte-find-replace__row { display: flex; align-items: center; gap: 4px; min-width: 0; }
.rte-find-replace__row[hidden] { display: none; }
.rte-find-replace__field {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 auto;
  min-width: 0;
  border: 1px solid #d0d7de;
  border-radius: 6px;
  background: #ffffff;
}
.rte-find-replace__field:focus-within { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.25); }
.rte-find-replace__field[data-invalid="true"] { border-color: #cf222e; }
.rte-find-replace__input {
  flex: 1 1 auto;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 0;
  outline: none;
  background: transparent;
  color: inherit;
  font: inherit;
}
.rte-find-replace__toggle,
.rte-find-replace__icon,
.rte-find-replace__button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.rte-find-replace__toggle { min-width: 24px; height: 22px; margin-right: 2px; padding: 0 4px; font-size: 12px; font-weight: 600; color: #57606a; }
.rte-find-replace__toggle[aria-pressed="true"] { border-color: #2563eb; background: rgba(37, 99, 235, 0.12); color: #1d4ed8; }
.rte-find-replace__icon { width: 28px; padding: 0; }
.rte-find-replace__button { padding: 0 10px; border-color: #d0d7de; background: #f6f8fa; white-space: nowrap; }
.rte-find-replace__toggle:hover,
.rte-find-replace__icon:hover:not(:disabled),
.rte-find-replace__button:hover:not(:disabled) { background: rgba(127, 127, 127, 0.14); }
.rte-find-replace__toggle:focus-visible,
.rte-find-replace__icon:focus-visible,
.rte-find-replace__button:focus-visible { outline: 2px solid #2563eb; outline-offset: 1px; }
.rte-find-replace button:disabled { opacity: 0.45; cursor: default; }
.rte-find-replace__status { flex: none; min-width: 64px; padding: 0 4px; color: #57606a; font-size: 12px; text-align: right; white-space: nowrap; }
.rte-find-replace__status[data-state="error"],
.rte-find-replace__status[data-state="empty"] { color: #cf222e; }
.rte-find-replace__sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
::highlight(${MATCH_HIGHLIGHT}) { background-color: rgba(250, 204, 21, 0.45); }
::highlight(${CURRENT_HIGHLIGHT}) { background-color: #f59e0b; color: #111827; }
.rte-find-replace__marks { position: fixed; left: 0; top: 0; width: 0; height: 0; z-index: 999; pointer-events: none; }
.rte-find-replace__mark { position: absolute; border-radius: 2px; background: rgba(250, 204, 21, 0.4); }
.rte-find-replace__mark[data-current="true"] { background: rgba(245, 158, 11, 0.45); box-shadow: 0 0 0 2px #f59e0b; }
:is([data-theme="dark"], .dark, .editora-theme-dark) .rte-find-replace { border-color: var(--editora-page-border, #3f4652); background: var(--editora-page-menu, #1f2430); color: var(--editora-page-text, #e6edf3); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5); }
:is([data-theme="dark"], .dark, .editora-theme-dark) .rte-find-replace__field { border-color: var(--editora-page-border, #3f4652); background: var(--editora-page-content, #161b22); }
:is([data-theme="dark"], .dark, .editora-theme-dark) .rte-find-replace__button { border-color: var(--editora-page-border, #3f4652); background: var(--editora-page-menu, #2a303c); }
:is([data-theme="dark"], .dark, .editora-theme-dark) .rte-find-replace__toggle,
:is([data-theme="dark"], .dark, .editora-theme-dark) .rte-find-replace__status { color: var(--editora-page-text-muted, #9da7b3); }
:is([data-theme="dark"], .dark, .editora-theme-dark) .rte-find-replace__toggle[aria-pressed="true"] { color: #93c5fd; border-color: #60a5fa; background: rgba(96, 165, 250, 0.16); }
:is([data-theme="dark"], .dark, .editora-theme-dark) .rte-find-replace__status[data-state="error"],
:is([data-theme="dark"], .dark, .editora-theme-dark) .rte-find-replace__status[data-state="empty"] { color: #ff8182; }
@media (forced-colors: active) {
  ::highlight(${MATCH_HIGHLIGHT}) { background-color: Mark; color: MarkText; }
  ::highlight(${CURRENT_HIGHLIGHT}) { background-color: Highlight; color: HighlightText; }
  .rte-find-replace__mark { background: transparent; outline: 2px solid Mark; }
  .rte-find-replace__mark[data-current="true"] { box-shadow: none; outline: 3px solid Highlight; }
  .rte-find-replace__toggle[aria-pressed="true"] { outline: 2px solid Highlight; }
}
`;

const IS_MAC = typeof navigator !== 'undefined' && /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent || '');

function ensureStyles(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc === document ? createStyleElement() : doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLES;
  doc.head.appendChild(style);
}

// ---------------------------------------------------------------------------------------------------------------
// Highlights. The CSS Custom Highlight API paints the matches without touching the content, so a search never
// changes the HTML, the undo history or what collaborators see. Browsers without it (Firefox before 140) get boxes
// drawn over the matches in a layer of their own, which does not touch the content either.

type HighlightLike = { add(range: Range): unknown; delete(range: Range): unknown; priority?: number };

let sharedHighlights: { all: HighlightLike; current: HighlightLike } | null = null;

function getHighlights(): { all: HighlightLike; current: HighlightLike } | null {
  if (typeof window === 'undefined') return null;
  const registry = (globalThis as any).CSS?.highlights;
  const HighlightCtor = (window as any).Highlight;
  if (!registry || typeof HighlightCtor !== 'function') return null;
  if (!sharedHighlights) {
    const all = new HighlightCtor();
    const current = new HighlightCtor();
    current.priority = 1;
    sharedHighlights = { all, current };
  }
  if (registry.get(MATCH_HIGHLIGHT) !== sharedHighlights.all) registry.set(MATCH_HIGHLIGHT, sharedHighlights.all);
  if (registry.get(CURRENT_HIGHLIGHT) !== sharedHighlights.current) registry.set(CURRENT_HIGHLIGHT, sharedHighlights.current);
  return sharedHighlights;
}

// ---------------------------------------------------------------------------------------------------------------

function isContext(value: unknown): value is CommandContext {
  return Boolean(value) && typeof value === 'object' && ('contentElement' in (value as object) || 'editorElement' in (value as object));
}

/** Commands are called as (params, context), (context) or (params): sort that out. */
function splitArgs(args: unknown[]): { params: FindReplaceParams | undefined; context: CommandContext | undefined } {
  const context = [...args].reverse().find(isContext) as CommandContext | undefined;
  const first = args[0];
  const params = first && typeof first === 'object' && !isContext(first) ? (first as FindReplaceParams) : undefined;
  return { params, context };
}

function getEditableFromElement(element: Element | null | undefined): HTMLElement | null {
  if (!(element instanceof HTMLElement)) return null;
  if (element.matches(EDITOR_CONTENT_SELECTOR)) return element;
  return element.querySelector(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
}

function resolveContent(context?: CommandContext): HTMLElement | null {
  if (context?.contentElement instanceof HTMLElement) return context.contentElement;
  const fromRoot = getEditableFromElement(context?.editorElement);
  if (fromRoot) return fromRoot;
  if (typeof window === 'undefined') return null;
  const fromCommandRoot = getEditableFromElement((window as any).__editoraCommandEditorRoot);
  if (fromCommandRoot) return fromCommandRoot;
  const selection = activeSelection();
  const anchor = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).startContainer : null;
  const anchorElement = anchor ? (anchor.nodeType === 1 ? (anchor as Element) : anchor.parentElement) : null;
  const fromSelection = anchorElement?.closest(EDITOR_CONTENT_SELECTOR);
  if (fromSelection instanceof HTMLElement) return fromSelection;
  const active = document.activeElement;
  const fromPanel = active?.closest('.rte-find-replace');
  if (fromPanel) return sessionsByPanel.get(fromPanel as HTMLElement)?.content ?? null;
  const fromActive = active?.closest(EDITOR_CONTENT_SELECTOR);
  return fromActive instanceof HTMLElement ? fromActive : null;
}

function isEditable(content: HTMLElement): boolean {
  if (content.getAttribute('contenteditable') !== 'true') return false;
  if (content.getAttribute('data-readonly') === 'true') return false;
  return !content.closest('[readonly], [data-readonly="true"]');
}

const sessionsByPanel = new WeakMap<HTMLElement, FindSession>();
const sessionsByContent = new WeakMap<HTMLElement, FindSession>();

function button(doc: Document, className: string, label: string, html: string): HTMLButtonElement {
  const element = doc.createElement('button');
  element.type = 'button';
  element.className = className;
  element.setAttribute('aria-label', label);
  element.title = label;
  element.innerHTML = html;
  return element;
}

class FindSession {
  readonly content: HTMLElement;
  private readonly root: HTMLElement;
  private readonly labels: FindReplaceLabels;
  private readonly maxMatches: number;
  private readonly onClose: (session: FindSession) => void;

  private panel!: HTMLElement;
  private findInput!: HTMLInputElement;
  private replaceInput!: HTMLInputElement;
  private findField!: HTMLElement;
  private status!: HTMLElement;
  private announcer!: HTMLElement;
  private replaceRow!: HTMLElement;
  private toggles!: Record<'matchCase' | 'wholeWord' | 'regex' | 'preserveCase', HTMLButtonElement>;
  private prevButton!: HTMLButtonElement;
  private nextButton!: HTMLButtonElement;
  private replaceButton!: HTMLButtonElement;
  private replaceAllButton!: HTMLButtonElement;

  private options: Required<Pick<FindOptions, 'matchCase' | 'wholeWord' | 'regex' | 'preserveCase'>> = {
    matchCase: false,
    wholeWord: false,
    regex: false,
    preserveCase: false,
  };
  private matches: TextMatch[] = [];
  private current = -1;
  private truncated = false;
  private error: string | undefined;
  private paintedRanges: Range[] = [];
  private paintedCurrent: Range | null = null;
  // Without the highlight API: the layer the boxes over the matches are drawn in.
  private marks: HTMLElement | null = null;
  private savedSelection: Range | null = null;
  private observer: MutationObserver | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private mutating = false;
  private isOpen = false;
  private dock: 'top' | 'bottom' = 'top';

  constructor(content: HTMLElement, labels: FindReplaceLabels, maxMatches: number, onClose: (session: FindSession) => void) {
    this.content = content;
    this.root = (content.closest(EDITOR_ROOT_SELECTOR) as HTMLElement | null) ?? content.parentElement ?? content;
    this.labels = labels;
    this.maxMatches = maxMatches;
    this.onClose = onClose;
    this.build();
  }

  get open(): boolean {
    return this.isOpen;
  }

  private build(): void {
    const doc = this.content.ownerDocument;
    ensureStyles(doc);
    const { labels } = this;

    const panel = doc.createElement('div');
    panel.className = 'rte-find-replace';
    panel.setAttribute('role', 'search');
    panel.setAttribute('aria-label', labels.panel);
    panel.hidden = true;

    // Find row: [ query  Aa  W  .* ] 3 of 12  ↑ ↓ ×
    const findRow = doc.createElement('div');
    findRow.className = 'rte-find-replace__row';
    const findField = doc.createElement('div');
    findField.className = 'rte-find-replace__field';
    const findInput = doc.createElement('input');
    findInput.type = 'text';
    findInput.className = 'rte-find-replace__input';
    findInput.setAttribute('aria-label', labels.find);
    findInput.placeholder = labels.find;
    findInput.spellcheck = false;
    findInput.autocomplete = 'off';
    findInput.setAttribute('enterkeyhint', 'search');
    findField.append(findInput);

    const toggle = (key: 'matchCase' | 'wholeWord' | 'regex' | 'preserveCase', text: string, label: string, field: HTMLElement) => {
      const element = button(doc, 'rte-find-replace__toggle', label, text);
      element.setAttribute('aria-pressed', 'false');
      element.addEventListener('click', () => {
        this.options[key] = !this.options[key];
        element.setAttribute('aria-pressed', String(this.options[key]));
        // Preserve case changes only what a replacement writes, not what is found.
        if (key !== 'preserveCase') this.search({ scroll: true });
      });
      field.append(element);
      return element;
    };
    const findToggles = {
      matchCase: toggle('matchCase', 'Aa', labels.matchCase, findField),
      wholeWord: toggle('wholeWord', '<u>ab</u>', labels.wholeWord, findField),
      regex: toggle('regex', '.*', labels.regex, findField),
    };

    const status = doc.createElement('span');
    status.className = 'rte-find-replace__status';
    status.setAttribute('aria-hidden', 'true');

    this.prevButton = button(doc, 'rte-find-replace__icon', `${labels.previous} (Shift+Enter)`, ICONS.up);
    this.nextButton = button(doc, 'rte-find-replace__icon', `${labels.next} (Enter)`, ICONS.down);
    const closeButton = button(doc, 'rte-find-replace__icon', `${labels.close} (Esc)`, ICONS.close);
    this.prevButton.addEventListener('click', () => this.step(-1));
    this.nextButton.addEventListener('click', () => this.step(1));
    closeButton.addEventListener('click', () => this.close(true));
    findRow.append(findField, status, this.prevButton, this.nextButton, closeButton);

    // Replace row: [ replacement ] Replace  Replace all
    const replaceRow = doc.createElement('div');
    replaceRow.className = 'rte-find-replace__row';
    const replaceField = doc.createElement('div');
    replaceField.className = 'rte-find-replace__field';
    const replaceInput = doc.createElement('input');
    replaceInput.type = 'text';
    replaceInput.className = 'rte-find-replace__input';
    replaceInput.setAttribute('aria-label', labels.replace);
    replaceInput.placeholder = labels.replace;
    replaceInput.spellcheck = false;
    replaceInput.autocomplete = 'off';
    replaceField.append(replaceInput);
    this.toggles = { ...findToggles, preserveCase: toggle('preserveCase', 'AB', labels.preserveCase, replaceField) };
    this.replaceButton = button(doc, 'rte-find-replace__button', `${labels.replaceOne} (Enter)`, '');
    this.replaceButton.textContent = labels.replaceOne;
    this.replaceAllButton = button(doc, 'rte-find-replace__button', `${labels.replaceAll} (${IS_MAC ? '⌘' : 'Ctrl+'}Enter)`, '');
    this.replaceAllButton.textContent = labels.replaceAll;
    this.replaceButton.addEventListener('click', () => this.replaceCurrent());
    this.replaceAllButton.addEventListener('click', () => this.replaceAll());
    replaceRow.append(replaceField, this.replaceButton, this.replaceAllButton);

    // Screen readers hear the count and results here; the visible count is hidden from them so it is not read twice.
    const announcer = doc.createElement('div');
    announcer.className = 'rte-find-replace__sr';
    announcer.setAttribute('role', 'status');
    announcer.setAttribute('aria-live', 'polite');

    panel.append(findRow, replaceRow, announcer);

    findInput.addEventListener('input', () => {
      if (this.searchTimer) clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(whilePageLives(() => this.search({ scroll: true, fromSelection: true })), 60);
    });
    panel.addEventListener('keydown', (event) => this.handlePanelKey(event));

    this.panel = panel;
    this.findInput = findInput;
    this.findField = findField;
    this.replaceInput = replaceInput;
    this.replaceRow = replaceRow;
    this.status = status;
    this.announcer = announcer;
    sessionsByPanel.set(panel, this);
  }

  // -- open / close -----------------------------------------------------------------------------------------------

  show(focus: 'find' | 'replace' = 'find', params?: FindReplaceParams): void {
    const editable = isEditable(this.content);
    this.replaceRow.hidden = !editable;

    if (!this.isOpen) {
      this.savedSelection = this.selectionInContent();
      const selected = this.savedSelection?.toString() ?? '';
      if (selected && !/[\r\n]/.test(selected) && selected.length <= 200) this.findInput.value = selected;
      if (!this.panel.isConnected) this.root.appendChild(this.panel);
      this.panel.hidden = false;
      this.isOpen = true;
      this.dock = 'top';
      this.attach();
      this.setToolbarState(true);
    }

    if (params) this.applyParams(params);
    this.position();
    const target = focus === 'replace' && editable ? this.replaceInput : this.findInput;
    target.focus({ preventScroll: true });
    target.select();
    this.search({ scroll: true, fromSelection: true });
  }

  close(restoreFocus: boolean): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    const target = this.matches[this.current]?.range ?? this.savedSelection;
    this.detach();
    this.clearPaint();
    this.matches = [];
    this.current = -1;
    this.panel.hidden = true;
    this.setToolbarState(false);

    if (restoreFocus && this.content.isConnected) {
      this.content.focus({ preventScroll: true });
      if (target && target.startContainer.isConnected) {
        const selection = activeSelection();
        selection?.removeAllRanges();
        selection?.addRange(target.cloneRange());
      }
    }
    this.onClose(this);
  }

  destroy(): void {
    this.close(false);
    this.panel.remove();
    this.marks?.remove();
  }

  private applyParams(params: FindReplaceParams): void {
    if (typeof params.find === 'string') this.findInput.value = params.find;
    if (typeof params.replace === 'string') this.replaceInput.value = params.replace;
    for (const key of ['matchCase', 'wholeWord', 'regex', 'preserveCase'] as const) {
      if (typeof params[key] === 'boolean') {
        this.options[key] = params[key] as boolean;
        this.toggles[key].setAttribute('aria-pressed', String(this.options[key]));
      }
    }
  }

  private selectionInContent(): Range | null {
    const selection = activeSelection();
    if (!selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    return this.content.contains(range.commonAncestorContainer) ? range.cloneRange() : null;
  }

  private setToolbarState(active: boolean): void {
    const buttons = this.root.querySelectorAll(`[data-command="${TOGGLE_COMMAND}"]`);
    buttons.forEach((element) => {
      element.classList.toggle('active', active);
      element.setAttribute('data-active', String(active));
      element.setAttribute('aria-pressed', String(active));
    });
  }

  // -- listeners --------------------------------------------------------------------------------------------------

  private readonly onViewportChange = () => {
    if (!this.content.isConnected) {
      this.close(false);
      return;
    }
    this.position();
    if (!getHighlights()) this.drawMarks();
  };

  private readonly onContentKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      event.stopPropagation();
      this.close(true);
    }
  };

  private attach(): void {
    window.addEventListener('scroll', this.onViewportChange, true);
    window.addEventListener('resize', this.onViewportChange);
    this.content.addEventListener('keydown', this.onContentKey);
    if (typeof MutationObserver === 'function') {
      this.observer = new MutationObserver(() => {
        if (this.mutating) return;
        if (this.refreshTimer) clearTimeout(this.refreshTimer);
        this.refreshTimer = setTimeout(whilePageLives(() => this.search({ scroll: false })), 150);
      });
      this.observer.observe(this.content, { subtree: true, childList: true, characterData: true });
    }
  }

  private detach(): void {
    window.removeEventListener('scroll', this.onViewportChange, true);
    window.removeEventListener('resize', this.onViewportChange);
    this.content.removeEventListener('keydown', this.onContentKey);
    this.observer?.disconnect();
    this.observer = null;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.refreshTimer = null;
    this.searchTimer = null;
  }

  private handlePanelKey(event: KeyboardEvent): void {
    const mod = IS_MAC ? event.metaKey : event.ctrlKey;
    const key = event.key;
    let handled = true;

    if (key === 'Escape') {
      this.close(true);
    } else if (key === 'F3' || (mod && !event.altKey && key.toLowerCase() === 'g')) {
      this.step(event.shiftKey ? -1 : 1);
    } else if (mod && !event.altKey && !event.shiftKey && key.toLowerCase() === 'f') {
      this.findInput.focus();
      this.findInput.select();
    } else if (key === 'Enter' && event.target === this.findInput && !event.isComposing) {
      this.step(event.shiftKey ? -1 : 1);
    } else if (key === 'Enter' && event.target === this.replaceInput && !event.isComposing) {
      if (mod) this.replaceAll();
      else this.replaceCurrent();
    } else {
      handled = false;
    }

    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  // -- search -----------------------------------------------------------------------------------------------------

  private get findOptions(): FindOptions {
    return { ...this.options, maxMatches: this.maxMatches };
  }

  /**
   * Searches again. The current match stays the one at (or after) where it was: the previous current match, or with
   * `fromSelection` the editor's selection when the panel opened.
   */
  search({ scroll, fromSelection = false, after }: { scroll: boolean; fromSelection?: boolean; after?: Range | null }): void {
    if (!this.isOpen) return;
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    const anchor = after ?? (fromSelection ? this.savedSelection : this.matches[this.current]?.range) ?? null;
    const query = this.findInput.value;
    const result = findInElement(this.content, query, this.findOptions);
    this.matches = result.matches;
    this.truncated = result.truncated;
    this.error = result.error;

    this.current = this.matches.length === 0 ? -1 : 0;
    if (anchor && anchor.startContainer.isConnected && this.matches.length > 0) {
      const index = this.matches.findIndex((match) => {
        try {
          return match.range.compareBoundaryPoints(Range.START_TO_START, anchor) >= 0;
        } catch {
          return false;
        }
      });
      this.current = index >= 0 ? index : 0;
    }
    this.render(scroll);
  }

  step(delta: 1 | -1): void {
    if (!this.isOpen) return;
    // Enter right after typing: run the search the keystrokes asked for first, then move on from its first match.
    if (this.searchTimer) this.search({ scroll: false, fromSelection: true });
    if (this.matches.length === 0) {
      this.search({ scroll: true });
      return;
    }
    this.current = (this.current + delta + this.matches.length) % this.matches.length;
    this.render(true);
  }

  // -- replace ----------------------------------------------------------------------------------------------------

  replaceCurrent(): boolean {
    if (!this.isOpen || !isEditable(this.content)) return false;
    // Enter right after typing in the Find field: replace a match of what was typed, not of the previous search.
    if (this.searchTimer) this.search({ scroll: false, fromSelection: true });
    const match = this.matches[this.current];
    if (!match) return false;
    const query = this.findInput.value;
    const text = expandReplacement(match, this.replaceInput.value, query, this.options);
    let caret: Range | null = null;
    this.edit(() => {
      caret = replaceMatch(this.content, match, text);
    });
    // The next match is the first one after the inserted text, so replacing "cat" with "cats" moves on.
    this.search({ scroll: true, after: caret });
    return caret !== null;
  }

  replaceAll(): number {
    if (!this.isOpen || !isEditable(this.content)) return 0;
    const query = this.findInput.value;
    if (!query) return 0;
    let count = 0;
    this.edit(() => {
      count = replaceAllInElement(this.content, query, this.replaceInput.value, this.options);
    });
    this.search({ scroll: false });
    this.announce(this.labels.replaced(count));
    this.status.textContent = this.labels.replaced(count);
    this.status.setAttribute('data-state', 'idle');
    return count;
  }

  /** Runs a change to the content as one undoable step that the editor's onChange hears about. */
  private edit(change: () => void): void {
    const before = this.content.innerHTML;
    this.mutating = true;
    try {
      change();
    } finally {
      this.observer?.takeRecords();
      this.mutating = false;
    }
    const after = this.content.innerHTML;
    if (before === after) return;
    recordDomHistory(this.content, before, after);
    this.content.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // -- rendering --------------------------------------------------------------------------------------------------

  private render(scroll: boolean): void {
    const { labels } = this;
    const total = this.matches.length;
    const query = this.findInput.value;

    let text = '';
    let state = 'idle';
    if (this.error) {
      text = labels.invalidRegex;
      state = 'error';
    } else if (query && total === 0) {
      text = labels.noResults;
      state = 'empty';
    } else if (total > 0) {
      text = labels.count(this.current + 1, total, this.truncated);
      state = 'results';
    }
    this.status.textContent = text;
    this.status.setAttribute('data-state', state);
    this.findField.setAttribute('data-invalid', String(Boolean(this.error)));
    this.findInput.setAttribute('aria-invalid', String(Boolean(this.error)));
    this.announce(text);

    const none = total === 0;
    this.prevButton.disabled = none;
    this.nextButton.disabled = none;
    this.replaceButton.disabled = none;
    this.replaceAllButton.disabled = none;

    this.paint();
    if (scroll) this.scrollToCurrent();
  }

  private announce(text: string): void {
    if (this.announcer.textContent !== text) this.announcer.textContent = text;
  }

  private clearPaint(): void {
    const highlights = getHighlights();
    if (highlights) {
      this.paintedRanges.forEach((range) => highlights.all.delete(range));
      if (this.paintedCurrent) highlights.current.delete(this.paintedCurrent);
    }
    this.paintedRanges = [];
    this.paintedCurrent = null;
    this.marks?.replaceChildren();
  }

  private paint(): void {
    this.clearPaint();
    const currentRange = this.matches[this.current]?.range ?? null;
    const highlights = getHighlights();
    if (highlights) {
      this.paintedRanges = this.matches.map((match) => match.range);
      this.paintedRanges.forEach((range) => highlights.all.add(range));
      if (currentRange) {
        highlights.current.add(currentRange);
        this.paintedCurrent = currentRange;
      }
      return;
    }
    // No highlight API: boxes over the matches. Not the selection: Firefox moves the focus into the text when its
    // selection is set, and the next Enter typed in Find would then replace the match.
    this.drawMarks();
  }

  /** Draws the matches in view as boxes in a layer over the editor, the current one stronger. */
  private drawMarks(): void {
    if (!this.isOpen || !this.matches.length) {
      this.marks?.replaceChildren();
      return;
    }
    if (!this.marks) {
      this.marks = document.createElement('div');
      this.marks.className = 'rte-find-replace__marks';
      this.marks.setAttribute('aria-hidden', 'true');
    }
    if (!this.marks.isConnected) this.root.appendChild(this.marks);
    // `fixed` is relative to an ancestor with a transform: measure where the layer really is.
    const layer = this.marks.getBoundingClientRect();
    const view = this.content.getBoundingClientRect();
    const top = Math.max(view.top, 0);
    const bottom = Math.min(view.bottom, window.innerHeight || view.bottom);
    const boxes: HTMLElement[] = [];
    this.matches.forEach((match, index) => {
      if (boxes.length >= 400 || !match.range.startContainer.isConnected) return;
      Array.from(match.range.getClientRects?.() ?? []).forEach((rect) => {
        const left = Math.max(rect.left, view.left);
        const right = Math.min(rect.right, view.right);
        const boxTop = Math.max(rect.top, top);
        const boxBottom = Math.min(rect.bottom, bottom);
        if (right <= left || boxBottom <= boxTop) return; // scrolled out of the editor
        const box = document.createElement('div');
        box.className = 'rte-find-replace__mark';
        if (index === this.current) box.setAttribute('data-current', 'true');
        box.style.left = `${left - layer.left}px`;
        box.style.top = `${boxTop - layer.top}px`;
        box.style.width = `${right - left}px`;
        box.style.height = `${boxBottom - boxTop}px`;
        boxes.push(box);
      });
    });
    this.marks.replaceChildren(...boxes);
  }

  private scrollToCurrent(): void {
    const range = this.matches[this.current]?.range;
    if (!range) return;
    const node = range.startContainer;
    const element = node.nodeType === 1 ? (node as Element) : node.parentElement;
    if (!element) return;

    const measure = () => {
      const rect = range.getBoundingClientRect?.();
      return rect && (rect.width > 0 || rect.height > 0) ? rect : null;
    };
    const visible = (rect: DOMRect) => {
      const view = this.content.getBoundingClientRect();
      return rect.top >= Math.max(view.top, 0) && rect.bottom <= Math.min(view.bottom, window.innerHeight);
    };

    let rect = measure();
    if (!rect || !visible(rect)) {
      element.scrollIntoView?.({ block: 'center', inline: 'nearest' });
      rect = measure();
    }
    this.position();
    // Still under the panel (a short editor that cannot scroll it free): move the panel to the other end.
    if (rect && this.covers(rect)) {
      this.dock = this.dock === 'top' ? 'bottom' : 'top';
      this.position();
      if (this.covers(rect)) {
        this.dock = this.dock === 'top' ? 'bottom' : 'top';
        this.position();
      }
    }
  }

  private covers(rect: DOMRect): boolean {
    const panel = this.panel.getBoundingClientRect();
    return rect.top < panel.bottom && rect.bottom > panel.top && rect.right > panel.left && rect.left < panel.right;
  }

  /** Keeps the panel at the top right (or bottom right) of the visible part of the editor. */
  private position(): void {
    if (!this.isOpen) return;
    const view = this.content.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
    const width = Math.max(220, Math.min(420, view.width - 16));
    this.panel.style.width = `${width}px`;
    const height = this.panel.offsetHeight || 80;

    const left = Math.max(8, Math.min(view.right - width - 8, viewportWidth - width - 8));
    const highest = Math.max(view.top + 8, 8);
    const lowest = Math.max(8, Math.min(view.bottom, viewportHeight) - height - 8);
    const onScreen = this.dock === 'top' ? Math.min(highest, lowest) : Math.max(highest, lowest);
    // Like `position: sticky`: stay on screen while any of the editor is, but leave with it once it scrolls away,
    // between the editor's own top and bottom positions (in either order: a short editor is lower than the panel).
    const atTop = view.top + 8;
    const atBottom = view.bottom - height - 8;
    const top = Math.min(Math.max(onScreen, Math.min(atTop, atBottom)), Math.max(atTop, atBottom));

    this.panel.style.left = `${left}px`;
    this.panel.style.top = `${top}px`;
    this.panel.setAttribute('data-dock', this.dock);
    // An ancestor with a transform makes `fixed` relative to it: correct by the difference.
    const actual = this.panel.getBoundingClientRect();
    const dx = actual.left - left;
    const dy = actual.top - top;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      this.panel.style.left = `${left - dx}px`;
      this.panel.style.top = `${top - dy}px`;
    }
  }
}

/**
 * Find and replace for the editor: Cmd/Ctrl+F opens a search panel that highlights every match, with match case,
 * whole words and regular expressions, and replaces one match or all of them as one undo step.
 */
export const FindReplacePlugin = (options: FindReplacePluginOptions = {}): Plugin => {
  const labels: FindReplaceLabels = { ...DEFAULT_LABELS, ...(options.labels ?? {}) };
  const maxMatches = options.maxMatches ?? 5000;
  const captureBrowserFind = options.captureBrowserFind !== false;
  const ownSessions = new Set<FindSession>();

  // One panel per editor, whichever plugin instance asks: pages that give every editor its own instance reach a
  // command through the shared command bridge, which may hold another editor's instance.
  const sessionFor = (context?: CommandContext, create = true): FindSession | null => {
    const content = resolveContent(context);
    if (!content) return null;
    let session = sessionsByContent.get(content) ?? null;
    if (!session && create) {
      session = new FindSession(content, labels, maxMatches, () => undefined);
      sessionsByContent.set(content, session);
      ownSessions.add(session);
    }
    return session;
  };

  const openFindReplace = (...args: unknown[]): boolean => {
    const { params, context } = splitArgs(args);
    const session = sessionFor(context);
    if (!session) return false;
    session.show((params as { focus?: 'find' | 'replace' } | undefined)?.focus ?? 'find', params);
    return true;
  };

  const toggleFindReplace = (...args: unknown[]): boolean => {
    const { context } = splitArgs(args);
    const session = sessionFor(context);
    if (!session) return false;
    if (session.open) session.close(true);
    else session.show('find');
    return true;
  };

  const closeFindReplace = (...args: unknown[]): boolean => {
    const session = sessionFor(splitArgs(args).context, false);
    if (!session?.open) return false;
    session.close(true);
    return true;
  };

  const stepCommand = (delta: 1 | -1) => (...args: unknown[]): boolean => {
    const session = sessionFor(splitArgs(args).context);
    if (!session) return false;
    if (!session.open) session.show('find');
    else session.step(delta);
    return true;
  };

  const replaceCurrentMatch = (...args: unknown[]): boolean => {
    const session = sessionFor(splitArgs(args).context, false);
    return session?.open ? session.replaceCurrent() : false;
  };

  /**
   * With `{ find, replace }` it replaces every match without the panel; otherwise it runs the open panel's Replace
   * all. True when something was replaced (`replaceAllInElement` returns the count, for code that needs it).
   */
  const replaceAllMatches = (...args: unknown[]): boolean => {
    const { params, context } = splitArgs(args);
    if (params && typeof params.find === 'string') {
      const content = resolveContent(context);
      if (!content || !isEditable(content) || !params.find) return false;
      const before = content.innerHTML;
      const count = replaceAllInElement(content, params.find, params.replace ?? '', params);
      const after = content.innerHTML;
      if (before !== after) {
        recordDomHistory(content, before, after);
        content.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return count > 0;
    }
    const session = sessionFor(context, false);
    return session?.open ? session.replaceAll() > 0 : false;
  };

  const keymap: NonNullable<Plugin['keymap']> = {
    // Only while the panel is open; otherwise F3 stays the browser's.
    'F3': (_event: KeyboardEvent, context?: CommandContext) => (sessionFor(context, false)?.open ? stepCommand(1)(context) : false),
    'Shift-F3': (_event: KeyboardEvent, context?: CommandContext) => (sessionFor(context, false)?.open ? stepCommand(-1)(context) : false),
  };
  if (captureBrowserFind) {
    keymap['Mod-f'] = (_event: KeyboardEvent, context?: CommandContext) => openFindReplace({ focus: 'find' }, context);
    // Ctrl+H is Word's and Google Docs' replace key on Windows and Linux; on a Mac it deletes a character.
    if (!IS_MAC) {
      keymap['Ctrl-h'] = (_event: KeyboardEvent, context?: CommandContext) => openFindReplace({ focus: 'replace' }, context);
    }
  }

  const plugin: Plugin = {
    name: 'findReplace',

    toolbar: [
      {
        label: 'Find and Replace',
        command: TOGGLE_COMMAND,
        icon: ICONS.search,
        shortcut: 'Mod+F',
      },
    ],

    commands: {
      toggleFindReplace,
      openFindReplace,
      closeFindReplace,
      findNext: stepCommand(1),
      findPrevious: stepCommand(-1),
      replaceCurrentMatch,
      replaceAllMatches,
    },

    keymap,

    destroy: (context?: { editorElement?: HTMLElement }) => {
      leavingEditors(context, plugin, Array.from(ownSessions, (session) => session.content)).forEach((content) => {
        const session = sessionsByContent.get(content);
        if (!session) return;
        session.destroy();
        sessionsByContent.delete(content);
        ownSessions.delete(session);
      });
    },
  };
  return plugin;
};
