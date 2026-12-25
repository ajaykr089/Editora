import type { Plugin } from '@editora/core';
import { getInsertionBlock, isEmptyParagraph } from '../../shared/blockPlacement';
import { commandContent, EDITOR_CONTENT, EditorOptions } from '../../shared/editorPlugins';
import { recordDomHistory } from '../../shared/historyHelpers';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection, eventOrigin, selectionFor, selectionRangeIn } from '../../shared/shadowSelection';
import { createUiDialog } from '../../shared/uiDialog';
import { buildToc, TOC_SELECTOR, tableOfContents, type TocLook } from './headings';

/**
 * Table of contents: a list of links to the headings, which keeps up with them as they are edited.
 *
 * It is brought up to date while an edit is being reported, before the history and the host read the document, so a
 * changed heading and its new entry are one undo step and are saved together.
 */

export interface TocLabels {
  /** The toolbar button, and the name of a list without a title for screen readers. */
  name: string;
  /** The title a new list starts with. */
  title: string;
  empty: string;
  titleField: string;
  levelsField: string;
  /** "Heading 1 to 3". */
  levels: (depth: number) => string;
  numbered: string;
  remove: string;
  cancel: string;
  save: string;
}

export interface TocOptions {
  /** The line above the list; '' for none. */
  title?: string;
  /** The deepest heading level to list, 1 to 6. Default 3. */
  depth?: number;
  /** Number the entries. Default false. */
  numbered?: boolean;
}

export interface TocPluginOptions extends TocOptions {
  /** Put before the ids given to headings, for a page where "features" may already be the id of something else. */
  idPrefix?: string;
  /** Text for other languages. */
  labels?: Partial<TocLabels>;
}

type Settings = Required<TocOptions> & { idPrefix: string; labels: TocLabels };

const LABELS: TocLabels = {
  name: 'Table of contents',
  title: 'Contents',
  empty: 'The headings of this document will be listed here.',
  titleField: 'Title',
  levelsField: 'Headings to list',
  levels: (depth) => (depth === 1 ? 'Heading 1' : `Heading 1 to ${depth}`),
  numbered: 'Number the entries',
  remove: 'Remove',
  cancel: 'Cancel',
  save: 'Save',
};

const STYLE_ID = 'rte-toc-styles';
const SELECTED = 'editora-toc-selected';
const CSS = `
  .rte-toc {
    margin: 12px 0; padding: 12px 16px; border: 1px solid var(--rte-color-border-light, #d8dee6); border-radius: 8px; cursor: default;
    /* With text in it that can be selected, Chrome and Safari select nothing on Select all when it opens the document. */
    -webkit-user-select: none; user-select: none;
  }
  .rte-toc .rte-toc-title { margin: 0 0 6px; }
  .rte-toc :is(ul, ol) { margin: 0; padding-inline-start: 1.5em; }
  .rte-toc li { margin: 2px 0; }
  .rte-toc a { cursor: pointer; }
  ::highlight(${SELECTED}) { background-color: Highlight; color: HighlightText; }
  .rte-toc[data-toc-empty]::after { content: attr(data-toc-empty); color: var(--rte-color-text-secondary, #5b6675); }
`;

const editors = new EditorOptions<Settings>();
let listening = false;

const depthOf = (value: unknown, fallback: number) => (Number(value) >= 1 && Number(value) <= 6 ? Math.floor(Number(value)) : fallback);
const isEditable = (content: HTMLElement) => content.getAttribute('contenteditable') !== 'false';
const tocOf = (content: HTMLElement) => content.querySelector<HTMLElement>(TOC_SELECTOR);

/** How a list on the page was set up. It is kept in the list, so a saved document opens with the same choices. */
function lookOf(toc: HTMLElement, settings: Settings): TocLook {
  return {
    title: toc.querySelector('.rte-toc-title')?.textContent ?? '',
    depth: depthOf(toc.getAttribute('data-toc-depth'), settings.depth),
    numbered: toc.getAttribute('data-toc-numbered') === 'true',
    emptyText: settings.labels.empty,
  };
}

