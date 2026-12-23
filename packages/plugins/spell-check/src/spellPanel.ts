import { focusDockedPanel, openDockedPanel, revealBesidePanel, type DockedPanel } from '../../shared/dockedPanel';
import { whilePageLives } from '../../shared/whilePageLives';
import { recordDomHistory } from '../../shared/historyHelpers';
import { createStyleElement } from '../../shared/injectedStyles';
import { mountOverlay } from '../../shared/overlayHost';
import { deepActiveElement } from '../../shared/shadowSelection';
import { loadEnglish, toDictionary, type SpellCheckDictionary } from './dictionary';
import type { SpellCheckPluginOptions } from './SpellCheckPlugin.native';
import { editDistance } from './suggestions';
import { rangeIn, replaceRange, textRuns } from './textRuns';
import { Underlines } from './underlines';
import { findWords, isMisspelled, suggestFor } from './words';

const STYLE_ID = 'rte-spell-panel-styles';
const DEFAULT_STORAGE_KEY = 'rte-custom-dictionary';
const RECHECK_DELAY = 350;
/** Rows drawn at once; the rest follow as these are dealt with. */
const MAX_ROWS = 100;

const CHECK_ICON =
  '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/></svg>';

const CSS = `
  .rte-spell-panel { --rte-spell-wrong: #b42318; }
  :is([theme="dark"], [data-theme="dark"], .dark, .editora-theme-dark) .rte-spell-panel { --rte-spell-wrong: #ff9a8f; }
  .rte-spell-summary { margin: 0 0 12px; color: var(--rte-color-text-secondary, #475569); }
  .rte-spell-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .rte-spell-item { border: 1px solid var(--rte-color-border-light, #e5e7eb); border-radius: 10px; }
  .rte-spell-item[data-open="true"] { border-color: var(--rte-ui-accent-line, #2563eb); }
  .rte-spell-toggle {
    display: flex; align-items: baseline; gap: 8px; width: 100%; margin: 0; padding: 10px 12px; border: 0; border-radius: 10px;
    background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
  }
  .rte-spell-toggle:hover { background: var(--rte-color-bg-hover, #f1f5f9); }
  .rte-spell-word { font-weight: 600; color: var(--rte-spell-wrong); overflow-wrap: anywhere; }
  .rte-spell-count { margin-left: auto; white-space: nowrap; font-size: 12px; color: var(--rte-color-text-secondary, #475569); }
  .rte-spell-details { padding: 2px 12px 12px; }
  .rte-spell-details p { margin: 0 0 8px; color: var(--rte-color-text-secondary, #475569); overflow-wrap: anywhere; }
  .rte-spell-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .rte-spell-row + .rte-spell-row { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--rte-color-border-light, #e5e7eb); }
  .rte-spell-button {
    min-height: 32px; padding: 4px 12px; border: 1px solid var(--rte-color-border, #d1d5db); border-radius: 7px;
    background: var(--rte-color-bg-primary, #ffffff); color: var(--rte-color-text-primary, #111827);
    font: inherit; font-weight: 500; cursor: pointer;
  }
  .rte-spell-button:hover { background: var(--rte-color-bg-hover, #f1f5f9); }
  .rte-spell-none { padding: 24px 8px; text-align: center; color: var(--rte-color-text-secondary, #475569); }
  .rte-spell-none strong { display: block; margin: 8px 0 4px; font-size: 14px; color: var(--rte-color-text-primary, #111827); }
  .rte-spell-status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .rte-docked-panel[data-layout="sheet"] .rte-spell-button { min-height: 40px; }

  .rte-spell-menu {
    position: fixed; z-index: 1300; min-width: 190px; max-width: min(320px, calc(100vw - 16px)); padding: 5px;
    border: 1px solid #d1d5db; border-radius: 10px; background: #ffffff; color: #111827; box-shadow: 0 12px 30px rgba(15, 23, 42, 0.2);
    font: 13px/1.4 var(--rte-font-family-base, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif);
  }
  .rte-spell-menu button {
    display: block; width: 100%; padding: 7px 10px; border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
  }
  .rte-spell-menu button[data-suggestion] { font-weight: 600; }
  .rte-spell-menu button:hover, .rte-spell-menu button:focus { background: #eef2f7; outline: none; }
  .rte-spell-menu button:focus-visible { box-shadow: inset 0 0 0 2px #2563eb; }
  .rte-spell-menu hr { margin: 5px 0; border: 0; border-top: 1px solid #e5e7eb; }
  .rte-spell-menu.rte-ui-theme-dark { border-color: #4b5563; background: #1f2937; color: #f3f4f6; }
  .rte-spell-menu.rte-ui-theme-dark button:hover, .rte-spell-menu.rte-ui-theme-dark button:focus { background: #374151; }
  .rte-spell-menu.rte-ui-theme-dark button:focus-visible { box-shadow: inset 0 0 0 2px #93c5fd; }
  .rte-spell-menu.rte-ui-theme-dark hr { border-color: #4b5563; }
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

function button(className: string, text: string, onClick: () => void): HTMLButtonElement {
  const element = el('button', className, text);
  element.type = 'button';
  element.addEventListener('click', onClick);
  return element;
}

// ---- Words the person added. Kept in this browser, shared by all its editors with the same storage key.

const lower = (word: string) => word.replace(/\u2019/g, "'").toLowerCase();

function readStored(key: string | null): string[] {
  if (!key) return [];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(saved) ? saved.filter((word): word is string => typeof word === 'string') : [];
  } catch {
    return []; // Storage is off, or holds something else.
  }
}

function store(key: string | null, word: string): void {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify([...new Set([...readStored(key), word])]));
  } catch {
    // Storage is off or full: the word is still accepted until the page is reloaded.
  }
}

/** Words added since the page was loaded, by storage key: they count even when storage is off. */
const added = new Map<string | null, Set<string>>();

function addedFor(key: string | null): Set<string> {
  let words = added.get(key);
  if (!words) added.set(key, (words = new Set()));
  return words;
}

// ----

interface Mistake {
  word: string;
  /** The words around it, to tell which one is meant. */
  context: string;
  ranges: Range[];
}

let idCounter = 0;

class SpellPanel {
  private readonly panel: DockedPanel;
  private readonly underlines: Underlines;
  private readonly status = el('div', 'rte-spell-status');
  private readonly summary = el('p', 'rte-spell-summary');
  private readonly list = el('ul', 'rte-spell-list');
  private readonly none = el('div', 'rte-spell-none');
  private readonly observer: MutationObserver;
  private readonly accepted: Set<string>;
  private readonly storageKey: string | null;
  private readonly nativeSpellcheck: string | null;
  private readonly verdicts = new Map<string, boolean>();
  private readonly suggestions = new Map<string, string[]>();
  private mistakes: Mistake[] = [];
  private open: string | null = null;
  private drawn = '';
  private timer: ReturnType<typeof setTimeout> | undefined;
  private menu: HTMLElement | null = null;

  constructor(
    private readonly content: HTMLElement,
    private readonly dictionary: SpellCheckDictionary,
    private readonly options: SpellCheckPluginOptions,
    onClose: () => void,
  ) {
    ensureStyles();
    this.storageKey = options.storageKey === undefined ? DEFAULT_STORAGE_KEY : options.storageKey;
    this.accepted = new Set([...(options.words ?? []), ...readStored(this.storageKey)].map(lower));

    // The browser's own underlines would sit on top of these, and disagree with them.
    this.nativeSpellcheck = content.getAttribute('spellcheck');
    content.setAttribute('spellcheck', 'false');

    this.panel = openDockedPanel({
      content,
      className: 'rte-spell-panel',
      title: 'Spelling',
      onClose: () => {
        clearTimeout(this.timer);
        this.observer?.disconnect();
        this.closeMenu();
        this.underlines.destroy();
        content.removeEventListener('contextmenu', this.onContextMenu);
        window.removeEventListener('scroll', this.underlines.place, true);
        window.removeEventListener('resize', this.underlines.place);
        if (this.nativeSpellcheck === null) content.removeAttribute('spellcheck');
        else content.setAttribute('spellcheck', this.nativeSpellcheck);
        onClose();
      },
    });
    this.underlines = new Underlines(content, this.panel.root);
    this.status.setAttribute('role', 'status');
    this.none.innerHTML = CHECK_ICON;
    this.none.append(el('strong', '', 'No misspelled words found'), 'Words that are spelled right but used wrong are not caught.');
    this.panel.body.append(this.status, this.summary, this.list, this.none);
    this.panel.footer.hidden = false;
    this.panel.footer.textContent = options.dictionary
      ? 'Capitalized words that are not in the dictionary are taken for names.'
      : 'English, American and British. Capitalized words that are not in the dictionary are taken for names.';

    this.check();
    this.draw();
    focusDockedPanel(this.panel);

    this.observer = new MutationObserver(() => {
      clearTimeout(this.timer);
      this.timer = setTimeout(whilePageLives(() => this.recheck()), RECHECK_DELAY);
      this.underlines.place();
    });
    this.observer.observe(content, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['contenteditable', 'lang'] });
    content.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('scroll', this.underlines.place, true);
    window.addEventListener('resize', this.underlines.place);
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

  private isAccepted(word: string): boolean {
    const written = lower(word);
    const plain = written.replace(/'s$/, '');
    const words = addedFor(this.storageKey);
    return this.accepted.has(written) || this.accepted.has(plain) || words.has(written) || words.has(plain);
  }

  private suggest(word: string): string[] {
    let list = this.suggestions.get(word);
    if (!list) {
      list = suggestFor(word, this.dictionary);
      this.suggestions.set(word, list);
    }
    return list;
  }

  private check(): void {
    const byWord = new Map<string, Mistake>();
    for (const run of textRuns(this.content, this.options.language ?? 'en')) {
      for (const found of findWords(run.text)) {
        if (this.isAccepted(found.word)) continue;
        const key = `${found.startsSentence ? '1' : '0'}${found.word}`;
        let wrong = this.verdicts.get(key);
        if (wrong === undefined) {
          wrong = isMisspelled(found, this.dictionary, (word, best) => editDistance(word.toLowerCase(), best.toLowerCase(), 1) <= 1);
          this.verdicts.set(key, wrong);
        }
        if (!wrong) continue;
        const range = rangeIn(run, found.start, found.end);
        const mistake = byWord.get(found.word);
        if (mistake) {
          mistake.ranges.push(range);
          continue;
        }
        const before = run.text.slice(Math.max(0, found.start - 30), found.start).replace(/^\S*\s/, '');
        const after = run.text.slice(found.end, found.end + 30).replace(/\s\S*$/, '');
        byWord.set(found.word, { word: found.word, context: `${before}${run.text.slice(found.start, found.end)}${after}`.replace(/\s+/g, ' ').trim(), ranges: [range] });
      }
    }
    this.mistakes = [...byWord.values()];
    if (!byWord.has(this.open ?? '')) this.open = null;
    this.paint();
  }

  private paint(): void {
    const current = this.mistakes.find((mistake) => mistake.word === this.open)?.ranges ?? [];
    this.underlines.show(this.mistakes.flatMap((mistake) => mistake.ranges), current);
  }

  private recheck(): void {
    clearTimeout(this.timer);
    this.check();
    this.draw();
  }

  private summaryText(): string {
    const count = this.mistakes.length;
    return count === 0 ? 'No misspelled words found' : `${count} ${count === 1 ? 'word' : 'words'} to check`;
  }

  private draw(): void {
    const key = JSON.stringify([this.editable, this.mistakes.map(({ word, context, ranges }) => [word, context, ranges.length])]);
    if (key === this.drawn) return;
    this.drawn = key;
    const hadFocus = this.list.contains(deepActiveElement());
    const count = this.mistakes.length;
    this.summary.textContent = count > MAX_ROWS ? `${this.summaryText()}. The first ${MAX_ROWS} are shown.` : this.summaryText();
    this.summary.hidden = this.list.hidden = count === 0;
    this.none.hidden = count > 0;
    this.list.replaceChildren(...this.mistakes.slice(0, MAX_ROWS).map((mistake) => this.drawMistake(mistake)));
    if (hadFocus) this.focusRow(0);
  }

  private focusRow(index: number): void {
    const toggles = this.list.querySelectorAll<HTMLElement>('.rte-spell-toggle');
    const target =
      this.list.querySelector<HTMLElement>('[data-open="true"] .rte-spell-toggle') ??
      toggles[Math.min(index, toggles.length - 1)] ??
      this.panel.element.querySelector<HTMLElement>('.rte-docked-close');
    target?.focus({ preventScroll: true });
  }

  private drawMistake(mistake: Mistake): HTMLLIElement {
    const { word } = mistake;
    const item = el('li', 'rte-spell-item');
    item.dataset.word = word;
    const detailsId = `rte-spell-${++idCounter}`;
    const toggle = button('rte-spell-toggle', '', () => {
      this.open = this.open === word ? null : word;
      Array.from(this.list.children).forEach((node) => this.syncRow(node as HTMLElement));
      this.paint();
      const target = this.mistakes.find((candidate) => candidate.word === this.open)?.ranges[0].startContainer.parentElement;
      if (!target) return;
      const { body } = this.panel;
      const below = item.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom + 8;
      const above = item.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
      if (below > 0) body.scrollTop += Math.min(below, above);
      revealBesidePanel(this.panel, target);
      this.underlines.place();
    });
    toggle.setAttribute('aria-controls', detailsId);
    toggle.append(el('span', 'rte-spell-word', word));
    if (mistake.ranges.length > 1) toggle.append(el('span', 'rte-spell-count', `${mistake.ranges.length} times`));
    const details = el('div', 'rte-spell-details');
    details.id = detailsId;
    item.append(toggle, details);
    this.syncRow(item);
    return item;
  }

  /** Suggestions take a moment to work out, so a row gets its contents when it is first opened. */
  private syncRow(item: HTMLElement): void {
    const word = item.dataset.word!;
    const open = this.open === word;
    item.dataset.open = String(open);
    item.querySelector('.rte-spell-toggle')!.setAttribute('aria-expanded', String(open));
    const details = item.querySelector<HTMLElement>('.rte-spell-details')!;
    details.hidden = !open;
    if (!open || details.childNodes.length > 0) return;

    const mistake = this.mistakes.find((candidate) => candidate.word === word);
    if (!mistake) return;
    details.append(el('p', '', `“${mistake.context}”`));
    if (this.editable) {
      const suggestions = this.suggest(word);
      if (suggestions.length === 0) details.append(el('p', '', 'No suggestions.'));
      else {
        const row = el('div', 'rte-spell-row');
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', mistake.ranges.length > 1 ? `Replace all ${mistake.ranges.length} with` : 'Replace with');
        suggestions.forEach((suggestion) => {
          const choice = button('rte-spell-button', suggestion, () => this.replace(word, suggestion));
          choice.dataset.suggestion = suggestion;
          row.append(choice);
        });
        if (mistake.ranges.length > 1) details.append(el('p', '', `Replaces all ${mistake.ranges.length}. Right-click one in the text to change only that one.`));
        details.append(row);
      }
    }
    const row = el('div', 'rte-spell-row');
    row.append(
      button('rte-spell-button', 'Ignore', () => this.ignore(word, true)),
      button('rte-spell-button', 'Add to dictionary', () => this.addWord(word, true)),
    );
    details.append(row);
  }

  /** Replaces one occurrence, or every one. What is replaced is looked up again: the text may have changed since. */
  private replace(word: string, replacement: string, only?: Range): void {
    const index = this.mistakes.findIndex((mistake) => mistake.word === word);
    this.check();
    const ranges = this.mistakes.find((mistake) => mistake.word === word)?.ranges ?? [];
    const targets = only ? ranges.filter((range) => range.startContainer === only.startContainer && range.startOffset === only.startOffset) : ranges;
    if (this.editable && targets.length > 0) {
      const before = this.content.innerHTML;
      // From the end, so that the places still to come do not move.
      [...targets].reverse().forEach((range) => replaceRange(range, replacement));
      recordDomHistory(this.content, before);
      this.content.dispatchEvent(new Event('input', { bubbles: true }));
    }
    this.next(index, `Replaced with ${replacement}.`, !only);
  }

  private ignore(word: string, fromPanel: boolean): void {
    const index = this.mistakes.findIndex((mistake) => mistake.word === word);
    this.accepted.add(lower(word));
    this.next(index, `${word} ignored.`, fromPanel);
  }

  private addWord(word: string, fromPanel: boolean): void {
    const index = this.mistakes.findIndex((mistake) => mistake.word === word);
    const plain = lower(word).replace(/'s$/, '');
    addedFor(this.storageKey).add(plain);
    store(this.storageKey, plain);
    try {
      this.options.onAddWord?.(plain);
    } catch (error) {
      console.error('[SpellCheckPlugin] onAddWord failed:', error);
    }
    this.next(index, `${word} added to the dictionary.`, fromPanel);
    // The other editors on the page know the word now too.
    openPanels.forEach((panel) => panel !== this && panel.recheck());
  }

  /**
   * On to the word that took this one's place, so the list can be worked through from the keyboard. The focus is not
   * looked up: Safari does not give it to a clicked button, and track changes moves it to the suggestion it makes.
   */
  private next(index: number, message: string, fromPanel: boolean): void {
    this.open = null;
    this.recheck();
    this.status.textContent = `${message} ${this.summaryText()}.`;
    if (fromPanel) this.focusRow(Math.max(0, index));
  }

  // ---- Right-click on a word (or Shift+F10 with the caret in it)

  private readonly onContextMenu = (event: MouseEvent): void => {
    this.closeMenu();
    const hit = this.mistakes
      .flatMap((mistake) => mistake.ranges.map((range) => ({ word: mistake.word, range })))
      .find(({ range }) =>
        Array.from(range.getClientRects?.() ?? []).some(
          (box) => event.clientX >= box.left - 1 && event.clientX <= box.right + 1 && event.clientY >= box.top - 1 && event.clientY <= box.bottom + 1,
        ),
      );
    if (!hit) return; // The browser's own menu, as anywhere else.
    event.preventDefault();
    this.openMenu(hit.word, hit.range.cloneRange(), event.clientX, event.clientY);
  };

  private openMenu(word: string, range: Range, x: number, y: number): void {
    const menu = el('div', 'rte-spell-menu');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', `Spelling: ${word}`);
    if (this.content.closest('[theme="dark"], [data-theme="dark"], .dark, .editora-theme-dark')) menu.classList.add('rte-ui-theme-dark');
    const item = (label: string, action: () => void, suggestion = false) => {
      const choice = button('', label, () => {
        this.closeMenu();
        this.content.focus({ preventScroll: true });
        action();
      });
      choice.setAttribute('role', 'menuitem');
      choice.tabIndex = -1;
      if (suggestion) choice.dataset.suggestion = label;
      menu.append(choice);
    };
    const suggestions = this.editable ? this.suggest(word) : [];
    suggestions.forEach((suggestion) => item(suggestion, () => this.replace(word, suggestion, range), true));
    if (suggestions.length > 0) menu.append(el('hr'));
    item('Ignore', () => this.ignore(word, false));
    item('Add to dictionary', () => this.addWord(word, false));

    menu.addEventListener('keydown', (event) => {
      event.stopPropagation();
      const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
      const at = items.indexOf(deepActiveElement() as HTMLElement);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key];
      if (to !== undefined) {
        event.preventDefault();
        items[(to + items.length) % items.length].focus();
      } else if (event.key === 'Escape' || event.key === 'Tab') {
        event.preventDefault();
        this.closeMenu();
        this.content.focus({ preventScroll: true });
      }
    });

    this.menu = menu;
    mountOverlay(menu);
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - box.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - box.height - 8))}px`;
    menu.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', this.onPointerDown, true);
  }

  private readonly onPointerDown = (event: Event): void => {
    if (!event.composedPath().includes(this.menu as EventTarget)) this.closeMenu();
  };

  private closeMenu(): void {
    document.removeEventListener('pointerdown', this.onPointerDown, true);
    this.menu?.remove();
    this.menu = null;
  }
}

const openPanels = new Map<HTMLElement, SpellPanel>();

/** Opens spell check for the editor with this content, or closes it if it is open. */
export async function toggleSpellPanel(content: HTMLElement, options: SpellCheckPluginOptions): Promise<void> {
  openPanels.forEach((panel, element) => {
    if (!panel.connected) panel.close();
    if (!element.isConnected) openPanels.delete(element);
  });
  const existing = openPanels.get(content);
  if (existing) {
    existing.close();
    content.focus({ preventScroll: true });
    return;
  }
  const { dictionary: source } = options;
  const dictionary = source ? toDictionary(await (typeof source === 'function' ? source() : source)) : await loadEnglish();
  if (content.isConnected) openPanels.set(content, new SpellPanel(content, dictionary, options, () => openPanels.delete(content)));
}
