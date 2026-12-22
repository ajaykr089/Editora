import type { Plugin } from '@editora/core';
import { initDialogOverlay, returnFocusToText } from '../../shared/dialogHelpers';
import { recordDomHistory } from '../../shared/historyHelpers';
import { createStyleElement } from '../../shared/injectedStyles';
import { mountOverlay } from '../../shared/overlayHost';
import { sanitizeHtml } from '../../shared/sanitizeHtml';
import { selectionRangeIn } from '../../shared/shadowSelection';

/**
 * Template picker: choose a template by category or search, see it, and insert it at the cursor or replace the
 * document with it. Templates may come from a server or from other users, so their HTML is sanitized before it is
 * shown as well as before it is inserted, and their names are only ever set as text. Both actions are one undo step.
 */

// ============================================================================
// Template Data Model
// ============================================================================
export interface Template {
  id: string;
  name: string;
  category: string;
  html: string;
  description?: string;
  preview?: string;
  tags?: string[];
}

/**
 * Predefined templates
 */
export const PREDEFINED_TEMPLATES: Template[] = [
  {
    id: 'formal-letter',
    name: 'Formal Letter',
    category: 'Letters',
    description: 'Professional business letter template',
    html: `<p><strong>{{ Company Name }}</strong></p>
<p>{{ Today }}</p>
<p>Dear {{ first_name }} {{ last_name }},</p>
<p>I hope this letter finds you well. [Your letter content here]</p>
<p>Thank you for your time and consideration.</p>
<p>Sincerely,<br>Your Name</p>`
  },
  {
    id: 'meeting-notes',
    name: 'Meeting Notes',
    category: 'Notes',
    description: 'Template for meeting notes with attendees and action items',
    html: `<h2>Meeting Notes - {{ today }}</h2>
<p><strong>Attendees:</strong> [List attendees]</p>
<p><strong>Agenda:</strong></p>
<ul>
  <li>[Item 1]</li>
  <li>[Item 2]</li>
  <li>[Item 3]</li>
</ul>
<p><strong>Action Items:</strong></p>
<ul>
  <li>[Owner]: [Task] - [Due Date]</li>
</ul>
<p><strong>Next Meeting:</strong> [Date]</p>`
  },
  {
    id: 'proposal',
    name: 'Project Proposal',
    category: 'Business',
    description: 'Structured project proposal template',
    html: `<h1>Project Proposal</h1>
<h2>Executive Summary</h2>
<p>[Summary of the proposal]</p>
<h2>Objectives</h2>
<ul>
  <li>[Objective 1]</li>
  <li>[Objective 2]</li>
</ul>
<h2>Scope</h2>
<p>[Project scope details]</p>
<h2>Timeline</h2>
<p>[Project timeline]</p>
<h2>Budget</h2>
<p>[Budget details]</p>
<h2>Contact</h2>
<p>{{ first_name }} {{ last_name }}<br>{{ email }}<br>{{ phone }}</p>`
  },
  {
    id: 'faq',
    name: 'FAQ Template',
    category: 'Documentation',
    description: 'FAQ document structure',
    html: `<h1>Frequently Asked Questions</h1>
<h2>General Questions</h2>
<h3>Q: What is this about?</h3>
<p>A: [Answer here]</p>
<h3>Q: Who should use this?</h3>
<p>A: [Answer here]</p>
<h2>Technical Questions</h2>
<h3>Q: How do I get started?</h3>
<p>A: [Answer here]</p>
<h3>Q: What are the requirements?</h3>
<p>A: [Answer here]</p>`
  }
];

/**
 * Template cache
 */
const templateCache: Template[] = [...PREDEFINED_TEMPLATES];

// ============================================================================
// Template Functions
// ============================================================================

/**
 * Get all available templates
 */
export const getAllTemplates = (): Template[] => {
  return templateCache;
};

/**
 * Get templates by category
 */
export const getTemplatesByCategory = (category: string): Template[] => {
  return templateCache.filter(t => t.category === category);
};

/**
 * Get unique template categories
 */
export const getTemplateCategories = (): string[] => {
  const categories = new Set(templateCache.map(t => t.category));
  return Array.from(categories);
};

/**
 * Search templates
 */