/** Rewrites the lists of `content` that no longer match its headings. */
function update(content: HTMLElement, settings: Settings, change: Partial<TocLook> = {}): boolean {
  let changed = false;
  content.querySelectorAll<HTMLElement>(TOC_SELECTOR).forEach((toc) => {
    const look = { ...lookOf(toc, settings), ...change };
    const fresh = buildToc(tableOfContents(content, { depth: look.depth, idPrefix: settings.idPrefix }), look, settings.labels.name);
    // Compared with nothing but its own parts: a suggestion to add or remove the list marks the list itself.
    const same = toc.childNodes.length === fresh.childNodes.length && Array.from(toc.childNodes).every((node, at) => node.isEqualNode(fresh.childNodes[at]));
    const names = ['data-toc-depth', 'data-toc-numbered', 'data-toc-empty', 'aria-label'].filter((name) => toc.getAttribute(name) !== fresh.getAttribute(name));
    if (same && !names.length) return;
    if (!same) toc.replaceChildren(...Array.from(fresh.childNodes));
    names.forEach((name) => (fresh.hasAttribute(name) ? toc.setAttribute(name, fresh.getAttribute(name)!) : toc.removeAttribute(name)));
    changed = true;
  });
  return changed;
}

/** Runs a change as one undo step the host hears about. */
function edit(content: HTMLElement, change: () => void): void {
  const before = content.innerHTML;
  change();
  if (content.innerHTML === before) return;
  recordDomHistory(content, before);
  content.dispatchEvent(new Event('input', { bubbles: true }));
}

function placeCaret(content: HTMLElement, target: Node, atEnd = false): void {
  const range = document.createRange();
  range.selectNodeContents(target);
  range.collapse(!atEnd);
  const selection = selectionFor(content);
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function select(content: HTMLElement, toc: HTMLElement): void {
  content.focus({ preventScroll: true });
  const range = document.createRange();
  range.selectNode(toc);
  const selection = selectionFor(content);
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function emptyLine(): HTMLElement {
  const line = document.createElement('p');
  line.append(document.createElement('br'));
  return line;
}

function insert(content: HTMLElement, settings: Settings, options: TocOptions): void {
  const look: TocLook = {
    title: options.title ?? settings.title,
    depth: depthOf(options.depth, settings.depth),
    numbered: options.numbered ?? settings.numbered,
    emptyText: settings.labels.empty,
  };
  const range = selectionRangeIn(content);
  edit(content, () => {
    const toc = buildToc(tableOfContents(content, { depth: look.depth, idPrefix: settings.idPrefix }), look, settings.labels.name);
    const block = range && getInsertionBlock(range.startContainer, content);
    if (!block) {
      content.prepend(toc);
    } else if (isEmptyParagraph(block)) {
      block.replaceWith(toc);
    } else {
      const before = document.createRange();
      before.setStart(block, 0);
      before.setEnd(range!.startContainer, range!.startOffset);
      if (before.toString().trim()) block.after(toc);
      else block.before(toc);
    }
    if (!toc.nextElementSibling) toc.after(emptyLine());
    content.focus({ preventScroll: true });
    placeCaret(content, toc.nextElementSibling!);
  });
}

function remove(content: HTMLElement, toc: HTMLElement): void {
  edit(content, () => {
    const next = toc.nextElementSibling;
    const line = next ?? toc.previousElementSibling ?? emptyLine();
    toc.replaceWith(...(line.isConnected ? [] : [line]));
    content.focus({ preventScroll: true });
    placeCaret(content, line, !next);
  });
}

function openDialog(content: HTMLElement, toc: HTMLElement, settings: Settings): void {
  const { labels } = settings;
  const look = lookOf(toc, settings);
  const ui = createUiDialog({ source: content, title: labels.name, name: 'rte-toc', width: 400, onClosed: () => content.focus({ preventScroll: true }) });

  const titleField = document.createElement('label');
  titleField.className = 'rte-ui-field';
  const title = document.createElement('input');
  title.className = 'rte-ui-input';
  title.type = 'text';
  title.value = look.title;
  titleField.append(labels.titleField, title);

  const depthField = document.createElement('label');
  depthField.className = 'rte-ui-field';
  const depth = document.createElement('select');
  depth.className = 'rte-ui-input';
  for (let level = 1; level <= 6; level += 1) depth.append(new Option(labels.levels(level), String(level), false, level === look.depth));
  depthField.append(labels.levelsField, depth);

  const numberedField = document.createElement('label');
  numberedField.className = 'rte-ui-check';
  const numbered = document.createElement('input');
  numbered.type = 'checkbox';
  numbered.checked = look.numbered;
  numberedField.append(numbered, labels.numbered);
  ui.body.append(titleField, depthField, numberedField);

  const button = (text: string, run: () => void, className = '') => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = `rte-ui-button ${className}`.trim();
    element.textContent = text;
    element.addEventListener('click', run);
    return element;
  };
  const current = () => (toc.isConnected ? toc : tocOf(content));
  const save = () => {
    ui.close();
    const target = current();
    if (!target) return;
    edit(content, () => update(content, settings, { title: title.value.trim(), depth: Number(depth.value), numbered: numbered.checked }));
  };
  title.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    save();
  });
  const removeButton = button(labels.remove, () => {
    ui.close();
    const target = current();
    if (target) remove(content, target);
  });
  removeButton.style.marginInlineEnd = 'auto';
  ui.footer.append(removeButton, button(labels.cancel, ui.close), button(labels.save, save, 'primary'));
  ui.open();
  title.focus();
}

function goTo(content: HTMLElement, link: Element): void {
  const href = link.getAttribute('href') ?? '';
  let id = href.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    // Not percent-encoded.
  }
  const heading = Array.from(content.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')).find((element) => element.id === id);
  if (!heading) return;
  if (isEditable(content)) {
    content.focus({ preventScroll: true });
    placeCaret(content, heading);
  }
  heading.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
}

/** The list the selection holds and nothing else. */
function selectedToc(range: Range): HTMLElement | null {
  if (range.collapsed || range.startContainer !== range.endContainer || range.endOffset !== range.startOffset + 1) return null;
  const node = range.startContainer.childNodes[range.startOffset];
  return node instanceof HTMLElement && node.matches(TOC_SELECTOR) ? node : null;
}

/** The list right before (or after) a caret at the very start (or end) of its line. */
function tocBeside(content: HTMLElement, range: Range, side: 'before' | 'after'): HTMLElement | null {
  if (!range.collapsed) return null;
  let node: Node = range.startContainer;
  const at = range.startOffset;
  const between = node.childNodes[side === 'before' ? at - 1 : at];
  if (node.nodeType === Node.ELEMENT_NODE && between instanceof HTMLElement && between.matches(TOC_SELECTOR)) return between;
  while (node !== content && node.parentNode !== content) {
    if (!node.parentNode) return null;
    node = node.parentNode;
  }
  if (node === content) return null;
  const beside = side === 'before' ? (node as Element).previousElementSibling : (node as Element).nextElementSibling;
  if (!(beside instanceof HTMLElement) || !beside.matches(TOC_SELECTOR)) return null;
  const rest = document.createRange();
  rest.selectNodeContents(node);
  if (side === 'before') rest.setEnd(range.startContainer, at);
  else rest.setStart(range.startContainer, at);
  return rest.toString() || rest.cloneContents().querySelector('img, video, audio, iframe, [contenteditable="false"]') ? null : beside;
}