export const searchTemplates = (query: string): Template[] => {
  const q = query.toLowerCase();
  return templateCache.filter(t =>
    t.name.toLowerCase().includes(q) ||
    t.description?.toLowerCase().includes(q) ||
    t.tags?.some(tag => tag.toLowerCase().includes(q))
  );
};

/**
 * Makes a template's HTML safe to show and insert. Formatting, headings, tables, images, links, alignment and
 * classes are kept; scripts, event handlers, script URLs, style sheets and form controls are removed.
 */
export const sanitizeTemplate = (html: string): string => sanitizeHtml(html);

/**
 * Add custom template
 */
export const addCustomTemplate = (template: Template): boolean => {
  // Check for duplicate ID
  if (templateCache.some(t => t.id === template.id)) {
    console.warn(`Template with ID ${template.id} already exists`);
    return false;
  }

  templateCache.push(template);
  return true;
};

/**
 * Validate template integrity
 */
export const validateTemplate = (template: Template): boolean => {
  return !!(
    template.id &&
    template.name &&
    template.category &&
    template.html &&
    template.html.trim().length > 0
  );
};

// ============================================================================
// Inserting
// ============================================================================

const CONTENT_SELECTOR = '.rte-content, .editora-content';
const BLOCK_TAGS = new Set(['DIV', 'P', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'TABLE', 'FIGURE', 'DETAILS']);

/** Anything a reader would miss: text, or something that shows without text. */
function hasContent(element: Element): boolean {
  return Boolean((element.textContent ?? '').replace(/[\s\u200b]/g, '') || element.querySelector('img, video, audio, iframe, table, hr, input, svg, [data-type]'));
}

/**
 * The block a template goes after: the one around the caret or, in a list, the whole list (headings and tables
 * cannot sit between list items). Null when the caret is in bare text, such as a table cell's.
 */
function blockAround(node: Node, content: HTMLElement): HTMLElement | null {
  let found: HTMLElement | null = null;
  for (let current: Node | null = node; current && current !== content; current = current.parentNode) {
    if (!(current instanceof HTMLElement)) continue;
    if (current.tagName === 'TD' || current.tagName === 'TH') break;
    const isList = current.tagName === 'UL' || current.tagName === 'OL';
    if (isList || (!found && BLOCK_TAGS.has(current.tagName))) found = current;
  }
  return found;
}

function commit(content: HTMLElement, beforeHTML: string): void {
  recordDomHistory(content, beforeHTML);
  content.dispatchEvent(new Event('input', { bubbles: true }));
}

function placeCaretAtEndOf(content: HTMLElement, node: Node | null): void {
  let target: Node = node && content.contains(node) ? node : content;
  // Into the last line of text, not after the block: typing there would start outside any paragraph.
  while (target.lastChild && !(target.lastChild instanceof HTMLElement && /^(BR|IMG|HR|INPUT|IFRAME|VIDEO)$/.test(target.lastChild.tagName))) {
    target = target.lastChild;
  }
  const range = document.createRange();
  if (target instanceof HTMLElement && /^(IMG|HR|INPUT|IFRAME|VIDEO|BR)$/.test(target.tagName)) range.setStartAfter(target);
  else range.setStart(target, target instanceof Text ? target.length : target.childNodes.length);
  range.collapse(true);
  returnFocusToText(content, range);
  if (node instanceof HTMLElement) node.scrollIntoView?.({ block: 'nearest' });
}

function insertTemplateAt(content: HTMLElement, savedRange: Range | null, template: Template): void {
  const range = savedRange && content.contains(savedRange.commonAncestorContainer) ? savedRange : document.createRange();
  if (range !== savedRange) {
    range.selectNodeContents(content);
    range.collapse(false);
  }

  const beforeHTML = content.innerHTML;
  const holder = document.createElement('template');
  holder.innerHTML = sanitizeTemplate(template.html);
  const fragment = document.importNode(holder.content, true);
  const lastNode = Array.from(fragment.childNodes).reverse().find((node) => node instanceof HTMLElement || node.textContent?.trim()) ?? null;
  if (!lastNode) return;

  if (!range.collapsed) range.deleteContents();
  const block = blockAround(range.startContainer, content);
  if (block) {
    block.after(fragment);
    // An empty paragraph was only there to hold the caret.
    if (!hasContent(block) && /^(P|DIV|H[1-6])$/.test(block.tagName)) block.remove();
  } else {
    range.insertNode(fragment);
  }
  placeCaretAtEndOf(content, lastNode);
  commit(content, beforeHTML);
}