/** The editor an event happened in, when it uses this plugin and, unless `any`, has a list. */
function editorOf(event: Event, any = false): { content: HTMLElement; settings: Settings } | null {
  const origin = eventOrigin(event);
  const content = (origin instanceof Element ? origin : origin?.parentElement)?.closest<HTMLElement>(EDITOR_CONTENT);
  if (!content || (!any && !tocOf(content)) || !editors.owns(content)) return null;
  const settings = editors.get(content) ?? resolve({});
  return { content, settings };
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.ctrlKey || event.metaKey) return;
  const types = event.key.length === 1;
  if (!types && (event.altKey || !['Backspace', 'Delete', 'Enter', 'ArrowUp', 'ArrowDown'].includes(event.key))) return;
  const place = editorOf(event);
  if (!place || !isEditable(place.content)) return;
  const { content, settings } = place;
  const range = selectionRangeIn(content);
  if (!range) return;
  const handled = () => {
    event.preventDefault();
    event.stopPropagation();
  };

  const selected = selectedToc(range);
  if (!selected) {
    if (event.key !== 'Backspace' && event.key !== 'Delete') return;
    // The first press selects the list, so that it does not go by accident.
    const beside = tocBeside(content, range, event.key === 'Backspace' ? 'before' : 'after');
    if (!beside) return;
    handled();
    select(content, beside);
    return;
  }
  if (types) {
    // Typing goes on below the list. The key itself is left to the browser.
    if (selected.nextElementSibling) placeCaret(content, selected.nextElementSibling);
  } else if (event.key === 'Backspace' || event.key === 'Delete') {
    handled();
    remove(content, selected);
  } else if (event.key === 'Enter') {
    handled();
    openDialog(content, selected, settings);
  } else if (!event.shiftKey) {
    // A line to write on, above a list that opens the document and below one that ends it.
    const up = event.key === 'ArrowUp';
    handled();
    const beside = up ? selected.previousElementSibling : selected.nextElementSibling;
    if (beside) placeCaret(content, beside, up);
    else {
      edit(content, () => {
        const line = emptyLine();
        if (up) selected.before(line);
        else selected.after(line);
        placeCaret(content, line);
      });
    }
  }
}

/** Copy and Cut of a selected list, which has no text the browser would take. */
function onCopy(event: ClipboardEvent): void {
  const place = editorOf(event);
  const range = place && selectionRangeIn(place.content);
  const toc = range && selectedToc(range);
  if (!place || !toc || !event.clipboardData) return;
  event.preventDefault();
  event.stopPropagation();
  event.clipboardData.setData('text/html', toc.outerHTML);
  event.clipboardData.setData('text/plain', Array.from(toc.querySelectorAll('.rte-toc-title, a'), (part) => part.textContent).join('\n'));
  if (event.type === 'cut' && isEditable(place.content)) remove(place.content, toc);
}

/** A list that was cut or copied comes back as a list, also where pasted text loses its formatting. */
function onPaste(event: ClipboardEvent): void {
  const html = event.clipboardData?.getData('text/html') ?? '';
  if (!html.includes('data-type="toc"')) return;
  const place = editorOf(event, true);
  if (!place || !isEditable(place.content) || tocOf(place.content)) return;
  const pasted = Array.from(new DOMParser().parseFromString(html, 'text/html').body.children).filter((element) => element.localName !== 'meta');
  if (pasted.length !== 1 || !pasted[0].matches(TOC_SELECTOR)) return;
  event.preventDefault();
  event.stopPropagation();
  insert(place.content, place.settings, lookOf(pasted[0] as HTMLElement, place.settings));
}

/** Editors whose whole text is about to be replaced or deleted. */
const cleared = new WeakSet<HTMLElement>();

function onBeforeInput(event: Event): void {
  const place = editorOf(event);
  if (!place) return;
  const { content } = place;
  cleared.delete(content);
  const range = selectionRangeIn(content);
  const toc = content.firstElementChild;
  if (!range || range.collapsed || !toc?.matches(TOC_SELECTOR) || content.getAttribute('data-track-changes') === 'true') return;
  const outside = document.createRange();
  outside.setStartAfter(toc);
  if (outside.comparePoint(range.startContainer, range.startOffset) >= 0) {
    outside.setEnd(range.startContainer, range.startOffset);
    if (outside.toString().trim()) return;
  }
  outside.selectNodeContents(content);
  outside.setStart(range.endContainer, range.endOffset);
  if (!outside.toString().trim()) cleared.add(content);
}

function onInput(event: Event): void {
  const place = editorOf(event);
  if (!place || !isEditable(place.content)) return;
  // Chrome and Safari keep a list that opens the document when everything is selected and deleted.
  const first = place.content.firstElementChild;
  if (cleared.delete(place.content) && first?.matches(TOC_SELECTOR)) first.remove();
  update(place.content, place.settings);
}