function replaceWithTemplate(content: HTMLElement, template: Template): void {
  const beforeHTML = content.innerHTML;
  content.innerHTML = sanitizeTemplate(template.html);
  placeCaretAtEndOf(content, content.lastElementChild);
  commit(content, beforeHTML);
}

// ============================================================================
// Dialog
// ============================================================================

const DARK_THEME_SELECTOR = '[theme="dark"], [data-theme="dark"], .dark, .editora-theme-dark';
const ALL = '';
let closeOpenDialog: (() => void) | null = null;
let idCounter = 0;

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

function resolveContent(context: any): HTMLElement | null {
  if (context?.contentElement instanceof HTMLElement) return context.contentElement;
  const root = (window as any).__editoraCommandEditorRoot;
  if (root instanceof HTMLElement && root.isConnected) {
    const content = root.closest<HTMLElement>(CONTENT_SELECTOR) ?? root.querySelector<HTMLElement>(CONTENT_SELECTOR);
    if (content) return content;
  }
  const node = window.getSelection()?.anchorNode;
  const element = node instanceof Element ? node : node?.parentElement;
  return element?.closest<HTMLElement>(CONTENT_SELECTOR) ?? document.querySelector<HTMLElement>(CONTENT_SELECTOR);
}

function openTemplateDialog(content: HTMLElement): void {
  closeOpenDialog?.();
  injectStyles();
  const savedRange = selectionRangeIn(content);

  let category = ALL;
  let term = '';
  let shown: Template[] = [];
  let selected: Template | null = null;

  const overlay = el('div', 'rte-template-overlay');
  initDialogOverlay(overlay);
  if (content.closest(DARK_THEME_SELECTOR)) overlay.classList.add('rte-ui-theme-dark');
  const dialog = el('div', 'rte-template-dialog');
  overlay.append(dialog);

  const close = () => {
    if (closeOpenDialog !== close) return;
    closeOpenDialog = null;
    document.removeEventListener('keydown', onKeydown, true);
    overlay.remove();
  };
  const cancel = () => {
    close();
    returnFocusToText(content, savedRange);
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    if (confirming) showPicker();
    else cancel();
  };

  // ---- Header
  const header = el('div', 'rte-template-header');
  const title = el('h2', '', 'Insert template');
  title.id = `rte-template-title-${++idCounter}`;
  dialog.setAttribute('aria-labelledby', title.id);
  const closeButton = button('rte-template-close', '', cancel);
  closeButton.setAttribute('aria-label', 'Close');
  closeButton.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  header.append(title, closeButton);

  // ---- Picker
  const picker = el('div', 'rte-template-body');
  const search = el('input', 'rte-template-search');
  search.type = 'search';
  search.placeholder = 'Search templates';
  search.setAttribute('aria-label', 'Search templates');

  const categories = el('div', 'rte-template-categories');
  categories.setAttribute('role', 'group');
  categories.setAttribute('aria-label', 'Categories');
  const categoryButtons = [ALL, ...getTemplateCategories()].map((name) => {
    const item = button('rte-template-category', name || 'All', () => {
      category = name;
      update();
    });
    categories.append(item);
    return { name, item };
  });

  const columns = el('div', 'rte-template-columns');
  const list = el('div', 'rte-template-list');
  list.id = `rte-template-list-${++idCounter}`;
  list.tabIndex = 0;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Templates');
  const empty = el('p', 'rte-template-empty');
  empty.setAttribute('role', 'status');
  const preview = el('div', 'rte-template-preview');
  preview.tabIndex = 0;
  preview.setAttribute('role', 'region');
  preview.setAttribute('aria-label', 'Preview');
  // Its links are part of the picture, not places to go.
  preview.addEventListener('click', (event) => event.preventDefault());
  columns.append(list, preview);
  picker.append(search, categories, empty, columns);
  // The arrow keys move through the list while the focus stays in the search field.
  search.setAttribute('role', 'combobox');
  search.setAttribute('aria-autocomplete', 'list');
  search.setAttribute('aria-controls', list.id);
  search.setAttribute('aria-expanded', 'true');

  // ---- Footer
  const footer = el('div', 'rte-template-footer');
  const cancelButton = button('rte-template-button', 'Cancel', cancel);
  const replaceButton = button('rte-template-button', 'Replace document', () => {
    if (!selected) return;
    if (hasContent(content)) showConfirm();
    else apply('replace');
  });
  const insertButton = button('rte-template-button rte-template-primary', 'Insert', () => apply('insert'));
  footer.append(cancelButton, replaceButton, insertButton);

  // ---- Replacing asks first
  let confirming = false;
  const confirm = el('div', 'rte-template-body rte-template-confirm');
  const confirmFooter = el('div', 'rte-template-footer');
  const backButton = button('rte-template-button', 'Back', () => showPicker());
  confirmFooter.append(backButton, button('rte-template-button rte-template-danger', 'Replace document', () => apply('replace')));

  const showConfirm = () => {
    confirming = true;
    title.textContent = 'Replace the document?';
    confirm.textContent = `Everything in the document is replaced with “${selected!.name}”.`;
    dialog.replaceChildren(header, confirm, confirmFooter);
    backButton.focus();
  };
  const showPicker = () => {
    confirming = false;
    title.textContent = 'Insert template';
    dialog.replaceChildren(header, picker, footer);
    replaceButton.focus();
  };

  const apply = (mode: 'insert' | 'replace') => {
    if (!selected) return;
    const template = selected;
    close();
    if (!content.isConnected) return;
    if (mode === 'replace') replaceWithTemplate(content, template);
    else insertTemplateAt(content, savedRange, template);
  };

  const select = (template: Template | null) => {
    selected = template;
    Array.from(list.children).forEach((node, index) => {
      const active = shown[index] === template;
      node.setAttribute('aria-selected', String(active));
      if (!active) return;
      [list, search].forEach((element) => element.setAttribute('aria-activedescendant', node.id));
      node.scrollIntoView?.({ block: 'nearest' });
    });
    if (!template) [list, search].forEach((element) => element.removeAttribute('aria-activedescendant'));
    preview.innerHTML = template ? sanitizeTemplate(template.html) : '';
    preview.scrollTop = 0;
    insertButton.disabled = replaceButton.disabled = !template;
  };

  const update = () => {
    const query = term.trim();
    shown = (query ? searchTemplates(query) : getAllTemplates()).filter((template) => !category || template.category === category);
    categoryButtons.forEach(({ name, item }) => item.setAttribute('aria-pressed', String(name === category)));
    list.replaceChildren(
      ...shown.map((template) => {
        const option = el('div', 'rte-template-item');
        option.id = `rte-template-option-${++idCounter}`;
        option.setAttribute('role', 'option');
        option.append(el('div', 'rte-template-name', template.name));
        if (template.description) option.append(el('div', 'rte-template-description', template.description));
        option.addEventListener('click', () => select(template));
        option.addEventListener('dblclick', () => {
          select(template);
          apply('insert');
        });
        return option;
      }),
    );
    columns.hidden = shown.length === 0;
    search.setAttribute('aria-expanded', String(shown.length > 0));
    empty.textContent = shown.length ? '' : query ? `No templates match “${query}”.` : 'No templates yet.';
    select(selected && shown.includes(selected) ? selected : shown[0] ?? null);
  };

  const move = (event: KeyboardEvent): boolean => {
    const last = shown.length - 1;
    const index = selected ? shown.indexOf(selected) : -1;
    const next =
      event.key === 'ArrowDown' ? Math.min(last, index + 1)
      : event.key === 'ArrowUp' ? Math.max(0, index - 1)
      : event.key === 'Home' && event.currentTarget === list ? 0
      : event.key === 'End' && event.currentTarget === list ? last
      : null;
    if (next === null || last < 0) return false;
    event.preventDefault();
    select(shown[next]);
    return true;
  };
  const onListKeydown = (event: KeyboardEvent) => {
    if (event.isComposing || move(event)) return;
    if (event.key === 'Enter' && selected) {
      event.preventDefault();
      apply('insert');
    }
  };
  search.addEventListener('keydown', onListKeydown);
  list.addEventListener('keydown', onListKeydown);
  search.addEventListener('input', () => {
    term = search.value;
    update();
  });

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) cancel();
  });
  document.addEventListener('keydown', onKeydown, true);
  closeOpenDialog = close;

  update();
  dialog.append(header, picker, footer);
  mountOverlay(overlay, content);
  search.focus();
}