/** Shows that a list is selected, without a mark in the document. */
function onSelectionChange(): void {
  const registry = (window as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
  const Highlight = (window as unknown as { Highlight?: new (range: Range) => unknown }).Highlight;
  if (!registry || !Highlight) return;
  const selection = activeSelection();
  const toc = selection?.rangeCount ? selectedToc(selection.getRangeAt(0)) : null;
  if (!toc) {
    registry.delete(SELECTED);
    return;
  }
  const range = document.createRange();
  range.selectNodeContents(toc);
  registry.set(SELECTED, new Highlight(range));
}

function onClick(event: MouseEvent): void {
  const origin = eventOrigin(event);
  const toc = (origin instanceof Element ? origin : origin?.parentElement)?.closest<HTMLElement>(TOC_SELECTOR);
  const place = toc && event.button === 0 ? editorOf(event) : null;
  if (!toc || !place) return;
  const link = (origin instanceof Element ? origin : origin!.parentElement!).closest('a');
  // Never to the address itself: "#heading" would change the page's address, or an app's route.
  event.preventDefault();
  event.stopPropagation();
  if (link) goTo(place.content, link);
  else if (isEditable(place.content)) {
    if (event.detail === 2) openDialog(place.content, toc, place.settings);
    else select(place.content, toc);
  }
}

function listen(): void {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  // In the capture phase: the history and the host's own listeners then read the heading and its entry together.
  document.addEventListener('input', onInput, true);
  document.addEventListener('beforeinput', onBeforeInput, true);
  document.addEventListener('copy', onCopy, true);
  document.addEventListener('cut', onCopy, true);
  document.addEventListener('paste', onPaste, true);
  document.addEventListener('selectionchange', onSelectionChange);
  document.addEventListener('keydown', onKeydown, true);
  document.addEventListener('click', onClick, true);
}

function injectStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = createStyleElement();
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

function resolve(options: TocPluginOptions): Settings {
  const labels = { ...LABELS, ...options.labels };
  return {
    title: options.title ?? labels.title,
    depth: depthOf(options.depth, 3),
    numbered: options.numbered ?? false,
    idPrefix: options.idPrefix ?? '',
    labels,
  };
}

/** What a command was given: its options, and which editor it is for. */
function readArguments(args: unknown[]): { content: HTMLElement | null; options?: TocOptions } {
  const objects = args.filter((arg): arg is Record<string, unknown> => typeof arg === 'object' && arg !== null);
  const context = objects.find((arg) => 'contentElement' in arg || 'editorElement' in arg);
  const options = objects.find((arg) => arg !== context && ['title', 'depth', 'numbered'].some((name) => name in arg));
  return { content: commandContent(context), options: options as TocOptions | undefined };
}

export const TocPlugin = (options: TocPluginOptions = {}): Plugin => {
  const settings = resolve(options);
  injectStyles();
  listen();

  return editors.register<Plugin>({
    name: 'toc',

    toolbar: [
      {
        label: settings.labels.name,
        command: 'insertToc',
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" focusable="false" aria-hidden="true"><path d="M4 5h12M8 10h8M8 14h8M4 19h12M20 5h.01M20 10h.01M20 14h.01M20 19h.01"/></svg>',
      },
    ],

    commands: {
      /** Adds the list at the cursor. In a document that has one: applies the given options to it, or opens its settings. */
      insertToc: (...args: unknown[]) => {
        const { content, options: given } = readArguments(args);
        if (!content || !isEditable(content)) return false;
        const existing = tocOf(content);
        if (!existing) {
          insert(content, settings, given ?? {});
        } else if (given) {
          const { title, depth, numbered } = given;
          edit(content, () =>
            update(content, settings, {
              ...(title !== undefined && { title }),
              ...(depth !== undefined && { depth: depthOf(depth, settings.depth) }),
              ...(numbered !== undefined && { numbered }),
            }),
          );
        } else {
          openDialog(content, existing, settings);
        }
        return true;
      },
      /** For content changed by code: edits by hand keep the list up to date. */
      updateToc: (...args: unknown[]) => {
        const { content } = readArguments(args);
        if (!content || !isEditable(content) || !tocOf(content)) return false;
        edit(content, () => update(content, settings));
        return true;
      },
      removeToc: (...args: unknown[]) => {
        const { content } = readArguments(args);
        const toc = content && isEditable(content) ? tocOf(content) : null;
        if (!content || !toc) return false;
        remove(content, toc);
        return true;
      },
    },
  }, settings);
};