const STYLE_ID = 'rte-template-dialog-styles';

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = createStyleElement();
  style.id = STYLE_ID;
  style.textContent = `
    .rte-template-overlay {
      --rte-tmpl-bg: #ffffff; --rte-tmpl-text: #111827; --rte-tmpl-muted: #526071; --rte-tmpl-border: #d8dee7;
      --rte-tmpl-field: #8791a0; --rte-tmpl-subtle: #f5f7fa; --rte-tmpl-accent: #2563eb; --rte-tmpl-selected: #eaf1ff;
      --rte-tmpl-danger: #b42318;
      position: fixed; inset: 0; z-index: 10000; display: flex; align-items: center; justify-content: center; padding: 16px;
      box-sizing: border-box; background: rgba(15, 23, 42, 0.5); font-size: 14px; line-height: 1.45;
    }
    .rte-template-overlay.rte-ui-theme-dark {
      --rte-tmpl-bg: #1e2633; --rte-tmpl-text: #e8edf6; --rte-tmpl-muted: #aeb9ca; --rte-tmpl-border: #3a4659;
      --rte-tmpl-field: #7d8aa0; --rte-tmpl-subtle: #263041; --rte-tmpl-selected: #26406e;
      background: rgba(2, 8, 20, 0.7); color-scheme: dark;
    }
    .rte-template-overlay *, .rte-template-overlay { box-sizing: border-box; }
    .rte-template-overlay [hidden] { display: none; }
    .rte-template-dialog {
      display: flex; flex-direction: column; width: min(860px, 100%); max-height: min(640px, 100%); overflow: hidden;
      border: 1px solid var(--rte-tmpl-border); border-radius: 14px; background: var(--rte-tmpl-bg); color: var(--rte-tmpl-text);
      box-shadow: 0 24px 60px rgba(10, 15, 24, 0.3);
    }
    .rte-template-header { display: flex; align-items: center; justify-content: space-between; padding: 14px 14px 6px 20px; }
    .rte-template-header h2 { margin: 0; font-size: 17px; font-weight: 600; line-height: 1.3; color: inherit; }
    .rte-template-close {
      display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; border: 0;
      border-radius: 8px; background: transparent; color: var(--rte-tmpl-muted); cursor: pointer;
    }
    .rte-template-close:hover { background: var(--rte-tmpl-subtle); color: var(--rte-tmpl-text); }
    .rte-template-body { display: flex; flex-direction: column; gap: 12px; min-height: 0; padding: 8px 20px 16px; }
    .rte-template-search {
      width: 100%; height: 38px; flex: none; padding: 0 12px; border: 1px solid var(--rte-tmpl-field); border-radius: 8px;
      background: var(--rte-tmpl-bg); color: inherit; font-size: 14px;
    }
    .rte-template-search::placeholder { color: var(--rte-tmpl-muted); opacity: 1; }
    .rte-template-categories { display: flex; flex-wrap: wrap; flex: none; gap: 6px; }
    .rte-template-category {
      min-height: 30px; padding: 3px 12px; border: 1px solid var(--rte-tmpl-border); border-radius: 999px; background: transparent;
      color: var(--rte-tmpl-muted); font-size: 13px; cursor: pointer;
    }
    .rte-template-category:hover { background: var(--rte-tmpl-subtle); color: var(--rte-tmpl-text); }
    .rte-template-category[aria-pressed="true"] { border-color: var(--rte-tmpl-accent); background: var(--rte-tmpl-selected); color: var(--rte-tmpl-text); }
    .rte-template-columns { display: grid; grid-template-columns: minmax(220px, 2fr) 3fr; gap: 12px; height: 340px; min-height: 0; }
    .rte-template-list, .rte-template-preview { min-height: 0; overflow: auto; border: 1px solid var(--rte-tmpl-border); border-radius: 10px; }
    .rte-template-list { padding: 4px; }
    .rte-template-item { padding: 10px 12px; border-radius: 7px; cursor: pointer; overflow-wrap: anywhere; }
    .rte-template-item:hover { background: var(--rte-tmpl-subtle); }
    .rte-template-item[aria-selected="true"] { background: var(--rte-tmpl-selected); box-shadow: inset 3px 0 0 var(--rte-tmpl-accent); }
    .rte-template-name { font-weight: 600; }
    .rte-template-description { margin-top: 2px; color: var(--rte-tmpl-muted); font-size: 13px; }
    /* contain: a template's own styles cannot place anything outside the preview. */
    .rte-template-preview { contain: content; padding: 14px 18px; background: var(--rte-tmpl-subtle); font-size: 13px; overflow-wrap: anywhere; }
    .rte-template-preview > :first-child { margin-top: 0; }
    .rte-template-preview h1 { font-size: 1.6em; } .rte-template-preview h2 { font-size: 1.35em; } .rte-template-preview h3 { font-size: 1.15em; }
    .rte-template-preview img, .rte-template-preview table { max-width: 100%; }
    .rte-template-preview img { height: auto; }
    .rte-template-preview table { border-collapse: collapse; }
    .rte-template-preview :is(td, th) { padding: 4px 8px; border: 1px solid var(--rte-tmpl-border); }
    .rte-template-empty { margin: 0; padding: 48px 16px; text-align: center; color: var(--rte-tmpl-muted); }
    .rte-template-empty:empty { padding: 0; margin-top: -12px; }
    .rte-template-confirm { display: block; padding: 8px 20px 20px; overflow-wrap: anywhere; }
    .rte-template-footer { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding: 12px 20px; border-top: 1px solid var(--rte-tmpl-border); }
    .rte-template-button {
      min-height: 36px; padding: 6px 16px; border: 1px solid var(--rte-tmpl-border); border-radius: 8px; background: var(--rte-tmpl-bg);
      color: var(--rte-tmpl-text); font-size: 14px; font-weight: 500; cursor: pointer;
    }
    .rte-template-button:hover:not(:disabled) { background: var(--rte-tmpl-subtle); }
    .rte-template-button:disabled { opacity: 0.5; cursor: not-allowed; }
    .rte-template-button.rte-template-primary { border-color: transparent; background: #2563eb; color: #ffffff; }
    .rte-template-button.rte-template-primary:hover:not(:disabled) { background: #1d4ed8; }
    .rte-template-button.rte-template-danger { border-color: transparent; background: #b42318; color: #ffffff; }
    .rte-template-button.rte-template-danger:hover { background: #912018; }
    .rte-template-overlay :is(button, input, [tabindex]):focus-visible { outline: 2px solid var(--rte-tmpl-accent); outline-offset: 2px; }
    .rte-template-overlay.rte-ui-theme-dark :is(button, input, [tabindex]):focus-visible { outline-color: #8ab4ff; }
    @media (max-width: 640px) {
      .rte-template-overlay { align-items: flex-end; padding: 0; }
      .rte-template-dialog { max-height: 92vh; border-radius: 16px 16px 0 0; }
      .rte-template-columns { grid-template-columns: 1fr; grid-template-rows: 1fr 1fr; height: 44vh; }
      .rte-template-search { height: 42px; font-size: 16px; } /* below 16px iOS zooms the page when a field is focused */
      .rte-template-category { min-height: 36px; }
      .rte-template-button { min-height: 42px; }
    }
  `;
  document.head.appendChild(style);
}

// ============================================================================
// Plugin Definition
// ============================================================================

export const TemplatePlugin = (): Plugin => ({
  name: 'template',
  toolbar: [
    {
      label: 'Template',
      command: 'insertTemplate',
      icon: '<svg width="24px" height="24px" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><g stroke-width="0"></g><g stroke-linecap="round" stroke-linejoin="round"></g><g> <path fill-rule="evenodd" clip-rule="evenodd" d="M3 3V9H21V3H3ZM19 5H5V7H19V5Z" fill="#000000"></path> <path fill-rule="evenodd" clip-rule="evenodd" d="M3 11V21H11V11H3ZM9 13H5V19H9V13Z" fill="#000000"></path> <path d="M21 11H13V13H21V11Z" fill="#000000"></path> <path d="M13 15H21V17H13V15Z" fill="#000000"></path> <path d="M21 19H13V21H21V19Z" fill="#000000"></path> </g></svg>'
    }
  ],
  commands: {
    insertTemplate: (...args: unknown[]) => {
      const content = resolveContent(args.find((arg: any) => arg?.contentElement instanceof HTMLElement));
      if (!content) return false;
      openTemplateDialog(content);
      return true;
    }
  },
  keymap: {}
});
