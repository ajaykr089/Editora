import {
  TRACK_DELETE_SELECTOR,
  TRACK_INSERT_SELECTOR,
  createTrackDeleteMarker,
  createTrackInsertMarker,
} from '../../shared/trackChangesMarkup';
import type { Plugin } from '@editora/core';
import { findEditorPlugins, leavingEditors, PluginUses, soleEditor } from '../../shared/editorPlugins';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';
import { shiftHeld } from '../../shared/shiftHeld';
import { UNKNOWN_AUTHOR } from './structure';
import {
  type FlatContent,
  type ReplacedSpan,
  isAtomic,
  isBlockElement,
  isPlaceholderBreak,
  flatIndexOf,
  flatRange,
  flattenContent,
  insertedSpan,
  joinBlocks,
  nextTextBlock,
  previousTextBlock,
  replacedSpan,
  textBlockOf,
  textBlocks,
} from './structure';
import {
  BLOCK_CHANGE_SELECTOR,
  FORMAT_SELECTOR,
  type CommandChangeKind,
  commandChangeKind,
  describeCommandChange,
  earlierText,
  isGroupLead,
  resolveCommandChange,
  trackContentChanges,
} from './commandChanges';

const EDITOR_CONTENT_SELECTOR = '.rte-content, .editora-content';
// An added (split) or removed (join) paragraph break: an empty marker at the start of the second paragraph.
const TRACK_PARA_SELECTOR = '.rte-track-para[data-track-change="split"], .rte-track-para[data-track-change="join"]';
// Changes inside the text: what typing makes.
const INLINE_CHANGE_SELECTOR = `${TRACK_INSERT_SELECTOR}, ${TRACK_DELETE_SELECTOR}, ${TRACK_PARA_SELECTOR}`;
// Every change, including those commands make (formatting, blocks).
const TRACK_CHANGE_SELECTOR = `${INLINE_CHANGE_SELECTOR}, ${FORMAT_SELECTOR}, ${BLOCK_CHANGE_SELECTOR}`;
const COMMAND_EDITOR_CONTEXT_KEY = '__editoraCommandEditorRoot';

/**
 * What this user may do with suggestions.
 * - `editor` (default): turn tracking on and off, accept and reject any suggestion.
 * - `reviewer`: every edit is tracked (tracking cannot be turned off) and only their own suggestions can be
 *   withdrawn; accepting, and rejecting other people's suggestions, is left to an editor.
 *
 * This shapes the editor's UI and commands. It is not a security boundary: a client can be modified, so a server
 * that stores the document must check who may change what.
 */
export type TrackChangesRole = 'editor' | 'reviewer';

export interface TrackChangesPluginOptions {
  author?: string;
  enabledByDefault?: boolean;
  includeTimestamp?: boolean;
  role?: TrackChangesRole;
  /**
   * Leave inserted and deleted text editable in the document (default false: each is a `contenteditable="false"` span).
   * For touch keyboards: they rewrite the word before the caret, and where they cannot, they add a copy of it instead.
   */
  editableSuggestions?: boolean;
}

/** `detail` of the `editora:track-change-resolved` event, fired on the content element for each decided change. */
export interface TrackChangeResolvedDetail {
  action: 'accept' | 'reject';
  /**
   * `split`: an added paragraph break; `join`: a removed one. `format`: formatting of text; `block`: blocks added or
   * changed (a heading, a list, a table row); `block-delete`: blocks removed.
   */
  kind: 'insert' | 'delete' | 'split' | 'join' | CommandChangeKind;
  author: string;
  time: string | null;
  text: string;
  resolvedBy: string;
}

interface EditorTrackState {
  enabled: boolean;
  author: string;
  includeTimestamp: boolean;
  role: TrackChangesRole;
  editableSuggestions: boolean;
}

interface EditorTrackHandlers {
  beforeInput: (event: InputEvent) => void;
  keydown: (event: KeyboardEvent) => void;
  compositionStart: () => void;
  compositionEnd: () => void;
  others: (event: Event) => void;
  cut: (event: ClipboardEvent) => void;
}

const editorStates = new WeakMap<HTMLElement, EditorTrackState>();
const editorHandlers = new WeakMap<HTMLElement, EditorTrackHandlers>();
const lastSelectionRanges = new WeakMap<HTMLElement, Range>();
const trackedEditors = new Set<HTMLElement>();
let stylesInjected = false;
let lastActiveEditor: HTMLElement | null = null;
let autoEnableHandlersBound = false;
let defaultPluginOptions: TrackChangesPluginOptions = {};
// Each TrackChangesPlugin instance's own options. An editor that lists its plugins (React, <editora-editor>) is
// served by its own instance, so two editors on a page keep their own author; defaultPluginOptions, every
// instance's options merged, is only for editors that do not list them.
const instanceOptions = new WeakMap<Plugin, TrackChangesPluginOptions>();
const liveInstances = new PluginUses();

/** The options that apply to `editor`, or null when its editor does not use track changes. */
function optionsFor(editor: HTMLElement): TrackChangesPluginOptions | null {
  const plugins = findEditorPlugins(editor);
  if (!plugins) return defaultPluginOptions;
  const own = plugins.find((plugin) => instanceOptions.has(plugin as Plugin)) as Plugin | undefined;
  return own ? instanceOptions.get(own)! : null;
}
let selectionTrackingBound = false;
const supportsBeforeInputEvent =
  typeof InputEvent !== 'undefined' &&
  typeof InputEvent.prototype === 'object' &&
  'inputType' in InputEvent.prototype;
const meaningfulListExitTags = new Set([
  'IMG',
  'TABLE',
  'VIDEO',
  'AUDIO',
  'SVG',
  'MATH',
  'HR',
  'IFRAME',
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'BUTTON',
  'CANVAS',
]);

function getEditorContentFromHost(host: Element | null): HTMLElement | null {
  if (!host) return null;
  const content = host.querySelector('[contenteditable="true"]');
  return content instanceof HTMLElement ? content : null;
}

function consumeCommandEditorContextEditor(): HTMLElement | null {
  if (typeof window === 'undefined') return null;

  const explicitContext = (window as any)[COMMAND_EDITOR_CONTEXT_KEY] as HTMLElement | null | undefined;
  if (!(explicitContext instanceof HTMLElement)) return null;

  (window as any)[COMMAND_EDITOR_CONTEXT_KEY] = null;

  const root =
    (explicitContext.closest('[data-editora-editor], .rte-editor, .editora-editor, editora-editor') as HTMLElement | null) ||
    (explicitContext.matches('[data-editora-editor], .rte-editor, .editora-editor, editora-editor')
      ? explicitContext
      : null);

  if (root) {
    const content = getEditorContentFromHost(root);
    if (content) return content;
    if (root.getAttribute('contenteditable') === 'true') return root;
  }

  if (explicitContext.getAttribute('contenteditable') === 'true') {
    return explicitContext;
  }

  const nearestEditable = explicitContext.closest('[contenteditable="true"]');
  return nearestEditable instanceof HTMLElement ? nearestEditable : null;
}

function resolveEditorFromContext(context?: { editorElement?: unknown; contentElement?: unknown }): HTMLElement | null {
  if (context?.contentElement instanceof HTMLElement) return context.contentElement;

  if (context?.editorElement instanceof HTMLElement) {
    const host = context.editorElement;
    if (host.getAttribute('contenteditable') === 'true') return host;
    const content = host.querySelector('[contenteditable="true"]');
    if (content instanceof HTMLElement) return content;
  }

  const explicit = consumeCommandEditorContextEditor();
  if (explicit && document.contains(explicit)) return explicit;

  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    const node = selection.getRangeAt(0).startContainer;
    const element = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
    const content = element?.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
    if (content) return content;
  }

  const active = document.activeElement as HTMLElement | null;
  if (active) {
    if (active.matches(EDITOR_CONTENT_SELECTOR)) return active;
    const content = active.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
    if (content) return content;
  }

  if (lastActiveEditor?.isConnected) return lastActiveEditor;

  return soleEditor(EDITOR_CONTENT_SELECTOR);
}

function ensureState(editor: HTMLElement, options: TrackChangesPluginOptions): EditorTrackState {
  normalizeInsertMarkers(editor, options.editableSuggestions === true);
  normalizeDeleteMarkers(editor, options.editableSuggestions === true);
  let state = editorStates.get(editor);
  if (!state) {
    const role: TrackChangesRole = options.role === 'reviewer' ? 'reviewer' : 'editor';
    state = {
      // A reviewer's edits are always tracked.
      enabled: Boolean(options.enabledByDefault) || role === 'reviewer',
      author: options.author?.trim() || UNKNOWN_AUTHOR,
      includeTimestamp: options.includeTimestamp !== false,
      role,
      editableSuggestions: options.editableSuggestions === true,
    };
    editorStates.set(editor, state);

    if (state.enabled) {
      attachEditorTracking(editor, state);
      updateEditorTrackingClass(editor, state.enabled);
    }
  }

  setCommandButtonActiveState(editor, 'toggleTrackChanges', state.enabled);

  return state;
}

function updateEditorTrackingClass(editor: HTMLElement, enabled: boolean): void {
  editor.classList.toggle('rte-track-changes-enabled', enabled);
  // Other plugins that change text in code (find and replace) read these to record their changes the same way.
  const state = editorStates.get(editor);
  if (enabled) {
    editor.setAttribute('data-track-changes', 'true');
    if (state) {
      editor.setAttribute('data-track-author', state.author);
      if (state.includeTimestamp) editor.removeAttribute('data-track-timestamps');
      else editor.setAttribute('data-track-timestamps', 'false');
    }
  } else {
    editor.removeAttribute('data-track-changes');
    editor.removeAttribute('data-track-author');
    editor.removeAttribute('data-track-timestamps');
  }
}

function resolveEditorRoot(editor: HTMLElement): HTMLElement {
  const root = editor.closest('[data-editora-editor], .rte-editor, .editora-editor, editora-editor');
  return (root as HTMLElement) || editor;
}

function setCommandButtonActiveState(editor: HTMLElement, command: string, active: boolean): void {
  const root = resolveEditorRoot(editor);
  const buttons = Array.from(
    root.querySelectorAll(
      `.rte-toolbar-button[data-command="${command}"], .editora-toolbar-button[data-command="${command}"]`,
    ),
  ) as HTMLElement[];

  buttons.forEach((button) => {
    button.classList.toggle('active', active);
    button.setAttribute('data-active', active ? 'true' : 'false');
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
    button.setAttribute('title', active ? 'Track Changes (On)' : 'Track Changes (Off)');
  });
}

/**
 * Tells the editor the content changed. `editoraRecorded` tells the host the plugin made and recorded the edit, so
 * the host neither records it again nor rewrites the content to sanitize it (which moved the caret).
 */
function dispatchEditorInput(editor: HTMLElement, inputType = 'insertText'): void {
  let event: Event;
  try {
    event = new InputEvent('input', { bubbles: true, inputType });
  } catch {
    event = new Event('input', { bubbles: true });
  }
  (event as Event & { editoraRecorded?: boolean }).editoraRecorded = true;
  editor.dispatchEvent(event);
}

/** What a keystroke was, so the history plugin can make a run of typing one Undo step, as it does untracked. */
interface KeystrokeInfo {
  inputType?: string;
  data?: string | null;
  selectionCollapsed?: boolean;
  /** A word an input method composed, now that it is finished: Undo takes it as one step. */
  composed?: boolean;
}

function recordDomHistoryTransaction(editor: HTMLElement, beforeHTML: string, keystroke?: KeystrokeInfo): void {
  if (beforeHTML === editor.innerHTML) return;
  const executor = (window as any).execEditorCommand || (window as any).executeEditorCommand;
  if (typeof executor !== 'function') return;

  ownRecording += 1;
  try {
    if (keystroke) executor('recordDomTransaction', editor, beforeHTML, editor.innerHTML, keystroke);
    else executor('recordDomTransaction', editor, beforeHTML, editor.innerHTML);
  } catch {
    // History plugin might not be loaded.
  } finally {
    ownRecording -= 1;
  }
}

// ---- Changes made by commands -----------------------------------------------------------------------------------
//
// Commands (bold, a link, a heading, a table row...) change the document themselves and report it to the history
// plugin. The plugin sees each report before it is recorded and, with tracking on, turns the change into suggestions.

let ownRecording = 0;
const TRANSACTION_FILTERS = Symbol.for('editora.domTransactionFilters');

/** Turns what changed since `beforeHTML` that is not yet a suggestion into one. */
/**
 * True when all that happened is that a line the user has just added to the end of a list goes on below it, as Return
 * and Backspace do on an empty item. It is the same suggestion still, and the list is as it was.
 */
function onlyLeftList(editor: HTMLElement, beforeHTML: string, state: EditorTrackState): boolean {
  const earlier = document.createElement('div');
  earlier.innerHTML = beforeHTML;
  return Array.from(earlier.querySelectorAll('li:last-child:not(:first-child)')).some((item) => {
    const list = item.parentElement!;
    const mark = item.firstElementChild;
    if (!mark?.matches('.rte-track-para[data-track-change="split"]') || !isOwnMarker(mark, state) || list.closest('li')) return false;
    const line = document.createElement('p');
    line.innerHTML = item.innerHTML;
    item.remove();
    list.after(line);
    const same = earlier.innerHTML === editor.innerHTML;
    line.remove();
    list.append(item);
    return same;
  });
}

function trackCommandChanges(editor: HTMLElement, beforeHTML: string, state: EditorTrackState): boolean {
  if (beforeHTML === editor.innerHTML || onlyLeftList(editor, beforeHTML, state)) return false;
  closeReviewCard();
  const changed = trackContentChanges(editor, beforeHTML, createChangeMeta(state), activeSelection());
  if (changed) {
    normalizeInsertMarkers(editor);
    normalizeDeleteMarkers(editor);
  }
  return changed;
}

function filterTransaction(editor: unknown, beforeHTML: unknown, afterHTML: unknown, options?: { inputType?: string }): unknown {
  if (!(editor instanceof HTMLElement) || typeof beforeHTML !== 'string' || typeof afterHTML !== 'string') return afterHTML;
  if (ownRecording > 0 || nativeEditDepth > 0) return afterHTML;
  // Undo and Redo go back to a recorded state; they are not edits.
  if (typeof options?.inputType === 'string' && options.inputType.startsWith('history')) return afterHTML;
  // An IME composition is tracked as a whole when it ends (handleCompositionEnd); its steps are not commands.
  if (compositions.has(editor) || /^(insert|delete)Composition|^insertFromComposition/.test(options?.inputType ?? '')) return afterHTML;
  const state = editorStates.get(editor);
  if (!state?.enabled || editor.getAttribute('data-track-changes') !== 'true') return afterHTML;
  // A report of some other state than the one on screen cannot be changed here.
  if (editor.innerHTML !== afterHTML) return afterHTML;
  try {
    return trackCommandChanges(editor, beforeHTML, state) ? editor.innerHTML : afterHTML;
  } catch (error) {
    console.error('[TrackChanges] Could not track a change:', error);
    return afterHTML;
  }
}

function bindTransactionFilter(): void {
  if (typeof window === 'undefined') return;
  const host = window as unknown as Record<symbol, unknown[]>;
  const filters = (host[TRANSACTION_FILTERS] ||= []);
  if (!filters.includes(filterTransaction)) filters.push(filterTransaction);
}

function finalizeTrackedMutation(editor: HTMLElement, beforeHTML: string, keystroke?: KeystrokeInfo): void {
  dispatchEditorInput(editor, keystroke?.inputType ?? 'insertReplacementText');
  recordDomHistoryTransaction(editor, beforeHTML, keystroke);
}

function rangesEqual(a: Range, b: Range): boolean {
  return (
    a.startContainer === b.startContainer &&
    a.startOffset === b.startOffset &&
    a.endContainer === b.endContainer &&
    a.endOffset === b.endOffset
  );
}

function createChangeMeta(state: EditorTrackState): { author: string; timestamp: string } {
  return {
    author: state.author,
    timestamp: state.includeTimestamp ? new Date().toISOString() : '',
  };
}

function createInsertMarker(text: string, state: EditorTrackState): HTMLSpanElement {
  const marker = createTrackInsertMarker(document, text, createChangeMeta(state));
  if (state.editableSuggestions) marker.removeAttribute('contenteditable');
  return marker;
}

function normalizeInsertMarkers(editor: HTMLElement, editable = editorStates.get(editor)?.editableSuggestions ?? false): void {
  const markers = Array.from(editor.querySelectorAll(TRACK_INSERT_SELECTOR)) as HTMLElement[];
  markers.forEach((marker) => {
    if (editable) marker.removeAttribute('contenteditable');
    else marker.setAttribute('contenteditable', 'false');
  });
}

function getElementFromNode(node: Node | null): HTMLElement | null {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
}

function markerAuthor(marker: Element): string {
  return marker.getAttribute('data-track-author')?.trim() || UNKNOWN_AUTHOR;
}

function isOwnMarker(marker: Element, state: EditorTrackState): boolean {
  return markerAuthor(marker) === state.author;
}

/**
 * The caret's own insertion right before it, to add the next typed text to. Only a marker that ends exactly at the
 * caret and was made by the same author counts: text typed mid-word stays at the caret, and text typed after another
 * reviewer's suggestion becomes a suggestion of its own instead of joining theirs.
 */
function findAdjacentInsertMarker(range: Range, editor: HTMLElement, state: EditorTrackState): HTMLElement | null {
  const container = range.startContainer;
  const offset = range.startOffset;
  let previous: Node | null = null;

  if (container.nodeType === Node.TEXT_NODE) {
    if (offset === 0) previous = container.previousSibling;
  } else if (container.nodeType === Node.ELEMENT_NODE && offset > 0) {
    previous = container.childNodes[offset - 1] || null;
  }

  if (!(previous instanceof HTMLElement)) return null;
  if (!previous.matches(TRACK_INSERT_SELECTOR) || !editor.contains(previous)) return null;
  return isOwnMarker(previous, state) ? previous : null;
}

function appendTextToInsertMarker(editor: HTMLElement, marker: HTMLElement, text: string): void {
  const lastChild = marker.lastChild;
  if (lastChild && lastChild.nodeType === Node.TEXT_NODE) {
    (lastChild as Text).data += text;
  } else {
    marker.appendChild(document.createTextNode(text));
  }
  // Keep caret outside the non-editable marker so continuous typing works.
  setCaretAfterNode(editor, marker);
}

function createDeleteMarker(fragment: DocumentFragment, state: EditorTrackState): HTMLSpanElement {
  return createTrackDeleteMarker(document, fragment, createChangeMeta(state));
}

function getSelectionRangeInEditor(editor: HTMLElement): Range | null {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return null;

  const range = selection.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer)) return null;
  return range;
}

function bindSelectionTracking(): void {
  if (selectionTrackingBound || typeof document === 'undefined') return;
  selectionTrackingBound = true;

  document.addEventListener(
    'selectionchange',
    () => {
      const selection = activeSelection();
      if (!selection || selection.rangeCount === 0) return;
      const range = selection.getRangeAt(0);

      const element = getElementFromNode(range.startContainer);
      const editor = (element?.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null) || null;
      if (!editor) return;

      lastSelectionRanges.set(editor, range.cloneRange());
      lastActiveEditor = editor;
    },
    true,
  );
}

function setCaretAfterNode(editor: HTMLElement, node: Node): void {
  if (!node.parentNode) {
    editor.focus({ preventScroll: true });
    return;
  }

  const selection = activeSelection();
  if (!selection) return;

  const range = document.createRange();
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  editor.focus({ preventScroll: true });
}

function setCaretBeforeNode(editor: HTMLElement, node: Node): void {
  if (!node.parentNode) {
    editor.focus({ preventScroll: true });
    return;
  }

  const selection = activeSelection();
  if (!selection) return;

  const range = document.createRange();
  range.setStartBefore(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  editor.focus({ preventScroll: true });
}

function setCaretAtOffset(editor: HTMLElement, container: Node, offset: number): void {
  const selection = activeSelection();
  if (!selection) return;

  const range = document.createRange();
  range.setStart(container, Math.max(0, offset));
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  editor.focus({ preventScroll: true });
}

function moveCaretOutsideActiveInsertMarker(editor: HTMLElement): void {
  let range = getSelectionRangeInEditor(editor);
  if (!range) {
    const saved = lastSelectionRanges.get(editor);
    if (saved && editor.contains(saved.commonAncestorContainer)) {
      range = saved.cloneRange();
    }
  }

  if (!range || !range.collapsed) return;

  const element = getElementFromNode(range.startContainer);
  if (!element) return;

  const marker = element.closest(TRACK_INSERT_SELECTOR) as HTMLElement | null;
  if (!marker || !editor.contains(marker) || !marker.parentNode) return;

  const selection = activeSelection();
  if (!selection) return;

  const nextRange = document.createRange();
  nextRange.setStartAfter(marker);
  nextRange.collapse(true);
  selection.removeAllRanges();
  selection.addRange(nextRange);
  editor.focus({ preventScroll: true });
}

function getCollapsedSelectionRangeForEditor(editor: HTMLElement): Range | null {
  const liveRange = getSelectionRangeInEditor(editor);
  if (liveRange && liveRange.collapsed) return liveRange;

  const saved = lastSelectionRanges.get(editor);
  if (saved && saved.collapsed && editor.contains(saved.commonAncestorContainer)) {
    return saved.cloneRange();
  }

  return null;
}

function isMeaningfulElementInEmptyListItemCandidate(element: HTMLElement): boolean {
  if (element.matches(TRACK_INSERT_SELECTOR) || element.matches(TRACK_DELETE_SELECTOR)) {
    const markerText = (element.textContent || '').replace(/\u200B/g, '').trim();
    return markerText.length > 0;
  }

  return meaningfulListExitTags.has(element.tagName);
}

function shouldAllowNativeListExit(editor: HTMLElement, inputType: string): boolean {
  if (inputType !== 'insertParagraph') return false;

  const range = getCollapsedSelectionRangeForEditor(editor);
  if (!range) return false;

  const element = getElementFromNode(range.startContainer);
  if (!element) return false;

  const listItem = element.closest('li');
  if (!(listItem instanceof HTMLElement) || !editor.contains(listItem)) return false;

  const text = (listItem.textContent || '').replace(/\u200B/g, '').trim();
  if (text.length > 0) return false;

  const hasMeaningfulElement = Array.from(listItem.querySelectorAll('*')).some((node) =>
    isMeaningfulElementInEmptyListItemCandidate(node as HTMLElement),
  );

  return !hasMeaningfulElement;
}

function createCollapsedRangeAtSelectionEnd(editor: HTMLElement): Range {
  const range = document.createRange();
  const selection = activeSelection();

  if (selection && selection.rangeCount > 0) {
    const existing = selection.getRangeAt(0);
    if (editor.contains(existing.commonAncestorContainer)) {
      range.setStart(existing.endContainer, existing.endOffset);
      range.collapse(true);
      return range;
    }
  }

  range.selectNodeContents(editor);
  range.collapse(false);
  return range;
}

function hasRenderableElementContent(element: HTMLElement): boolean {
  return hasRenderableContentDeep(element) || Boolean(element.querySelector('table'));
}

function getAdjacentInsertMarkerForCollapsedDelete(
  range: Range,
  direction: 'backward' | 'forward',
  editor: HTMLElement,
): HTMLElement | null {
  if (!range.collapsed) return null;

  const container = range.startContainer;
  const offset = range.startOffset;
  let node: Node | null = null;

  if (container.nodeType === Node.TEXT_NODE) {
    const textNode = container as Text;
    if (direction === 'backward' && offset === 0) {
      node = textNode.previousSibling;
    } else if (direction === 'forward' && offset === textNode.length) {
      node = textNode.nextSibling;
    }
  } else if (container.nodeType === Node.ELEMENT_NODE) {
    const element = container as Element;
    if (direction === 'backward' && offset > 0) {
      node = element.childNodes[offset - 1] || null;
    } else if (direction === 'forward' && offset < element.childNodes.length) {
      node = element.childNodes[offset] || null;
    }
  }

  if (!(node instanceof HTMLElement)) return null;
  if (!node.matches(TRACK_INSERT_SELECTOR)) return null;
  if (!editor.contains(node)) return null;
  return node;
}

function findEdgeTextNode(root: HTMLElement, fromEnd: boolean): Text | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    if (textNode.data.length > 0) {
      nodes.push(textNode);
    }
    current = walker.nextNode();
  }

  if (nodes.length === 0) return null;
  return fromEnd ? nodes[nodes.length - 1] : nodes[0];
}

function trimAdjacentInsertMarker(
  editor: HTMLElement,
  range: Range,
  direction: 'backward' | 'forward',
  state: EditorTrackState,
): boolean {
  const marker = getAdjacentInsertMarkerForCollapsedDelete(range, direction, editor);
  // Only your own suggestion shrinks as you delete into it; another reviewer's is marked deleted instead.
  if (!marker || !isOwnMarker(marker, state)) return false;

  return trimInsertMarkerByDirection(editor, marker, direction);
}

function trimInsertMarkerByDirection(editor: HTMLElement, marker: HTMLElement, direction: 'backward' | 'forward'): boolean {
  const parent = marker.parentNode;
  if (!parent) return false;

  const markerIndex = Array.prototype.indexOf.call(parent.childNodes, marker) as number;
  const targetTextNode = findEdgeTextNode(marker, direction === 'backward');
  if (!targetTextNode) return false;

  const mention = targetTextNode.parentElement?.closest(MENTION_SELECTOR);
  if (mention) {
    mention.remove();
  } else if (direction === 'backward') {
    targetTextNode.data = targetTextNode.data.slice(0, -1);
  } else {
    targetTextNode.data = targetTextNode.data.slice(1);
  }

  if (targetTextNode.data.length === 0) {
    targetTextNode.remove();
  }

  if (!hasRenderableElementContent(marker)) {
    marker.remove();
    setCaretAtOffset(editor, parent, markerIndex);
    return true;
  }

  if (direction === 'backward') {
    setCaretAfterNode(editor, marker);
  } else {
    setCaretBeforeNode(editor, marker);
  }

  return true;
}

function getSingleSelectedNode(range: Range): Node | null {
  if (range.startContainer !== range.endContainer) return null;
  if (range.startContainer.nodeType !== Node.ELEMENT_NODE) return null;

  const container = range.startContainer as Element;
  if (range.endOffset - range.startOffset !== 1) return null;
  return container.childNodes[range.startOffset] || null;
}

function getSelectedDeleteMarker(range: Range, editor: HTMLElement): HTMLElement | null {
  const node = getSingleSelectedNode(range);
  if (!(node instanceof HTMLElement)) return null;
  if (!node.matches(TRACK_DELETE_SELECTOR)) return null;
  if (!editor.contains(node)) return null;
  return node;
}

function collapseRangeOutsideDeleteMarker(editor: HTMLElement, range: Range): Range {
  if (range.collapsed) {
    const element = getElementFromNode(range.startContainer);
    const deleteMarker = element?.closest(TRACK_DELETE_SELECTOR) as HTMLElement | null;
    if (deleteMarker && editor.contains(deleteMarker)) {
      const collapsed = document.createRange();
      collapsed.setStartAfter(deleteMarker);
      collapsed.collapse(true);
      return collapsed;
    }
    return range;
  }

  const selectedDeleteMarker = getSelectedDeleteMarker(range, editor);
  if (selectedDeleteMarker) {
    const collapsed = document.createRange();
    collapsed.setStartAfter(selectedDeleteMarker);
    collapsed.collapse(true);
    return collapsed;
  }

  const startDelete = getElementFromNode(range.startContainer)?.closest(TRACK_DELETE_SELECTOR) as HTMLElement | null;
  const endDelete = getElementFromNode(range.endContainer)?.closest(TRACK_DELETE_SELECTOR) as HTMLElement | null;
  if (startDelete && endDelete && startDelete === endDelete && editor.contains(startDelete)) {
    const collapsed = document.createRange();
    collapsed.setStartAfter(startDelete);
    collapsed.collapse(true);
    return collapsed;
  }

  return range;
}

/** Someone's name, which is one thing: with a letter gone it would name nobody. */
const MENTION_SELECTOR = '.rte-mention[data-mention="true"]';

// Elements with no text of their own that a deletion takes whole.
const ATOMIC_DELETE_TAGS = new Set(['br', 'img', 'video', 'audio', 'svg', 'math', 'iframe', 'canvas', 'input']);

function isAtomicForDeletion(node: Node): node is HTMLElement {
  return node instanceof Element && (ATOMIC_DELETE_TAGS.has(node.localName) || node.matches(MENTION_SELECTOR));
}

/** `range` with all of a mention that it begins or ends inside, or none of one that it only touches. */
export function withWholeMentions(range: Range): Range {
  const whole = range.cloneRange();
  const mentionAt = (node: Node) => getElementFromNode(node)?.closest(MENTION_SELECTOR);
  const [first, last] = [mentionAt(range.startContainer), mentionAt(range.endContainer)];
  // Up to the end of the one mention, or from its beginning: without text, the range is only at that edge.
  const part = range.cloneRange();
  if (first) {
    part.setEndAfter(first);
    whole[part.toString() ? 'setStartBefore' : 'setStartAfter'](first);
  }
  if (last) {
    part.setEnd(range.endContainer, range.endOffset);
    part.setStartBefore(last);
    whole[part.toString() ? 'setEndAfter' : 'setEndBefore'](last);
  }
  return whole;
}

function rangeCoversNode(range: Range, node: Node): boolean {
  const nodeRange = document.createRange();
  nodeRange.selectNode(node);
  return (
    range.compareBoundaryPoints(Range.START_TO_START, nodeRange) <= 0 &&
    range.compareBoundaryPoints(Range.END_TO_END, nodeRange) >= 0
  );
}

type DeletionUnit =
  | { kind: 'wrap-text'; node: Text; start: number; end: number }
  | { kind: 'drop-text'; node: Text; start: number; end: number; marker: HTMLElement }
  | { kind: 'wrap-node'; node: Node }
  | { kind: 'drop-node'; node: HTMLElement };

/**
 * What deleting `range` does to each piece of content in it, in document order:
 * - text already deleted (inside a deletion marker) is left as it is, still that reviewer's deletion;
 * - the deleter's own pending insertion is removed outright (it never was in the document);
 * - another reviewer's insertion is marked deleted where it stands, so both changes can still be decided;
 * - anything else is marked deleted in place, inside its own paragraph and formatting.
 */
function collectDeletionUnits(editor: HTMLElement, range: Range, state: EditorTrackState): DeletionUnit[] {
  const units: DeletionUnit[] = [];
  const takenWhole = new Set<Node>();

  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      let intersects = false;
      try {
        intersects = range.intersectsNode(node);
      } catch {
        intersects = false;
      }
      if (!intersects) return NodeFilter.FILTER_REJECT;
      if (node instanceof Element && node.matches(TRACK_DELETE_SELECTOR)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (Array.from(takenWhole).some((whole) => whole.contains(node))) continue;

    if (node instanceof HTMLElement) {
      if (node.matches(TRACK_INSERT_SELECTOR) && rangeCoversNode(range, node)) {
        takenWhole.add(node);
        units.push(isOwnMarker(node, state) ? { kind: 'drop-node', node } : { kind: 'wrap-node', node });
      } else if (isAtomicForDeletion(node) && rangeCoversNode(range, node)) {
        takenWhole.add(node);
        const insert = node.parentElement?.closest(TRACK_INSERT_SELECTOR) as HTMLElement | null;
        if (insert && isOwnMarker(insert, state)) units.push({ kind: 'drop-node', node });
        else units.push({ kind: 'wrap-node', node });
      }
      continue;
    }

    if (node.nodeType !== Node.TEXT_NODE) continue;
    const text = node as Text;
    if (isWhitespaceBetweenBlocks(text, editor)) continue;
    const start = text === range.startContainer ? range.startOffset : 0;
    const end = text === range.endContainer ? range.endOffset : text.length;
    if (start >= end) continue;

    const insert = text.parentElement?.closest(TRACK_INSERT_SELECTOR) as HTMLElement | null;
    if (insert && editor.contains(insert) && isOwnMarker(insert, state)) {
      units.push({ kind: 'drop-text', node: text, start, end, marker: insert });
    } else {
      units.push({ kind: 'wrap-text', node: text, start, end });
    }
  }

  return units;
}

/** Source formatting between blocks (the newline between two paragraphs): not content, never marked deleted. */
function isWhitespaceBetweenBlocks(text: Text, editor: HTMLElement): boolean {
  if (text.data.trim().length > 0) return false;
  const parent = text.parentNode;
  if (parent === editor) return true;
  if (parent instanceof Element && ['ul', 'ol', 'table', 'tbody', 'thead', 'tfoot', 'tr', 'dl'].includes(parent.localName)) {
    return true;
  }
  return isBlockElement(text.previousSibling as Node) || isBlockElement(text.nextSibling as Node);
}

function removeIfEmptyMarker(marker: HTMLElement | null): void {
  if (marker && marker.isConnected && !hasRenderableContentDeep(marker)) marker.remove();
}

function hasRenderableContentDeep(element: HTMLElement): boolean {
  if ((element.textContent || '').length > 0) return true;
  return Array.from(element.querySelectorAll('*')).some((child) => isAtomicForDeletion(child));
}

/**
 * Marks the content of `range` deleted, in place. Returns where text typed over the selection goes (right after the
 * deletion), or null when there was nothing to delete.
 */
function trackDeleteRange(editor: HTMLElement, range: Range, state: EditorTrackState): Range | null {
  if (range.collapsed) return null;

  const units = collectDeletionUnits(editor, withWholeMentions(range), state);
  // Paragraphs that start inside the range lose the break before them.
  const startBlock = textBlockOf(editor, range.startContainer);
  const joined = textBlocks(editor).filter((block) => {
    if (block === startBlock || !range.intersectsNode(block)) return false;
    // The block's start lies inside the range (not at its very start): the break before it is deleted.
    if (range.comparePoint(block, 0) !== 0) return false;
    if (range.startContainer === block && range.startOffset === 0) return false;
    return previousTextBlock(editor, block) !== null;
  });
  if (units.length === 0 && joined.length === 0) return null;

  let after: Range | null = null;
  const wrapped: HTMLElement[] = [];

  units.forEach((unit) => {
    if (unit.kind === 'drop-text') {
      const { node, start, end, marker } = unit;
      node.data = node.data.slice(0, start) + node.data.slice(end);
      after = document.createRange();
      after.setStart(node, start);
      if (node.data.length === 0) {
        // In front of the insertion, unless it begins with something else: a picture, a line, a word in bold.
        const lead = document.createRange();
        lead.selectNodeContents(marker);
        lead.setEndBefore(node);
        const kept = lead.cloneContents();
        after.setStartBefore(kept.textContent || Array.from(kept.querySelectorAll('*')).some(isAtomicForDeletion) ? node : marker);
        node.remove();
      }
      if (!hasRenderableContentDeep(marker)) {
        after.setStartBefore(marker);
        marker.remove();
      }
      return;
    }

    if (unit.kind === 'drop-node') {
      const marker = unit.node.matches(TRACK_INSERT_SELECTOR)
        ? null
        : (unit.node.parentElement?.closest(TRACK_INSERT_SELECTOR) as HTMLElement | null);
      after = document.createRange();
      after.setStartBefore(marker && !hasRenderableContentDeepWithout(marker, unit.node) ? marker : unit.node);
      unit.node.remove();
      removeIfEmptyMarker(marker);
      return;
    }

    let target: Node = unit.node;
    if (unit.kind === 'wrap-text') {
      let text = unit.node;
      if (unit.end < text.length) text.splitText(unit.end);
      if (unit.start > 0) text = text.splitText(unit.start);
      target = text;
    }

    const marker = createDeleteMarker(document.createDocumentFragment(), state);
    target.parentNode!.insertBefore(marker, target);
    marker.appendChild(target);
    wrapped.push(marker);
    after = document.createRange();
    after.setStartAfter(marker);
  });

  joined.forEach((block) => {
    if (!block.isConnected) return;
    const split = leadingParaMarker(block, 'split');
    // Your own added break is simply taken back; any other break is marked removed.
    if (split && isOwnMarker(split, state)) joinWithPrevious(editor, block);
    else addParaMarker(block, 'join', state);
  });

  normalizeDeleteMarkers(editor);

  const last = wrapped.filter((marker) => marker.isConnected).pop();
  if (last) {
    after = document.createRange();
    after.setStartAfter(last);
  }
  if (!after) return null;
  const point = after as Range;
  point.collapse(true);

  // Text typed over a selection that ended inside another reviewer's insertion goes after that insertion, not into it.
  const insideInsert = getElementFromNode(point.startContainer)?.closest(TRACK_INSERT_SELECTOR) as HTMLElement | null;
  if (insideInsert && editor.contains(insideInsert) && !isOwnMarker(insideInsert, state)) {
    point.setStartAfter(insideInsert);
    point.collapse(true);
  }

  const selection = activeSelection();
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(point.cloneRange());
  }
  return point;
}

function hasRenderableContentDeepWithout(marker: HTMLElement, removed: Node): boolean {
  const clone = marker.cloneNode(true) as HTMLElement;
  const path: number[] = [];
  for (let node: Node | null = removed; node && node !== marker; node = node.parentNode) {
    path.unshift(Array.prototype.indexOf.call(node.parentNode!.childNodes, node));
  }
  let target: Node = clone;
  path.forEach((index) => {
    target = target.childNodes[index];
  });
  target.parentNode?.removeChild(target);
  return hasRenderableContentDeep(clone);
}

/** Where the character beside `offset` begins or ends. As in browsers, Backspace takes an accent off its letter, but an emoji whole. */
function characterEdge(text: string, offset: number, direction: 'backward' | 'forward'): number {
  const forward = direction === 'forward';
  const rest = forward ? text.slice(offset) : text.slice(0, offset);
  const Segmenter = (Intl as any).Segmenter;
  // An emoji is a few of these at most; the whole of a long paragraph would be slow.
  const near = forward ? rest.slice(0, 64) : rest.slice(-64);
  const characters: string[] = Segmenter ? Array.from(new Segmenter().segment(near), (part: any) => part.segment) : Array.from(near);
  let character = forward ? characters[0] : characters[characters.length - 1];
  if (!forward && !/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(character)) character = Array.from(character).pop()!;
  return forward ? offset + character.length : offset - character.length;
}

/**
 * The one character (or atomic element) a collapsed Backspace / Delete removes, skipping content that is already
 * deleted. Inline formatting is entered, so one key press never takes a whole bold word.
 */
function edgeDeletableRange(node: Node, direction: 'backward' | 'forward'): Range | null {
  if (node instanceof Element && node.matches(TRACK_DELETE_SELECTOR)) return null;

  if (node.nodeType === Node.TEXT_NODE) {
    const text = node as Text;
    if (text.length === 0) return null;
    const range = document.createRange();
    if (direction === 'backward') {
      range.setStart(text, characterEdge(text.data, text.length, direction));
      range.setEnd(text, text.length);
    } else {
      range.setStart(text, 0);
      range.setEnd(text, characterEdge(text.data, 0, direction));
    }
    return range;
  }

  if (isAtomicForDeletion(node)) {
    const range = document.createRange();
    range.selectNode(node);
    return range;
  }

  if (!(node instanceof Element)) return null;
  const children = Array.from(node.childNodes);
  if (direction === 'backward') children.reverse();
  for (const child of children) {
    const found = edgeDeletableRange(child, direction);
    if (found) return found;
  }
  return null;
}

function expandCollapsedDeletionRange(editor: HTMLElement, range: Range, direction: 'backward' | 'forward'): Range | null {
  if (!range.collapsed) return range;

  let container: Node = range.startContainer;
  let offset = range.startOffset;

  if (container.nodeType === Node.TEXT_NODE) {
    const textNode = container as Text;
    if (direction === 'backward' && offset > 0) {
      const expanded = range.cloneRange();
      expanded.setStart(textNode, characterEdge(textNode.data, offset, direction));
      return expanded;
    }

    if (direction === 'forward' && offset < textNode.length) {
      const expanded = range.cloneRange();
      expanded.setEnd(textNode, characterEdge(textNode.data, offset, direction));
      return expanded;
    }

    // At the edge of the text: look at its neighbours in the parent.
    const parent = textNode.parentNode;
    if (parent) {
      offset = Array.prototype.indexOf.call(parent.childNodes, textNode) + (direction === 'forward' ? 1 : 0);
      container = parent;
    }
  }

  // Walk outwards through inline parents until something deletable is found; stop at the block.
  while (container instanceof Element && editor.contains(container)) {
    const siblings = Array.from(container.childNodes);
    const candidates = direction === 'backward' ? siblings.slice(0, offset).reverse() : siblings.slice(offset);
    for (const candidate of candidates) {
      const found = edgeDeletableRange(candidate, direction);
      if (found) return found;
    }
    if (container === editor || isBlockElement(container)) break;
    const parent: Node | null = container.parentNode;
    if (!parent) break;
    offset = Array.prototype.indexOf.call(parent.childNodes, container) + (direction === 'forward' ? 1 : 0);
    container = parent;
  }

  return null;
}

const isParaMarker = (node: Node | null | undefined): node is Element => node instanceof Element && node.matches(TRACK_PARA_SELECTOR);

function handleInsertText(editor: HTMLElement, state: EditorTrackState, text: string, typed = false): boolean {
  let range = getSelectionRangeInEditor(editor);
  if (!range) return false;
  const keystroke: KeystrokeInfo | undefined = typed
    ? { inputType: 'insertText', data: text, selectionCollapsed: range.collapsed }
    : undefined;

  const normalized = collapseRangeOutsideDeleteMarker(editor, range.cloneRange());
  if (!rangesEqual(normalized, range)) {
    const selection = activeSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(normalized);
    }
    range = normalized;
  }

  const beforeHTML = editor.innerHTML;

  if (!range.collapsed) {
    const point = trackDeleteRange(editor, range.cloneRange(), state);
    range = point || createCollapsedRangeAtSelectionEnd(editor);
  }

  // The start of a paragraph is behind its ¶, which stays the first thing in it.
  if (range.startContainer.nodeType === Node.ELEMENT_NODE) {
    const { startContainer } = range;
    let { startOffset } = range;
    while (isParaMarker(startContainer.childNodes[startOffset])) startOffset += 1;
    if (startOffset !== range.startOffset) {
      range = document.createRange();
      range.setStart(startContainer, startOffset);
      range.collapse(true);
    }
  }

  const startElement = getElementFromNode(range.startContainer);
  const withinInsert = startElement?.closest(TRACK_INSERT_SELECTOR) as HTMLElement | null;
  if (withinInsert && editor.contains(withinInsert)) {
    if (isOwnMarker(withinInsert, state) && range.startContainer.nodeType === Node.TEXT_NODE) {
      const textNode = range.startContainer as Text;
      textNode.insertData(range.startOffset, text);
      setCaretAtOffset(editor, textNode, range.startOffset + text.length);
      finalizeTrackedMutation(editor, beforeHTML, keystroke);
      return true;
    }
    // Another reviewer's suggestion: add after it, as a suggestion of its own.
    range = document.createRange();
    range.setStartAfter(withinInsert);
    range.collapse(true);
  }

  const adjacentInsert = findAdjacentInsertMarker(range, editor, state);
  if (adjacentInsert) {
    appendTextToInsertMarker(editor, adjacentInsert, text);
    dropPlaceholderBreakAfter(adjacentInsert);
    finalizeTrackedMutation(editor, beforeHTML, keystroke);
    return true;
  }

  const marker = createInsertMarker(text, state);
  range.insertNode(marker);
  dropPlaceholderBreakAfter(marker);
  setCaretAfterNode(editor, marker);

  finalizeTrackedMutation(editor, beforeHTML, keystroke);
  return true;
}

function handleDeleteInput(editor: HTMLElement, state: EditorTrackState, inputType: string): boolean {
  const range = getSelectionRangeInEditor(editor);
  if (!range) return false;

  const direction = inputType.includes('Backward') ? 'backward' : 'forward';
  const beforeHTML = editor.innerHTML;
  // Single-character deletes group into one Undo step like typing; word and line deletes stay steps of their own.
  const keystroke: KeystrokeInfo | undefined =
    inputType === 'deleteContentBackward' || inputType === 'deleteContentForward'
      ? { inputType, selectionCollapsed: range.collapsed }
      : undefined;

  if (range.collapsed && trimAdjacentInsertMarker(editor, range.cloneRange(), direction, state)) {
    finalizeTrackedMutation(editor, beforeHTML, keystroke);
    return true;
  }

  let effectiveRange = range.collapsed
    ? expandCollapsedDeletionRange(editor, range.cloneRange(), direction)
    : range.cloneRange();
  // The <br> that holds an empty line open is not content: deleting at it reaches the paragraph break.
  if (range.collapsed && effectiveRange && holdsOnlyPlaceholderBreak(effectiveRange)) effectiveRange = null;

  if (!effectiveRange) {
    // Nothing left to delete in this paragraph: the key removes the break to the neighbouring one.
    if (!range.collapsed) return false;
    const block = textBlockOf(editor, range.startContainer);
    if (!block) return false;
    let target: HTMLElement | null = block;
    if (direction === 'forward') {
      const blocks = textBlocks(editor);
      target = blocks[blocks.indexOf(block) + 1] || null;
    }
    if (!target || !trackBreakRemoval(editor, state, target)) return false;
    finalizeTrackedMutation(editor, beforeHTML);
    return true;
  }

  const point = trackDeleteRange(editor, effectiveRange, state);
  if (!point) return false;

  finalizeTrackedMutation(editor, beforeHTML, keystroke);
  return true;
}

function unwrapElement(element: HTMLElement): void {
  const parent = element.parentNode;
  if (!parent) return;

  while (element.firstChild) {
    parent.insertBefore(element.firstChild, element);
  }

  parent.removeChild(element);
}

function normalizeDeleteMarkers(editor: HTMLElement, editable = editorStates.get(editor)?.editableSuggestions ?? false): void {
  const markers = Array.from(editor.querySelectorAll(TRACK_DELETE_SELECTOR)) as HTMLElement[];
  markers.forEach((marker) => {
    if (editable) marker.removeAttribute('contenteditable');
    else marker.setAttribute('contenteditable', 'false');
    const nestedMarkers = Array.from(marker.querySelectorAll(TRACK_DELETE_SELECTOR)) as HTMLElement[];
    nestedMarkers.forEach((nested) => {
      if (nested !== marker) {
        unwrapElement(nested);
      }
    });
  });

  let changed = true;
  while (changed) {
    changed = false;
    const current = Array.from(editor.querySelectorAll(TRACK_DELETE_SELECTOR)) as HTMLElement[];
    current.forEach((marker) => {
      if (!marker.isConnected) return;

      // Only a directly neighbouring deletion by the same reviewer joins this one: merging across a space would move
      // the space, and merging another reviewer's deletion would make it this reviewer's.
      let next = marker.nextSibling;
      while (next && next.nodeType === Node.TEXT_NODE && (next.textContent || '').length === 0) {
        next = next.nextSibling;
      }

      if (
        next instanceof HTMLElement &&
        next.matches(TRACK_DELETE_SELECTOR) &&
        markerAuthor(next) === markerAuthor(marker)
      ) {
        while (next.firstChild) {
          marker.appendChild(next.firstChild);
        }
        next.remove();
        changed = true;
      }

      if (!marker.firstChild) {
        marker.remove();
        changed = true;
      }
    });
  }
}

function getAllTrackMarkers(editor: HTMLElement): HTMLElement[] {
  return Array.from(editor.querySelectorAll(TRACK_CHANGE_SELECTOR)) as HTMLElement[];
}

function getSelectionTrackMarkers(editor: HTMLElement): HTMLElement[] {
  const range = getSelectionRangeInEditor(editor);
  if (!range) return [];

  const markers = new Set<HTMLElement>();
  const startElement = range.startContainer.nodeType === Node.ELEMENT_NODE
    ? (range.startContainer as HTMLElement)
    : range.startContainer.parentElement;

  const endElement = range.endContainer.nodeType === Node.ELEMENT_NODE
    ? (range.endContainer as HTMLElement)
    : range.endContainer.parentElement;

  const startMarker = startElement?.closest(TRACK_CHANGE_SELECTOR) as HTMLElement | null;
  if (startMarker && editor.contains(startMarker)) {
    markers.add(startMarker);
  }

  const endMarker = endElement?.closest(TRACK_CHANGE_SELECTOR) as HTMLElement | null;
  if (endMarker && editor.contains(endMarker)) {
    markers.add(endMarker);
  }

  const inRangeMarkers = getAllTrackMarkers(editor).filter((marker) => {
    try {
      return range.intersectsNode(marker);
    } catch {
      return false;
    }
  });

  inRangeMarkers.forEach((marker) => markers.add(marker));
  return Array.from(markers);
}

function markerKind(marker: Element): TrackChangeResolvedDetail['kind'] | null {
  const command = commandChangeKind(marker);
  if (command) return command;
  if (marker.matches(TRACK_INSERT_SELECTOR)) return 'insert';
  if (marker.matches(TRACK_DELETE_SELECTOR)) return 'delete';
  if (marker.matches(TRACK_PARA_SELECTOR)) return marker.getAttribute('data-track-change') as 'split' | 'join';
  return null;
}

/** Whether `state`'s user may accept or reject `marker`: an editor any change, a reviewer only rejecting their own. */
function mayResolve(state: EditorTrackState, marker: Element, mode: 'accept' | 'reject'): boolean {
  if (state.role === 'editor') return true;
  return mode === 'reject' && isOwnMarker(marker, state);
}

function closestBlock(editor: HTMLElement, node: Node): HTMLElement | null {
  for (let current: Node | null = node; current && current !== editor; current = current.parentNode) {
    if (isBlockElement(current) && !(current as Element).matches('td, th, tr, tbody, thead, tfoot, table')) {
      return current as HTMLElement;
    }
  }
  return null;
}

/** Whether `block` holds anything besides suggested insertions and the <br> that keeps an empty line open. */
function hasTextOfItsOwn(block: HTMLElement): boolean {
  const copy = block.cloneNode(true) as HTMLElement;
  copy.querySelectorAll(`${TRACK_INSERT_SELECTOR}, ${TRACK_PARA_SELECTOR}`).forEach((marker) => marker.remove());
  copy.querySelectorAll('br').forEach((br) => isPlaceholderBreak(br) && br.remove());
  return hasRenderableContentDeep(copy);
}

/** Decides one change. Returns false when it was not done (gone, or not allowed for this role). */
function resolveMarker(editor: HTMLElement, marker: HTMLElement, mode: 'accept' | 'reject', state: EditorTrackState): boolean {
  if (!marker.isConnected || !editor.contains(marker)) return false;
  const kind = markerKind(marker);
  if (!kind || !mayResolve(state, marker, mode)) return false;

  const detail: TrackChangeResolvedDetail = {
    action: mode,
    kind,
    author: markerAuthor(marker),
    time: marker.getAttribute('data-track-time'),
    text: (marker.textContent || '').replace(/\u200B/g, ''),
    resolvedBy: state.author,
  };

  if (kind === 'format' || kind === 'block' || kind === 'block-delete') {
    resolveCommandChange(editor, marker, mode);
    editor.dispatchEvent(new CustomEvent('editora:track-change-resolved', { bubbles: true, detail }));
    return true;
  }

  if (kind === 'split' || kind === 'join') {
    const block = marker.parentElement;
    // Accepting a removed break, or rejecting an added one, joins the two paragraphs; otherwise the marker goes.
    const joins = (mode === 'accept') === (kind === 'join');
    marker.remove();
    if (joins && block && editor.contains(block)) {
      // Paragraphs added in front of text that was there: that text keeps its own paragraph, which may be a heading.
      const previous = kind === 'split' ? previousTextBlock(editor, block) : null;
      if (previous && previous.parentElement === block.parentElement && !hasTextOfItsOwn(previous) && hasTextOfItsOwn(block)) {
        const placeholder = previous.lastElementChild;
        if (placeholder?.localName === 'br' && isPlaceholderBreak(placeholder)) placeholder.remove();
        block.prepend(...Array.from(previous.childNodes));
        previous.remove();
      } else if (!joinWithPrevious(editor, block) && kind === 'split') {
        // Added in front of everything: it can only join what comes after it.
        const next = nextTextBlock(editor, block);
        if (next && !hasTextOfItsOwn(block)) {
          next.prepend(...Array.from(block.childNodes).filter((node) => node.nodeName !== 'BR'));
          removeBlock(block);
        }
      }
    }
    editor.dispatchEvent(new CustomEvent('editora:track-change-resolved', { bubbles: true, detail }));
    return true;
  }

  const removes = (mode === 'accept') === (kind === 'delete');
  if (removes) {
    const block = closestBlock(editor, marker);
    marker.remove();
    if (block && block.isConnected && !hasRenderableContentDeep(block)) {
      if (block.querySelector(TRACK_PARA_SELECTOR) || breakAfterIsPending(editor, block)) {
        // The paragraph break before or after it is a change of its own, still to be decided: the empty line stays
        // until then. Without it, undoing the break after it would join the next paragraph to the one before.
        if (!block.querySelector('br')) block.appendChild(document.createElement('br'));
      } else if (kind === 'insert') {
        // A paragraph that was added has a mark for its break. One without was there, and empty, before the text.
        if (!block.querySelector('br')) block.appendChild(document.createElement('br'));
      } else if (textBlocks(editor).length > 1) {
        // A paragraph whose whole content was removed goes with it, rather than staying behind empty.
        removeBlock(block);
      }
    } else if (block && block.isConnected) {
      tidyTrailingBreak(block);
    }
  } else {
    marker.removeAttribute('contenteditable');
    unwrapElement(marker);
  }

  editor.dispatchEvent(new CustomEvent('editora:track-change-resolved', { bubbles: true, detail }));
  return true;
}

function applyTrackChangeResolution(
  editor: HTMLElement,
  mode: 'accept' | 'reject',
  scope: 'all' | 'selection',
  state: EditorTrackState,
): boolean {
  const pending = () =>
    (scope === 'all' ? getAllTrackMarkers(editor) : getSelectionTrackMarkers(editor)).filter((marker) => mayResolve(state, marker, mode));
  let markers = pending();
  if (markers.length === 0) return false;

  const beforeHTML = editor.innerHTML;
  closeReviewCard();
  // Taking back a change brings back what was there before it, which can hold an earlier suggestion.
  for (let round = 0; markers.length > 0 && round < 20; round += 1) {
    markers.forEach((marker) => resolveMarker(editor, marker, mode, state));
    markers = scope === 'all' ? pending() : [];
  }

  editor.normalize();
  normalizeDeleteMarkers(editor);
  finalizeTrackedMutation(editor, beforeHTML);
  return true;
}

/** The change the caret or selection is on, for the single-change commands. */
function markerAtSelection(editor: HTMLElement): HTMLElement | null {
  const range = getSelectionRangeInEditor(editor) || lastSelectionRanges.get(editor) || null;
  if (!range || !editor.contains(range.commonAncestorContainer)) return null;
  const selected = getSingleSelectedNode(range);
  if (selected instanceof HTMLElement && selected.matches(TRACK_CHANGE_SELECTOR)) return selected;
  const element = getElementFromNode(range.startContainer);
  const inside = element?.closest(TRACK_CHANGE_SELECTOR) as HTMLElement | null;
  if (inside && editor.contains(inside)) return inside;
  if (range.collapsed) {
    const container = range.startContainer;
    const offset = range.startOffset;
    const candidates: Array<Node | null | undefined> =
      container.nodeType === Node.TEXT_NODE
        ? [offset === 0 ? container.previousSibling : null, offset === (container as Text).length ? container.nextSibling : null]
        : [container.childNodes[offset - 1], container.childNodes[offset]];
    const found = candidates.find((node) => node instanceof HTMLElement && node.matches(TRACK_CHANGE_SELECTOR));
    if (found) return found as HTMLElement;
  }
  return getSelectionTrackMarkers(editor)[0] || null;
}

function resolveOne(editor: HTMLElement, marker: HTMLElement | null, mode: 'accept' | 'reject', state: EditorTrackState): boolean {
  if (!marker) return false;
  const beforeHTML = editor.innerHTML;
  const parent = marker.parentNode;
  const index = parent ? Array.prototype.indexOf.call(parent.childNodes, marker) : -1;
  // A change nested in another (an insertion that was then deleted) is decided on its own.
  if (!resolveMarker(editor, marker, mode, state)) return false;
  editor.normalize();
  normalizeDeleteMarkers(editor);
  if (parent && parent.isConnected && index >= 0) setCaretAtOffset(editor, parent, Math.min(index, parent.childNodes.length));
  finalizeTrackedMutation(editor, beforeHTML);
  return true;
}

/** Selects the next (or previous) change after the caret and opens its review card. */
function goToChange(editor: HTMLElement, direction: 'next' | 'previous', state: EditorTrackState): boolean {
  // Changes nested in another are reached through the outer one's card.
  const markers = getAllTrackMarkers(editor).filter((marker) =>
    !marker.parentElement?.closest(INLINE_CHANGE_SELECTOR) && (!commandChangeKind(marker) || isGroupLead(editor, marker)));
  if (markers.length === 0) return false;

  const current = openCard?.editor === editor ? openCard.marker : null;
  const range = getSelectionRangeInEditor(editor) || lastSelectionRanges.get(editor) || null;
  let target: HTMLElement | undefined;

  if (current && markers.includes(current)) {
    const index = markers.indexOf(current) + (direction === 'next' ? 1 : -1);
    target = markers[(index + markers.length) % markers.length];
  } else if (range) {
    const point = range.cloneRange();
    point.collapse(direction === 'previous');
    const after = (marker: HTMLElement) => {
      const markerRange = document.createRange();
      markerRange.selectNode(marker);
      return point.compareBoundaryPoints(Range.START_TO_START, markerRange) <= 0;
    };
    target = direction === 'next' ? markers.find(after) : [...markers].reverse().find((marker) => !after(marker));
  }
  target = target || (direction === 'next' ? markers[0] : markers[markers.length - 1]);

  const selection = activeSelection();
  if (selection) {
    const select = document.createRange();
    select.selectNode(target);
    selection.removeAllRanges();
    selection.addRange(select);
  }
  target.scrollIntoView?.({ block: 'nearest' });
  showReviewCard(editor, target, state, true);
  return true;
}

// ---- Review card: who made a change, when, and Accept / Reject for that one change ----

interface OpenCard {
  editor: HTMLElement;
  marker: HTMLElement;
  element: HTMLElement;
  cleanup: () => void;
}

let openCard: OpenCard | null = null;

function closeReviewCard(returnFocus = false): void {
  if (!openCard) return;
  const { editor, element, cleanup } = openCard;
  openCard = null;
  cleanup();
  element.remove();
  if (returnFocus) editor.focus({ preventScroll: true });
}

function formatChangeTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return date.toISOString();
  }
}

function isDarkEditor(editor: HTMLElement): boolean {
  return Boolean(editor.closest('[data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark'));
}

const KIND_LABELS = {
  insert: { title: 'Insertion', verb: 'inserted' },
  delete: { title: 'Deletion', verb: 'deleted' },
  split: { title: 'New paragraph', verb: 'added a paragraph break' },
  join: { title: 'Joined paragraphs', verb: 'removed a paragraph break' },
  format: { title: 'Formatting', verb: 'changed formatting' },
  block: { title: 'Block change', verb: 'changed blocks' },
  'block-delete': { title: 'Deleted block', verb: 'deleted' },
} as const;

function isReadOnlyEditor(editor: HTMLElement): boolean {
  return editor.getAttribute('contenteditable') === 'false' || editor.getAttribute('aria-readonly') === 'true';
}

function showReviewCard(editor: HTMLElement, marker: HTMLElement, state: EditorTrackState, focusCard: boolean): void {
  closeReviewCard();
  const kind = markerKind(marker);
  if (!kind) return;

  const author = markerAuthor(marker);
  const time = formatChangeTime(marker.getAttribute('data-track-time'));
  const nested = Array.from(marker.querySelectorAll(TRACK_CHANGE_SELECTOR)) as HTMLElement[];

  const card = document.createElement('div');
  card.className = 'rte-track-card';
  if (isDarkEditor(editor)) card.classList.add('rte-track-card--dark');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', `${KIND_LABELS[kind].title} by ${author}`);

  const header = document.createElement('div');
  header.className = 'rte-track-card__meta';
  const who = document.createElement('strong');
  who.textContent = author;
  const what = document.createElement('span');
  what.textContent = `${KIND_LABELS[kind].verb}${time ? ` · ${time}` : ''}`;
  header.append(who, document.createTextNode(' '), what);
  card.appendChild(header);

  if (kind === 'format' || kind === 'block' || kind === 'block-delete') {
    const summary = document.createElement('div');
    summary.className = 'rte-track-card__text rte-track-card__text--format';
    summary.textContent = describeCommandChange(editor, marker);
    card.appendChild(summary);
    const was = kind === 'block' ? earlierText(marker) : '';
    const now = (marker.textContent || '').replace(/\u200B/g, '').trim();
    if (was && was !== now) {
      const earlier = document.createElement('div');
      earlier.className = 'rte-track-card__text rte-track-card__text--delete';
      earlier.textContent = was.length > 80 ? `${was.slice(0, 77)}…` : was;
      card.appendChild(earlier);
    }
  }

  if (kind === 'insert' || kind === 'delete') {
    const excerpt = document.createElement('div');
    excerpt.className = `rte-track-card__text rte-track-card__text--${kind}`;
    const text = (marker.textContent || '').replace(/\u200B/g, '').trim();
    const media = marker.querySelector('img, video, audio, iframe, svg, math, br');
    excerpt.textContent = text.length > 80 ? `${text.slice(0, 77)}…` : text || (media?.localName === 'br' ? '(line break)' : '(image or media)');
    card.appendChild(excerpt);
  }

  const actions = document.createElement('div');
  actions.className = 'rte-track-card__actions';
  const own = isOwnMarker(marker, state);
  const decide = (mode: 'accept' | 'reject') => {
    closeReviewCard();
    resolveOne(editor, marker, mode, state);
    editor.focus({ preventScroll: true });
  };
  const addButton = (label: string, mode: 'accept' | 'reject') => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `rte-track-card__button rte-track-card__button--${mode}`;
    button.textContent = label;
    button.addEventListener('click', () => decide(mode));
    actions.appendChild(button);
    return button;
  };
  const readOnly = isReadOnlyEditor(editor);
  if (!readOnly && mayResolve(state, marker, 'accept')) addButton('Accept', 'accept');
  if (!readOnly && mayResolve(state, marker, 'reject')) addButton(state.role === 'reviewer' && own ? 'Withdraw' : 'Reject', 'reject');
  if (actions.childNodes.length === 0) {
    const note = document.createElement('span');
    note.className = 'rte-track-card__note';
    note.textContent = readOnly ? 'This document is read-only.' : 'An editor decides this change.';
    actions.appendChild(note);
  }
  card.appendChild(actions);

  if (nested.length > 0) {
    const note = document.createElement('div');
    note.className = 'rte-track-card__note';
    const others = Array.from(new Set(nested.map(markerAuthor))).join(', ');
    note.textContent = `Contains ${nested.length === 1 ? 'a change' : `${nested.length} changes`} by ${others}: click it to decide it separately.`;
    card.appendChild(note);
  }

  const place = () => {
    const rect = marker.getBoundingClientRect();
    const width = card.offsetWidth || 260;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = rect.bottom + 6;
    const height = card.offsetHeight || 0;
    const top = below + height > window.innerHeight - 8 && rect.top - height - 6 > 8 ? rect.top - height - 6 : below;
    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
  };

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeReviewCard(true);
    }
  };
  const onPointerDown = (event: Event) => {
    const target = event.target as Node | null;
    if (target && (card.contains(target) || marker.contains(target))) return;
    closeReviewCard();
  };
  const onEditorInput = () => {
    if (!marker.isConnected) closeReviewCard();
  };
  const onScroll = () => {
    if (!marker.isConnected) closeReviewCard();
    else place();
  };

  card.addEventListener('keydown', onKeydown);
  editor.addEventListener('keydown', onKeydown);
  editor.addEventListener('input', onEditorInput);
  document.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onScroll);

  (editor.ownerDocument.body || document.body).appendChild(card);
  place();

  openCard = {
    editor,
    marker,
    element: card,
    cleanup: () => {
      editor.removeEventListener('keydown', onKeydown);
      editor.removeEventListener('input', onEditorInput);
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    },
  };

  if (focusCard) (actions.querySelector('button') as HTMLButtonElement | null)?.focus({ preventScroll: true });
}

let reviewClicksBound = false;

/** Clicking a change opens its card, whether or not tracking is on: reviewing is not editing. */
function bindReviewClicks(): void {
  if (reviewClicksBound || typeof document === 'undefined') return;
  reviewClicksBound = true;
  document.addEventListener('click', (event) => {
    const target = event.target as Node | null;
    const element = target ? getElementFromNode(target) : null;
    const marker = element?.closest(TRACK_CHANGE_SELECTOR) as HTMLElement | null;
    if (!marker) return;
    if (marker.matches('[data-track-change="block"]')) {
      // A click inside a changed block is for editing it; the bar along its start edge opens the card.
      const rect = marker.getBoundingClientRect();
      const rtl = getComputedStyle(marker).direction === 'rtl';
      const fromEdge = rtl ? rect.right - (event as MouseEvent).clientX : (event as MouseEvent).clientX - rect.left;
      if (fromEdge > 14) return;
    }
    const editor = marker.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
    if (!editor) return;
    const editorOptions = optionsFor(editor);
    if (!editorOptions) return;
    const state = ensureState(editor, editorOptions);
    if (openCard?.marker === marker) return;
    showReviewCard(editor, marker, state, false);
  });
}

// ---- Paragraph breaks ---------------------------------------------------------------------------------------------
//
// A paragraph break that was added (Enter) or removed (Backspace at the start of a paragraph, a deletion across
// paragraphs) is a change too. It is shown by an empty marker at the start of the second paragraph, drawn as a ¶:
// `split` for an added break, `join` for a removed one. It has no text, so it never shows up in the text.

function createParaMarker(kind: 'split' | 'join', state: EditorTrackState): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = 'rte-track-para';
  span.setAttribute('data-track-change', kind);
  span.setAttribute('contenteditable', 'false');
  span.setAttribute('data-track-author', state.author);
  const meta = createChangeMeta(state);
  if (meta.timestamp) span.setAttribute('data-track-time', meta.timestamp);
  return span;
}

function leadingParaMarker(block: HTMLElement, kind: 'split' | 'join'): HTMLElement | null {
  for (const child of Array.from(block.children)) {
    if (!child.matches(TRACK_PARA_SELECTOR)) break;
    if (child.getAttribute('data-track-change') === kind) return child as HTMLElement;
  }
  return null;
}

function addParaMarker(block: HTMLElement, kind: 'split' | 'join', state: EditorTrackState): HTMLSpanElement | null {
  if (leadingParaMarker(block, kind)) return null;
  const marker = createParaMarker(kind, state);
  // Joins go after splits, so a break that was added and then removed reads ¶(added) ¶(removed).
  let before: ChildNode | null = block.firstChild;
  while (before instanceof Element && before.matches(TRACK_PARA_SELECTOR)) before = before.nextSibling;
  block.insertBefore(marker, before);
  return marker;
}

/**
 * Puts the caret at the start of `block`'s content, after its paragraph-break markers. A caret right after a
 * non-editable element is moved back to the line before by Chromium, so it goes into the text that follows.
 */
function placeCaretAfterParaMarkers(block: HTMLElement): void {
  let after: ChildNode | null = block.firstChild;
  while (after instanceof Element && after.matches(TRACK_PARA_SELECTOR)) after = after.nextSibling;
  const caret = document.createRange();
  if (after && after.nodeType === Node.TEXT_NODE) {
    caret.setStart(after, 0);
  } else if (after) {
    caret.setStartBefore(after);
  } else {
    caret.setStart(block, block.childNodes.length);
  }
  caret.collapse(true);
  const selection = activeSelection();
  selection?.removeAllRanges();
  selection?.addRange(caret);
}

/** Whether `range` covers nothing but a <br> that keeps an empty line open (or ends the paragraph). */
function holdsOnlyPlaceholderBreak(range: Range): boolean {
  const content = range.cloneContents();
  if ((content.textContent || '').replace(/\u200B/g, '').length > 0) return false;
  const elements = Array.from(content.querySelectorAll('*')).filter((element) => !element.matches(TRACK_PARA_SELECTOR));
  if (elements.length === 0 || elements.some((element) => element.localName !== 'br' && isAtomic(element))) return false;
  const breaks = elements.filter((element) => element.localName === 'br');
  if (breaks.length !== 1) return false;
  // Find the live <br>: the one the range ends at or contains, and check nothing follows it in its paragraph.
  const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_ELEMENT);
  for (let node = walker.currentNode as Node | null; node; node = walker.nextNode()) {
    if (node instanceof Element && node.localName === 'br' && range.intersectsNode(node)) {
      return isPlaceholderBreak(node);
    }
  }
  return false;
}

/** Typing into an empty line: the <br> that held it open goes, as it does when the browser types. */
function dropPlaceholderBreakAfter(node: Node): void {
  let next = node.nextSibling;
  while (next && next.nodeType === Node.TEXT_NODE && (next as Text).data === '') next = next.nextSibling;
  if (next instanceof Element && next.localName === 'br' && isPlaceholderBreak(next)) {
    const block = next.parentElement;
    if (block && (block.textContent || '').replace(/\u200B/g, '').length > 0) next.remove();
  }
}

/** Whether the break between `block` and the text block after it is a change that is not decided yet. */
function breakAfterIsPending(editor: HTMLElement, block: HTMLElement): boolean {
  const next = nextTextBlock(editor, block);
  return Boolean(next && (leadingParaMarker(next, 'split') || leadingParaMarker(next, 'join')));
}

/** Takes a text block out, with the list, item or quote that held nothing else. */
function removeBlock(block: HTMLElement): void {
  let parent = block.parentElement;
  block.remove();
  while (parent && parent.childElementCount === 0 && !parent.textContent?.trim() && /^(UL|OL|LI|BLOCKQUOTE)$/.test(parent.tagName)) {
    const next = parent.parentElement;
    parent.remove();
    parent = next;
  }
}

/** Joins `block` to the text block before it (accepting a removed break, rejecting an added one). */
function joinWithPrevious(editor: HTMLElement, block: HTMLElement): boolean {
  const previous = previousTextBlock(editor, block);
  if (!previous) return false;
  // Markers for this break go: the break no longer exists.
  Array.from(block.children).forEach((child) => {
    if (child.matches(TRACK_PARA_SELECTOR)) child.remove();
  });
  joinBlocks(previous, block);
  return true;
}

/**
 * Backspace at the start of a paragraph (or Delete at the end of the one before): marks the break between the two
 * removed. Your own added break is simply taken back. Returns false when there is no paragraph to join.
 */
function trackBreakRemoval(editor: HTMLElement, state: EditorTrackState, block: HTMLElement): boolean {
  const previous = previousTextBlock(editor, block);
  if (!previous) return false;

  const ownSplit = leadingParaMarker(block, 'split');
  if (ownSplit && isOwnMarker(ownSplit, state)) {
    // The caret goes where the break was: after what the previous paragraph held.
    const boundary = lastContentNode(previous);
    joinWithPrevious(editor, block);
    if (boundary && boundary.isConnected && previous.contains(boundary)) placeCaretAfter(boundary);
    else placeCaretAfterParaMarkers(previous);
    return true;
  }

  addParaMarker(block, 'join', state);
  // As Word: the caret moves before the removed break, to the end of the previous paragraph.
  const boundary = lastContentNode(previous);
  if (boundary) placeCaretAfter(boundary);
  else placeCaretAfterParaMarkers(previous);
  return true;
}

/** A <br> left last in a paragraph after its line break went: it ends nothing, so it goes too. */
function tidyTrailingBreak(block: HTMLElement): void {
  let last = block.lastChild;
  while (last && last.nodeType === Node.TEXT_NODE && (last as Text).data === '') last = last.previousSibling;
  if (!(last instanceof Element) || last.localName !== 'br') return;
  let before = last.previousSibling;
  while (before && before.nodeType === Node.TEXT_NODE && (before as Text).data === '') before = before.previousSibling;
  if (!before || (before instanceof Element && (before.localName === 'br' || before.matches(TRACK_PARA_SELECTOR)))) return;
  last.remove();
}

/** The last child of `block` that is content: not a ¶ marker, not the <br> that holds an empty line open. */
function lastContentNode(block: HTMLElement): ChildNode | null {
  let node = block.lastChild;
  while (
    node &&
    ((node.nodeType === Node.TEXT_NODE && (node as Text).data === '') ||
      (node instanceof Element && (node.matches(TRACK_PARA_SELECTOR) || (node.localName === 'br' && isPlaceholderBreak(node)))))
  ) {
    node = node.previousSibling;
  }
  return node;
}

/** Whether nothing with content follows `node` in `block` (inside inline wrappers such as bold too). */
function endsBlock(block: HTMLElement, node: Node): boolean {
  for (let current: Node | null = node; current && current !== block; current = current.parentNode) {
    for (let next = current.nextSibling; next; next = next.nextSibling) {
      if (next.nodeType === Node.TEXT_NODE && (next as Text).data.replace(/\u200B/g, '').length > 0) return false;
      if (next instanceof Element && !next.matches(TRACK_PARA_SELECTOR) && (hasContent(next) || (next.localName === 'br' && !isPlaceholderBreak(next)))) return false;
    }
  }
  return true;
}

/** A caret right after `node`, inside text where there is text, which every browser draws where it is. */
function placeCaretAfter(node: ChildNode): void {
  const caret = document.createRange();
  const next = node.nextSibling;
  if (node.nodeType === Node.TEXT_NODE) caret.setStart(node, (node as Text).length);
  else if (next && next.nodeType === Node.TEXT_NODE) caret.setStart(next, 0);
  else caret.setStartAfter(node);
  caret.collapse(true);
  const selection = activeSelection();
  selection?.removeAllRanges();
  selection?.addRange(caret);
}

// WebKit fires beforeinput for execCommand too. While the plugin runs a native edit of its own (the browser's
// paragraph split, the editor's paste), those events are that edit's, not the user's: handled again, Enter recursed
// hundreds of times and a paste was re-typed as text with its line breaks in it.
let nativeEditDepth = 0;

function runNativeEdit<T>(fn: () => T): T {
  nativeEditDepth += 1;
  try {
    return fn();
  } finally {
    nativeEditDepth -= 1;
  }
}

/** Whether the caret is in the middle of words the user has just written, with some on both sides. */
function isInsideOwnInsertion(editor: HTMLElement, state: EditorTrackState): boolean {
  const range = getSelectionRangeInEditor(editor);
  const marker = range?.collapsed ? (getElementFromNode(range.startContainer)?.closest(TRACK_INSERT_SELECTOR) as HTMLElement | null) : null;
  if (!range || !marker || !isOwnMarker(marker, state)) return false;
  const head = document.createRange();
  head.selectNodeContents(marker);
  head.setEnd(range.startContainer, range.startOffset);
  const tail = document.createRange();
  tail.selectNodeContents(marker);
  tail.setStart(range.startContainer, range.startOffset);
  return hasContent(head.cloneContents()) && hasContent(tail.cloneContents());
}

/** Enter with tracking on: the browser splits the paragraph, then the new break is marked. */
function executeParagraphInsertion(editor: HTMLElement, inputType: string, state: EditorTrackState): boolean {
  const beforeHTML = editor.innerHTML;
  normalizeInsertMarkers(editor);
  // In the middle of the user's own words these are divided, as any others.
  const divides = isInsideOwnInsertion(editor, state);
  if (!divides) moveCaretOutsideActiveInsertMarker(editor);
  editor.focus({ preventScroll: true });

  const range = getSelectionRangeInEditor(editor);
  if (!range) return false;
  const textBlock = textBlockOf(editor, range.startContainer);
  // Table cells, captions, definition terms and preformatted text hold lines, not paragraphs: Enter there adds a
  // line break, as the browsers do, tracked like Shift+Enter.
  const lineHolder = getElementFromNode(range.startContainer)?.closest('td, th, caption, pre, figcaption, dt, dd') as HTMLElement | null;
  const linesOnly = Boolean(lineHolder && editor.contains(lineHolder) && (!textBlock || textBlock === lineHolder || !lineHolder.contains(textBlock)));
  const block = linesOnly ? lineHolder : textBlock;
  let handled = false;

  if (inputType === 'insertParagraph' && !linesOnly) {
    // The plugin splits the paragraph itself. Next to a ¶ marker the browsers' own split cannot be relied on:
    // Firefox deleted the marker and did not split, WebKit cloned it into both halves.
    if (block && block !== editor) {
      const next = splitTextBlock(block, range);
      addParaMarker(next, 'split', state);
      placeCaretAfterParaMarkers(next);
      handled = true;
    }
  } else if (divides) {
    const lineBreak = document.createElement('br');
    range.insertNode(lineBreak);
    placeCaretAfter(lineBreak);
    handled = true;
  } else if (block && block !== editor) {
    // A line break inside a paragraph is content: a <br> marked inserted.
    const marker = createInsertMarker('', state);
    marker.appendChild(document.createElement('br'));
    range.insertNode(marker);
    // At the end of a paragraph a lone <br> draws no line: one more holds the new line open.
    if (endsBlock(block, marker) && !(marker.nextSibling instanceof Element && marker.nextSibling.localName === 'br')) {
      marker.after(document.createElement('br'));
    }
    placeCaretAfter(marker);
    handled = true;
  }

  if (!handled) {
    // Text outside any paragraph: the browser makes the paragraphs, and what it changed is marked afterwards.
    runNativeEdit(() => document.execCommand(inputType === 'insertLineBreak' ? 'insertLineBreak' : 'insertParagraph', false));
    trackCommandChanges(editor, beforeHTML, state);
  }

  finalizeTrackedMutation(editor, beforeHTML);
  return true;
}

/**
 * Splits `block` at `range` as Enter does and returns the new second half. Inline wrappers (bold, links, a change
 * marker) are split with it; ¶ markers stay with the first half, the paragraph they already belonged to.
 */
function splitTextBlock(block: HTMLElement, range: Range): HTMLElement {
  if (!range.collapsed) range.deleteContents();
  const tail = document.createRange();
  tail.setStart(range.startContainer, range.startOffset);
  tail.setEnd(block, block.childNodes.length);
  const rest = tail.extractContents();

  // Enter at the end of a heading starts a paragraph, as in the browsers.
  const startsParagraph = /^h[1-6]$/.test(block.localName) && !hasContent(rest);
  const next = startsParagraph ? document.createElement('p') : (block.cloneNode(false) as HTMLElement);
  next.removeAttribute('id');
  // A changed block keeps what it was before in its first half: rejecting would put it back once for each half.
  next.removeAttribute('data-track-before');
  next.appendChild(rest);

  // ¶ markers before the caret's position at the start of the paragraph belong to it, not to the new one.
  const leading: Element[] = [];
  for (let child = next.firstChild; child instanceof Element && child.matches(TRACK_PARA_SELECTOR); child = child.nextSibling) {
    leading.push(child);
  }
  leading.reverse().forEach((marker) => block.insertBefore(marker, block.firstChild));

  removeEmptyInlines(block);
  removeEmptyInlines(next);
  // The wrappers that were split, such as the highlight of a comment, are in both halves now; the id stays with the first.
  const ids = new Set(Array.from(block.querySelectorAll('[id]'), (element) => element.id));
  next.querySelectorAll('[id]').forEach((element) => ids.has(element.id) && element.removeAttribute('id'));
  if (!hasContent(block) && !block.querySelector('br')) block.appendChild(document.createElement('br'));
  if (!hasContent(next) && !next.querySelector('br') && !next.querySelector('ul, ol')) {
    const firstList = next.querySelector(':scope > ul, :scope > ol');
    next.insertBefore(document.createElement('br'), firstList);
  }
  block.after(next);
  return next;
}

function hasContent(node: Node): boolean {
  if ((node.textContent || '').replace(/\u200B/g, '').length > 0) return true;
  const root = node as ParentNode;
  return typeof root.querySelectorAll === 'function' &&
    Array.from(root.querySelectorAll('*')).some((element) => isAtomic(element) && element.localName !== 'br');
}

/** Inline elements a split left with nothing in them (a bold run cut at its end), ¶ markers aside. */
function removeEmptyInlines(block: HTMLElement): void {
  Array.from(block.querySelectorAll('*')).reverse().forEach((element) => {
    if (element.matches(TRACK_PARA_SELECTOR) || isAtomic(element) || isBlockElement(element)) return;
    if (element.localName === 'ul' || element.localName === 'ol' || element.localName === 'li') return;
    if (element.childNodes.length === 0 || (!hasContent(element) && !element.querySelector('br'))) element.remove();
  });
}

// ---- Native insertions: paste, drop, IME composition ----------------------------------------------------------------
//
// These go through the editor's own pipelines (paste cleaning, the browser's IME), so the plugin lets them run and
// then marks what they added, found by comparing the content before and after as flat text.

/** Marks [start, end) of `flat` inserted: text and atomic elements in place, new paragraph breaks as `split`. */
function markInsertedSpan(editor: HTMLElement, flat: FlatContent, start: number, end: number, state: EditorTrackState): void {
  // Group consecutive characters of one text node.
  type Piece = { node: Text; from: number; to: number } | { atomic: HTMLElement } | { block: HTMLElement };
  const pieces: Piece[] = [];
  for (let index = start; index < end; index += 1) {
    const position = flat.positions[index];
    if (!position) continue;
    if (position.kind === 'text') {
      const last = pieces[pieces.length - 1];
      if (last && 'node' in last && last.node === position.node && last.to === position.offset) last.to += 1;
      else pieces.push({ node: position.node, from: position.offset, to: position.offset + 1 });
    } else if (position.kind === 'atomic') {
      pieces.push({ atomic: position.node });
    } else {
      pieces.push({ block: position.block });
    }
  }

  // Split from the end of each text node first, so earlier offsets stay valid.
  pieces.reverse().forEach((piece) => {
    if ('block' in piece) {
      addParaMarker(piece.block, 'split', state);
      // Enter in a suggestion: the browser splits it too, and the new half holds only the <br> that keeps the line open.
      piece.block.querySelectorAll(TRACK_INSERT_SELECTOR).forEach((marker) => {
        const only = marker.childNodes.length === 1 ? marker.firstChild : null;
        if (only instanceof Element && only.localName === 'br' && isPlaceholderBreak(only)) marker.replaceWith(only);
      });
      return;
    }
    let target: Node;
    if ('atomic' in piece) {
      target = piece.atomic;
    } else {
      let text = piece.node;
      if (piece.to < text.length) text.splitText(piece.to);
      if (piece.from > 0) text = text.splitText(piece.from);
      target = text;
    }
    const inside = getElementFromNode(target.parentNode)?.closest(INLINE_CHANGE_SELECTOR);
    if (inside && inside.matches(TRACK_INSERT_SELECTOR)) return; // Already a suggestion.
    const marker = createInsertMarker('', state);
    target.parentNode!.insertBefore(marker, target);
    marker.appendChild(target);
  });

  // A pasted run nests markers in the formatting the clipboard brought (a styled span holding text, a bold run):
  // lifting and merging in turn make it one change.
  for (let pass = 0; pass < 4; pass += 1) {
    const before = editor.innerHTML;
    liftInsertMarkers(editor);
    mergeInsertMarkers(editor);
    if (editor.innerHTML === before) break;
  }
  normalizeInsertMarkers(editor);
}

/**
 * An insertion that is all of an inline element's content (pasted <b>bold</b>) wraps the element instead, so the
 * pasted run reads as one change rather than one per formatting run.
 */
function liftInsertMarkers(editor: HTMLElement): void {
  Array.from(editor.querySelectorAll(TRACK_INSERT_SELECTOR)).forEach((marker) => {
    let parent = marker.parentElement;
    while (
      parent &&
      parent !== editor &&
      !isBlockElement(parent) &&
      !parent.matches(INLINE_CHANGE_SELECTOR) &&
      Array.from(parent.childNodes).every((child) => child === marker || (child.nodeType === Node.TEXT_NODE && (child as Text).length === 0))
    ) {
      const author = markerAuthor(marker);
      parent.replaceWith(marker);
      while (marker.firstChild) parent.appendChild(marker.firstChild);
      marker.appendChild(parent);
      if (markerAuthor(marker) !== author) break;
      parent = marker.parentElement;
    }
  });
}

/** Joins directly neighbouring insertions by the same author into one. */
function mergeInsertMarkers(editor: HTMLElement): void {
  Array.from(editor.querySelectorAll(TRACK_INSERT_SELECTOR)).forEach((marker) => {
    if (!marker.isConnected) return;
    let next = marker.nextSibling;
    while (next && next.nodeType === Node.TEXT_NODE && (next as Text).length === 0) next = next.nextSibling;
    while (next instanceof HTMLElement && next.matches(TRACK_INSERT_SELECTOR) && markerAuthor(next) === markerAuthor(marker)) {
      while (next.firstChild) marker.appendChild(next.firstChild);
      const after: ChildNode | null = next.nextSibling;
      next.remove();
      next = after;
    }
  });
  editor.normalize();
}

function caretFlatIndex(editor: HTMLElement, flat: FlatContent): number | null {
  const range = getSelectionRangeInEditor(editor);
  if (!range) return null;
  return flatIndexOf(editor, flat, range.endContainer, range.endOffset);
}

const skipUi = (element: Element) => element.classList.contains('rte-track-card');

/** Marks what changed in `editor` since `before` as inserted, when the change was a pure insertion. */
function markNativeInsertion(editor: HTMLElement, before: string, state: EditorTrackState): boolean {
  const flat = flattenContent(editor, skipUi);
  const span = insertedSpan(before, flat.text, caretFlatIndex(editor, flat));
  if (!span) return false;
  const selection = activeSelection();
  const saved = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;
  markInsertedSpan(editor, flat, span[0], span[1], state);
  // Keep the caret at the end of what was inserted, outside the new marker.
  const after = flattenContent(editor, skipUi);
  const end = after.positions[span[1] - 1];
  if (end && selection) {
    const caret = document.createRange();
    const node = end.kind === 'text' ? end.node : end.kind === 'atomic' ? end.node : null;
    const marker = node ? getElementFromNode(node.nodeType === Node.TEXT_NODE ? node.parentNode : node)?.closest(TRACK_INSERT_SELECTOR) : null;
    if (marker) caret.setStartAfter(marker);
    else if (end.kind === 'text') caret.setStart(end.node, end.offset + 1);
    else if (saved) caret.setStart(saved.endContainer, saved.endOffset);
    caret.collapse(true);
    selection.removeAllRanges();
    selection.addRange(caret);
    // The browser put the caret at the start of a new paragraph, which now begins with its ¶: the next word goes after it.
    const block = caret.startContainer;
    if (block instanceof HTMLElement && isParaMarker(block.childNodes[caret.startOffset])) {
      if (isParaMarker(block.firstChild)) placeCaretAfterParaMarkers(block);
      else {
        // A phone keyboard put the word in front of the ¶, which belongs at the start of its paragraph.
        const typed = block.childNodes[caret.startOffset - 1];
        block.prepend(...Array.from(block.children).filter(isParaMarker));
        if (typed instanceof HTMLElement) dropPlaceholderBreakAfter(typed);
        placeCaretAfter(typed);
      }
    }
  }
  return true;
}

let suppressedHistory = 0;

/** Runs `fn` with the history recorder silenced, so one change that several handlers report is one Undo step. */
function withHistorySuppressed(fn: () => void): void {
  const host = window as any;
  const wrap = (name: string) => {
    const original = host[name];
    if (typeof original !== 'function') return () => {};
    const wrapper = (command: string, ...args: unknown[]) => {
      if (command === 'recordDomTransaction' && suppressedHistory > 0) return false;
      return original(command, ...args);
    };
    host[name] = wrapper;
    return () => {
      if (host[name] === wrapper) host[name] = original;
    };
  };
  suppressedHistory += 1;
  const restoreA = wrap('execEditorCommand');
  const restoreB = host.executeEditorCommand && host.executeEditorCommand !== host.execEditorCommand ? wrap('executeEditorCommand') : () => {};
  try {
    fn();
  } finally {
    suppressedHistory -= 1;
    restoreA();
    restoreB();
  }
}

const TRACKED_PASTE = Symbol.for('editora.trackChanges.paste');

/** Copies what a paste or drop carries into a DataTransfer that a synthetic paste event can take. */
function copyTransfer(source: DataTransfer | null): DataTransfer | null {
  if (!source || typeof DataTransfer === 'undefined') return null;
  const copy = new DataTransfer();
  for (const type of ['text/html', 'text/plain', 'text/uri-list', 'text/rtf']) {
    const value = source.getData(type);
    if (value) copy.setData(type, value);
  }
  Array.from(source.files || []).forEach((file) => {
    try {
      copy.items.add(file);
    } catch {
      // Some browsers do not let a script add files; the text still goes in.
    }
  });
  return copy;
}

/**
 * Tells, once the paste is in, whether it is more than text and paragraphs: a table, a picture on its own, or a list or
 * heading in the place of the empty line the caret was on. Marks on the text cannot take those back: they are tracked as
 * blocks, with what was there before.
 */
function watchForNewKinds(editor: HTMLElement): () => boolean {
  const count = () => editor.querySelectorAll('table, figure, hr').length;
  const had = count();
  const caret = getSelectionRangeInEditor(editor);
  const line = caret && textBlockOf(editor, caret.startContainer);
  const blank = line && !hasTextOfItsOwn(line) && !line.querySelector(TRACK_CHANGE_SELECTOR) ? line : null;
  const nothing = !editor.firstElementChild && !editor.textContent?.trim();
  const { parentElement: parent, previousSibling: previous } = blank ?? { parentElement: null, previousSibling: null };
  return () => {
    if (count() > had) return true;
    const now = previous ? previous.nextSibling : (parent ?? (nothing ? editor : null))?.firstChild;
    return (!!blank || nothing) && now instanceof HTMLElement && now.localName !== (blank?.localName ?? 'p');
  };
}

/**
 * Pastes `data` at the selection through the editor's own paste handling (paste cleaning, sanitizing), then marks
 * what it added as inserted. A selection is marked deleted first. One Undo takes the whole paste back.
 */
function trackedPaste(editor: HTMLElement, state: EditorTrackState, data: DataTransfer, target: EventTarget): void {
  const beforeHTML = editor.innerHTML;
  withHistorySuppressed(() => {
    const range = getSelectionRangeInEditor(editor);
    if (range && !range.collapsed) {
      const point = trackDeleteRange(editor, range.cloneRange(), state);
      if (point) {
        const selection = activeSelection();
        selection?.removeAllRanges();
        selection?.addRange(point);
      }
    }
    moveCaretOutsideActiveInsertMarker(editor);
    const before = flattenContent(editor, skipUi).text;
    const htmlBeforePaste = editor.innerHTML;
    const newKind = watchForNewKinds(editor);

    let event: Event;
    try {
      event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
    } catch {
      event = new Event('paste', { bubbles: true, cancelable: true });
    }
    // Firefox gives a script-made paste event a protected copy of the data that reads as empty: hand over ours.
    try {
      Object.defineProperty(event, 'clipboardData', { value: data, configurable: true });
    } catch {
      // A browser that will not let it be replaced passed `data` through the constructor.
    }
    (event as any)[TRACKED_PASTE] = true;
    const node = target instanceof Node && editor.contains(target) ? target : editor;
    runNativeEdit(() => node.dispatchEvent(event));

    if (editor.innerHTML === htmlBeforePaste) {
      // No handler pasted it (a bare editor): insert the text ourselves.
      const text = data.getData('text/plain');
      if (text) handleInsertText(editor, state, text);
      return;
    }
    if (!newKind() || !trackCommandChanges(editor, htmlBeforePaste, state)) markNativeInsertion(editor, before, state);
  });
  finalizeTrackedMutation(editor, beforeHTML);
}

let pasteCaptureBound = false;

/**
 * With suggesting off, what is written in or right behind a suggestion is no part of it: the browser puts it in there,
 * and in the lines after it, so that accepting a deletion would take the new words along.
 */
function keepTypedTextOut(editor: HTMLElement, typed: string, before: { node: Node; data: string } | null): void {
  const caret = getSelectionRangeInEditor(editor);
  const text = caret?.collapsed ? caret.startContainer : null;
  const marker = text?.parentElement?.closest<HTMLElement>(`${TRACK_INSERT_SELECTOR}, ${TRACK_DELETE_SELECTOR}`);
  if (!caret || !(text instanceof Text) || !marker || !editor.contains(marker)) return;

  const end = caret.startOffset;
  let start = end - typed.length;
  let old = '';
  if (before && before.node === text) {
    // A phone keyboard takes up the word before the caret and writes it again.
    const kept = before.data.length - (text.length - end);
    const same = [...before.data].findIndex((letter, i) => i >= end || letter !== text.data[i]);
    start = same < 0 ? before.data.length : same;
    old = before.data.slice(start, Math.max(start, kept));
  }
  if (start < 0 || start >= end) return;

  const words = document.createTextNode(text.data.slice(start, end));
  text.replaceData(start, end - start, old);
  const rest = document.createRange();
  rest.setStart(text, start + old.length);
  rest.setEnd(marker, marker.childNodes.length);
  if (rest.toString()) {
    const second = marker.cloneNode(false) as HTMLElement;
    second.appendChild(rest.extractContents());
    marker.after(second);
  }
  marker.after(words);
  if (!marker.textContent && !marker.querySelector('img, br')) marker.remove();
  setCaretAtOffset(editor, words, words.length);
}

let typingOutsideBound = false;

export function bindTypingOutside(): void {
  if (typingOutsideBound || typeof window === 'undefined') return;
  typingOutsideBound = true;
  let before: { node: Node; data: string } | null = null;
  const untracked = (event: Event) => {
    const editor = nativeEditDepth ? null : resolveEditorForEventTarget(event.target);
    return editor && editor.getAttribute('data-track-changes') !== 'true' ? editor : null;
  };
  window.addEventListener(
    'compositionstart',
    (event) => {
      const editor = untracked(event);
      const node = editor && getSelectionRangeInEditor(editor)?.startContainer;
      before = node instanceof Text ? { node, data: node.data } : null;
    },
    true,
  );
  window.addEventListener(
    'compositionend',
    (event) => {
      const editor = untracked(event);
      if (editor) keepTypedTextOut(editor, event.data || '', before);
      before = null;
    },
    true,
  );
  window.addEventListener(
    'input',
    (event) => {
      const { inputType, data, isComposing } = event as InputEvent;
      const editor = inputType === 'insertText' && data && !isComposing ? untracked(event) : null;
      if (editor) keepTypedTextOut(editor, data!, null);
    },
    true,
  );
}

/** Takes a paste into a tracked editor before anything else sees it, and runs it again as a tracked paste. */
function bindPasteCapture(): void {
  if (pasteCaptureBound || typeof window === 'undefined') return;
  pasteCaptureBound = true;
  window.addEventListener(
    'paste',
    (event) => {
      if ((event as any)[TRACKED_PASTE]) return;
      const editor = resolveEditorForEventTarget(event.target) || resolveEditorForEventTarget(activeSelection()?.anchorNode ?? null);
      if (!editor) return;
      const state = editorStates.get(editor);
      if (!state?.enabled || editor.getAttribute('data-track-changes') !== 'true') return;
      const data = copyTransfer((event as ClipboardEvent).clipboardData);
      if (!data) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      lastActiveEditor = editor;
      trackedPaste(editor, state, data, event.target as EventTarget);
    },
    true,
  );
}

/** Puts the selection on the range a beforeinput event targets (a drop point, a word autocorrect replaces). */
function selectTargetRange(editor: HTMLElement, event: InputEvent): boolean {
  const ranges = typeof event.getTargetRanges === 'function' ? event.getTargetRanges() : [];
  const target = ranges[0];
  if (!target) return Boolean(getSelectionRangeInEditor(editor));
  const range = document.createRange();
  try {
    range.setStart(target.startContainer, target.startOffset);
    range.setEnd(target.endContainer, target.endOffset);
  } catch {
    return false;
  }
  if (!editor.contains(range.commonAncestorContainer)) return false;
  const selection = activeSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  return true;
}

// IME composition (Chinese, Japanese, Korean, dictation, every word typed on an Android keyboard) cannot be cancelled:
// the browser writes the composed text itself. The plugin lets it run, and marks what it changed when it ends. Until then
// it leaves the document alone: a phone keyboard starts a composition on the word the caret touches, with that word
// selected, whether or not the user goes on to change it, and drops letters when the text moves under it.
interface Composition {
  before: string;
  beforeHTML: string;
  /** The line it is in, and what was in that. */
  line: Element | null;
  lineHTML: string;
}
const compositions = new WeakMap<HTMLElement, Composition>();
const COMPOSED_LINE = 'p, h1, h2, h3, h4, h5, h6, pre, li, td, th, dt, dd, figcaption, blockquote, div';

function lineOfCaret(editor: HTMLElement): Element | null {
  const range = getSelectionRangeInEditor(editor);
  const line = range && getElementFromNode(range.startContainer)?.closest(COMPOSED_LINE);
  return line && line !== editor && editor.contains(line) ? line : null;
}

/** What someone else changes while a word is composed belongs to the text before it, or it would count as this user's. */
function takeInOthers(editor: HTMLElement): void {
  const pending = compositions.get(editor);
  if (!pending) return;
  const { line, lineHTML } = pending;
  const before = editor.cloneNode(true) as HTMLElement;
  if (line && editor.contains(line)) {
    const path: number[] = [];
    for (let node: Element = line; node !== editor; node = node.parentElement!) path.unshift([...node.parentElement!.children].indexOf(node));
    path.reduce<Element>((element, index) => element.children[index], before).innerHTML = lineHTML;
  }
  pending.before = flattenContent(before, skipUi).text;
  pending.beforeHTML = before.innerHTML;
}

/** The collaboration plugin says before it writes what others did, and sends an `input` event after. */
function expectOthers(editor: HTMLElement, event: Event): void {
  if ((event as CustomEvent<{ kind?: string } | null>).detail?.kind !== 'collaborator' || !compositions.has(editor)) return;
  editor.addEventListener('input', () => takeInOthers(editor), { once: true });
}

/** Back to before the word. The rest of the document is left alone where it can be: others may be writing in it. */
function restoreComposed(editor: HTMLElement, { beforeHTML, line, lineHTML }: Composition): void {
  if (line && editor.contains(line)) line.innerHTML = lineHTML;
  if (editor.innerHTML !== beforeHTML) editor.innerHTML = beforeHTML;
}

function handleCompositionStart(editor: HTMLElement, state: EditorTrackState): void {
  // The user's own insertion takes the new text as it is.
  const range = getSelectionRangeInEditor(editor);
  if (!range || !ownInsertionAt(range.startContainer, state)) moveCaretOutsideActiveInsertMarker(editor);
  // The next word can begin before the last one was dealt with: the two are tracked together.
  const pending = compositions.get(editor);
  const line = pending ? null : lineOfCaret(editor);
  compositions.set(editor, pending ? { ...pending } : { before: flattenContent(editor, skipUi).text, beforeHTML: editor.innerHTML, line, lineHTML: line?.innerHTML ?? '' });
}

function handleCompositionEnd(editor: HTMLElement, state: EditorTrackState): void {
  const pending = compositions.get(editor);
  if (!pending) return;
  // Safari finishes the composition (deleteCompositionText, insertFromComposition) right after compositionend.
  window.setTimeout(() => {
    if (compositions.get(editor) !== pending) return;
    compositions.delete(editor);
    if (!editor.isConnected) return;
    const flat = flattenContent(editor, skipUi);
    if (flat.text === pending.before) return;
    const change = replacedSpan(pending.before, flat.text, caretFlatIndex(editor, flat));
    if (isWithinOwnInsertion(flat, change, pending.beforeHTML, state)) {
      finalizeTrackedMutation(editor, pending.beforeHTML, { composed: true });
    } else if (change.end > change.start || isInDeletion(flat, change.start)) {
      trackReplacement(editor, pending, change, state);
    } else {
      markNativeInsertion(editor, pending.before, state);
      finalizeTrackedMutation(editor, pending.beforeHTML, { composed: true });
    }
  }, 0);
}

/** Leaves out the word that is being composed, for an editor that is about to show another document. */
export function forgetComposition(editor: HTMLElement): void {
  compositions.delete(editor);
}

function ownInsertionAt(node: Node, state: EditorTrackState): Element | null {
  const marker = getElementFromNode(node)?.closest(INLINE_CHANGE_SELECTOR);
  return marker?.matches(TRACK_INSERT_SELECTOR) && isOwnMarker(marker, state) ? marker : null;
}

/** True when a composition only changed text the user had already added: that is still the same insertion. */
function isWithinOwnInsertion(after: FlatContent, change: ReplacedSpan, beforeHTML: string, state: EditorTrackState): boolean {
  const own = ({ positions }: FlatContent, start: number, end: number) =>
    positions.slice(start, end).every((position) => position.kind === 'text' && ownInsertionAt(position.node, state));
  if (!own(after, change.start, change.start + change.text.length)) return false;
  if (change.end === change.start) return true;
  const earlier = document.createElement('div');
  earlier.innerHTML = beforeHTML;
  return own(flattenContent(earlier, skipUi), change.start, change.end);
}

/** The deletion the character at `index` is in: text composed there was added to text that is going away. */
function isInDeletion(flat: FlatContent, index: number): boolean {
  const position = flat.positions[index];
  return position?.kind === 'text' && Boolean(getElementFromNode(position.node)?.closest(TRACK_DELETE_SELECTOR));
}

/** Return, for all that go by the key: a checklist makes its own item. */
function pressEnter(editor: HTMLElement): void {
  const init = { bubbles: true, cancelable: true };
  if (!editor.dispatchEvent(new KeyboardEvent('keydown', { ...init, key: 'Enter' }))) return;
  if (editor.dispatchEvent(new InputEvent('beforeinput', { ...init, inputType: 'insertParagraph' }))) document.execCommand('insertParagraph');
}

/** Puts the text a composition replaced back, and makes the same change again as a deletion and an insertion. */
function trackReplacement(editor: HTMLElement, composition: Composition, change: ReplacedSpan, state: EditorTrackState): void {
  // A phone keyboard sends the word and the Return after it as one text.
  const [text, ...lines] = change.text.split('\n');
  const { beforeHTML } = composition;
  withHistorySuppressed(() => {
    restoreComposed(editor, composition);
    const flat = flattenContent(editor, skipUi);
    // Nothing taken out: right after the character before it.
    const replaced = change.end > change.start ? flatRange(flat, change.start, change.end) : flatRange(flat, change.start - 1, change.start);
    if (change.end === change.start) replaced.collapse(false);
    const select = (range: Range) => {
      const selection = activeSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    };
    select(replaced);
    if (text) {
      handleInsertText(editor, state, text);
      return;
    }
    const point = trackDeleteRange(editor, replaced.cloneRange(), state);
    if (lines.length) {
      const last = flattenContent(editor, skipUi).positions[change.end - 1];
      const deleted = last?.kind === 'text' ? getElementFromNode(last.node)?.closest(TRACK_DELETE_SELECTOR) : null;
      if (deleted) {
        const caret = document.createRange();
        caret.setStartAfter(deleted);
        select(caret);
      }
      return;
    }
    // In front of the deleted text, so the next Backspace takes what is before it.
    const after = flattenContent(editor, skipUi);
    const first = after.positions[change.start];
    const marker = first?.kind === 'text' && first.offset === 0 ? getElementFromNode(first.node)?.closest(TRACK_DELETE_SELECTOR) : null;
    if (marker && marker.textContent?.startsWith((first as { node: Text }).node.data)) {
      const caret = document.createRange();
      caret.setStartBefore(marker);
      select(caret);
    } else if (first?.kind === 'text') {
      const caret = document.createRange();
      caret.setStart(first.node, first.offset);
      select(caret);
    } else if (point) {
      select(point);
    }
  });
  normalizeInsertMarkers(editor);
  normalizeDeleteMarkers(editor);
  finalizeTrackedMutation(editor, beforeHTML, { composed: true });
  lines.forEach((line) => {
    pressEnter(editor);
    if (line) handleInsertText(editor, state, line);
  });
}

function resolveEditorForEventTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Node)) return null;

  const element = target.nodeType === Node.ELEMENT_NODE
    ? (target as HTMLElement)
    : target.parentElement;

  return (element?.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null) || null;
}

function bindAutoEnableHandlers(): void {
  if (autoEnableHandlersBound || typeof document === 'undefined') return;

  autoEnableHandlersBound = true;

  document.addEventListener(
    'focusin',
    (event) => {
      const editor = resolveEditorForEventTarget(event.target);
      if (!editor) return;
      const editorOptions = optionsFor(editor);
      if (!editorOptions?.enabledByDefault && editorOptions?.role !== 'reviewer') return;

      lastActiveEditor = editor;
      const state = ensureState(editor, editorOptions);
      if (state.enabled) {
        attachEditorTracking(editor, state);
        updateEditorTrackingClass(editor, true);
        setCommandButtonActiveState(editor, 'toggleTrackChanges', true);
      } else {
        normalizeInsertMarkers(editor);
      }
    },
    true,
  );
}

function handleBeforeInputFactory(editor: HTMLElement, state: EditorTrackState) {
  return (event: InputEvent): void => {
    if (!state.enabled || editor.getAttribute('data-track-changes') !== 'true') return;
    if (nativeEditDepth > 0) return;

    lastActiveEditor = editor;

    const inputType = event.inputType || '';
    // IME composition cannot be cancelled: it is tracked from compositionstart to compositionend instead.
    if (
      event.isComposing ||
      compositions.has(editor) ||
      inputType === 'insertCompositionText' ||
      inputType === 'deleteCompositionText' ||
      inputType === 'insertFromComposition'
    ) {
      return;
    }

    if (inputType === 'insertParagraph' || inputType === 'insertLineBreak') {
      const lineBreak = inputType === 'insertLineBreak' || shiftEnterPressed.has(editor);
      shiftEnterPressed.delete(editor);
      if (!lineBreak && shouldAllowNativeListExit(editor, inputType)) {
        return;
      }
      event.preventDefault();
      const range = getSelectionRangeInEditor(editor);
      if (range && !range.collapsed) handleDeleteInput(editor, state, 'deleteContentBackward');
      executeParagraphInsertion(editor, lineBreak ? 'insertLineBreak' : 'insertParagraph', state);
      return;
    }

    if (inputType.startsWith('delete')) {
      event.preventDefault();
      handleDeleteInput(editor, state, inputType);
      return;
    }

    if (inputType === 'insertText') {
      const text = event.data || '';
      if (!text) return;
      event.preventDefault();
      handleInsertText(editor, state, text, true);
      return;
    }

    // Spelling suggestions and autocorrect replace a word; Safari's kill-ring yank inserts text.
    if (inputType === 'insertReplacementText' || inputType === 'insertFromYank') {
      const text = event.data ?? event.dataTransfer?.getData('text/plain') ?? '';
      if (!text) return;
      event.preventDefault();
      if (!selectTargetRange(editor, event)) return;
      handleInsertText(editor, state, text);
      return;
    }

    // A drop (from inside the editor or another app) goes through the editor's paste handling at the drop point.
    if (inputType === 'insertFromDrop' || inputType === 'insertFromPaste' || inputType === 'insertFromPasteAsQuotation') {
      const data = copyTransfer(event.dataTransfer);
      if (!data) return;
      event.preventDefault();
      selectTargetRange(editor, event);
      trackedPaste(editor, state, data, editor);
    }
  };
}

// WebKit reports Shift+Enter as insertParagraph: the key itself says a line break was meant.
const shiftEnterPressed = new WeakSet<HTMLElement>();

function handleKeydownFactory(editor: HTMLElement, state: EditorTrackState) {
  return (event: KeyboardEvent): void => {
    const shift = shiftHeld(event);
    if (event.key === 'Enter' && shift && !event.isComposing) shiftEnterPressed.add(editor);
    else shiftEnterPressed.delete(editor);
    if (!state.enabled || editor.getAttribute('data-track-changes') !== 'true') return;
    if (event.key !== 'Enter') return;
    if (supportsBeforeInputEvent) return;

    const inputType = shift ? 'insertLineBreak' : 'insertParagraph';
    if (shouldAllowNativeListExit(editor, inputType)) return;

    lastActiveEditor = editor;
    event.preventDefault();
    event.stopPropagation();
    executeParagraphInsertion(editor, inputType, state);
  };
}

function handleCutFactory(editor: HTMLElement, state: EditorTrackState) {
  return (event: ClipboardEvent): void => {
    if (!state.enabled || editor.getAttribute('data-track-changes') !== 'true') return;

    const range = getSelectionRangeInEditor(editor);
    if (!range || range.collapsed) return;

    const plainText = range.toString();
    if (event.clipboardData) {
      event.clipboardData.setData('text/plain', plainText);
      event.preventDefault();
    }

    lastActiveEditor = editor;
    handleDeleteInput(editor, state, 'deleteByCut');
  };
}

function attachEditorTracking(editor: HTMLElement, state: EditorTrackState): void {
  if (editorHandlers.has(editor)) return;
  normalizeInsertMarkers(editor);

  const handlers: EditorTrackHandlers = {
    beforeInput: handleBeforeInputFactory(editor, state),
    keydown: handleKeydownFactory(editor, state),
    compositionStart: () => {
      if (state.enabled) handleCompositionStart(editor, state);
    },
    others: (event) => expectOthers(editor, event),
    compositionEnd: () => {
      if (state.enabled) handleCompositionEnd(editor, state);
    },
    cut: handleCutFactory(editor, state),
  };

  editor.addEventListener('beforeinput', handlers.beforeInput as EventListener);
  editor.addEventListener('keydown', handlers.keydown as EventListener);
  editor.addEventListener('compositionstart', handlers.compositionStart);
  editor.addEventListener('compositionend', handlers.compositionEnd);
  editor.addEventListener('provenance:expect', handlers.others);
  editor.addEventListener('cut', handlers.cut as EventListener);

  editorHandlers.set(editor, handlers);
  trackedEditors.add(editor);
}

function detachEditorTracking(editor: HTMLElement): void {
  const handlers = editorHandlers.get(editor);
  if (!handlers) return;

  editor.removeEventListener('beforeinput', handlers.beforeInput as EventListener);
  editor.removeEventListener('keydown', handlers.keydown as EventListener);
  editor.removeEventListener('compositionstart', handlers.compositionStart);
  editor.removeEventListener('compositionend', handlers.compositionEnd);
  editor.removeEventListener('provenance:expect', handlers.others);
  editor.removeEventListener('cut', handlers.cut as EventListener);
  compositions.delete(editor);

  editorHandlers.delete(editor);
  trackedEditors.delete(editor);
}

function ensureStylesInjected(): void {
  if (stylesInjected || typeof document === 'undefined') return;
  stylesInjected = true;

  const style = createStyleElement();
  style.id = 'rte-track-changes-styles';
  style.textContent = `
    .rte-track-insert[data-track-change="insert"] {
      background: rgba(22, 163, 74, 0.2);
      color: inherit;
      text-decoration: underline;
      text-decoration-color: #16a34a;
      text-decoration-thickness: 2px;
      border-radius: 2px;
      padding: 0 1px;
      white-space: pre-wrap;
    }

    .rte-track-delete[data-track-change="delete"] {
      background: rgba(220, 38, 38, 0.16);
      color: inherit;
      text-decoration: line-through;
      text-decoration-color: #dc2626;
      text-decoration-thickness: 2px;
      border-radius: 2px;
      padding: 0 1px;
      white-space: pre-wrap;
      cursor: pointer;
    }

    .editora-theme-dark .rte-track-insert[data-track-change="insert"],
    .rte-theme-dark .rte-track-insert[data-track-change="insert"] {
      background: rgba(74, 222, 128, 0.2);
      text-decoration-color: #4ade80;
    }

    .editora-theme-dark .rte-track-delete[data-track-change="delete"],
    .rte-theme-dark .rte-track-delete[data-track-change="delete"] {
      background: rgba(248, 113, 113, 0.18);
      text-decoration-color: #f87171;
    }

    .rte-content[data-track-changes="true"],
    .editora-content[data-track-changes="true"] {
      caret-color: currentColor;
    }

    .rte-track-insert[data-track-change="insert"],
    .rte-track-delete[data-track-change="delete"] {
      cursor: pointer;
    }

    .rte-track-para[data-track-change] {
      display: inline-block;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      font-weight: 600;
      line-height: 1;
      padding: 0 2px;
      margin-right: 2px;
      border-radius: 2px;
    }
    .rte-track-para[data-track-change]::before { content: "\\00B6"; }
    .rte-track-para[data-track-change="split"] { color: #15803d; background: rgba(22, 163, 74, 0.14); }
    .rte-track-para[data-track-change="join"] { color: #b91c1c; background: rgba(220, 38, 38, 0.12); text-decoration: line-through; }
    :is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark) .rte-track-para[data-track-change="split"] { color: #4ade80; }
    :is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark) .rte-track-para[data-track-change="join"] { color: #f87171; }
    .rte-track-format[data-track-change="format"] {
      background: rgba(124, 58, 237, 0.1);
      border-bottom: 2px dotted #7c3aed;
      cursor: pointer;
    }
    .rte-track-block[data-track-change] { --rte-track-bar: #7c3aed; box-shadow: inset 3px 0 0 var(--rte-track-bar); }
    [dir="rtl"] .rte-track-block[data-track-change], .rte-track-block[data-track-change][dir="rtl"] { box-shadow: inset -3px 0 0 var(--rte-track-bar); }
    .rte-track-block--insert[data-track-change] { --rte-track-bar: #16a34a; }
    .rte-track-block--delete[data-track-change] {
      --rte-track-bar: #dc2626;
      opacity: 0.65;
      text-decoration: line-through;
      text-decoration-color: #dc2626;
      background: rgba(220, 38, 38, 0.06);
    }
    :is(p, h1, h2, h3, h4, h5, h6, div, pre, figure, blockquote).rte-track-block[data-track-change] { padding-inline-start: 8px; }
    tr.rte-track-block[data-track-change] { box-shadow: none; }
    tr.rte-track-block[data-track-change] > :is(td, th) { box-shadow: inset 0 0 0 9999px rgba(124, 58, 237, 0.08); }
    tr.rte-track-block--insert[data-track-change] > :is(td, th) { box-shadow: inset 0 0 0 9999px rgba(22, 163, 74, 0.1); }
    tr.rte-track-block--delete[data-track-change] > :is(td, th) { box-shadow: inset 0 0 0 9999px rgba(220, 38, 38, 0.08); }
    span.rte-track-block[data-track-change] { box-shadow: none; background: rgba(124, 58, 237, 0.1); }
    :is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark) .rte-track-format[data-track-change="format"] {
      background: rgba(167, 139, 250, 0.16);
      border-bottom-color: #a78bfa;
    }
    :is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark) .rte-track-block[data-track-change] { --rte-track-bar: #a78bfa; }
    :is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark) .rte-track-block--insert[data-track-change] { --rte-track-bar: #4ade80; }
    :is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark) .rte-track-block--delete[data-track-change] { --rte-track-bar: #f87171; }

    .rte-track-card {
      position: fixed;
      z-index: 10050;
      width: max-content;
      min-width: 200px;
      max-width: min(320px, calc(100vw - 16px));
      box-sizing: border-box;
      padding: 10px 12px;
      border: 1px solid #d4d4d8;
      border-radius: 8px;
      background: #ffffff;
      color: #18181b;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
      font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
    }
    .rte-track-card__meta { color: #52525b; }
    .rte-track-card__meta strong { color: #18181b; font-weight: 600; }
    .rte-track-card__text {
      margin: 6px 0 8px;
      padding: 4px 6px;
      border-radius: 4px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .rte-track-card__text--insert { background: rgba(22, 163, 74, 0.12); }
    .rte-track-card__text--delete { background: rgba(220, 38, 38, 0.1); text-decoration: line-through; }
    .rte-track-card__actions { display: flex; gap: 6px; align-items: center; }
    .rte-track-card__button {
      appearance: none;
      padding: 4px 12px;
      border: 1px solid #d4d4d8;
      border-radius: 6px;
      background: #ffffff;
      color: #18181b;
      font: inherit;
      font-weight: 500;
      cursor: pointer;
    }
    .rte-track-card__button:hover { background: #f4f4f5; }
    .rte-track-card__button:focus-visible { outline: 2px solid var(--rte-color-primary, #2563eb); outline-offset: 2px; }
    .rte-track-card__button--accept { border-color: #15803d; background: #15803d; color: #ffffff; }
    .rte-track-card__button--accept:hover { background: #166534; }
    .rte-track-card__note { margin-top: 6px; color: #52525b; font-size: 12px; }
    .rte-track-card__actions .rte-track-card__note { margin-top: 0; }

    .rte-track-card--dark { border-color: #3f3f46; background: #18181b; color: #fafafa; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5); }
    .rte-track-card--dark .rte-track-card__meta,
    .rte-track-card--dark .rte-track-card__note { color: #a1a1aa; }
    .rte-track-card--dark .rte-track-card__meta strong { color: #fafafa; }
    .rte-track-card--dark .rte-track-card__text--insert { background: rgba(74, 222, 128, 0.16); }
    .rte-track-card--dark .rte-track-card__text--delete { background: rgba(248, 113, 113, 0.16); }
    .rte-track-card--dark .rte-track-card__button { border-color: #3f3f46; background: #27272a; color: #fafafa; }
    .rte-track-card--dark .rte-track-card__button:hover { background: #3f3f46; }
    .rte-track-card--dark .rte-track-card__button--accept { border-color: #15803d; background: #15803d; color: #ffffff; }
    .rte-track-card--dark .rte-track-card__button:focus-visible { outline-color: #60a5fa; }

  `;

  document.head.appendChild(style);
}

export const TrackChangesPlugin = (options: TrackChangesPluginOptions = {}): Plugin => {
  ensureStylesInjected();
  bindSelectionTracking();
  defaultPluginOptions = { ...defaultPluginOptions, ...options };
  bindAutoEnableHandlers();
  bindReviewClicks();
  bindPasteCapture();
  bindTypingOutside();
  bindTransactionFilter();
  const startsTracking = (value?: TrackChangesPluginOptions | null) =>
    Boolean(value?.enabledByDefault) || value?.role === 'reviewer';

  if (startsTracking(defaultPluginOptions) && typeof document !== 'undefined') {
    const schedule = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb: FrameRequestCallback) => window.setTimeout(cb, 0);

    schedule(() => {
      const editors = Array.from(document.querySelectorAll(EDITOR_CONTENT_SELECTOR)) as HTMLElement[];
      editors.forEach((editor) => {
        const editorOptions = optionsFor(editor);
        if (!startsTracking(editorOptions)) return;
        const state = ensureState(editor, editorOptions!);
        if (state.enabled) {
          attachEditorTracking(editor, state);
          updateEditorTrackingClass(editor, true);
          setCommandButtonActiveState(editor, 'toggleTrackChanges', true);
        } else {
          normalizeInsertMarkers(editor);
        }
      });
    });
  }

  const resolveEditor = (context?: { editorElement?: unknown; contentElement?: unknown }): HTMLElement | null => {
    const editor = resolveEditorFromContext(context);
    if (editor) {
      lastActiveEditor = editor;
      return editor;
    }
    return null;
  };

  const ensureEditorState = (context?: { editorElement?: unknown; contentElement?: unknown }): { editor: HTMLElement; state: EditorTrackState } | null => {
    const editor = resolveEditor(context);
    if (!editor) return null;

    const state = ensureState(editor, options);
    return { editor, state };
  };

  const plugin: Plugin = {
    name: 'trackChanges',

    toolbar: [
      {
        label: 'Track Changes',
        command: 'toggleTrackChanges',
        type: 'group',
        items: [
          ...(options.role === 'reviewer'
            ? []
            : [
                {
                  label: 'Track Changes',
                  command: 'toggleTrackChanges',
                  icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M4 6h10a1 1 0 1 1 0 2H4a1 1 0 1 1 0-2Zm0 5h7a1 1 0 1 1 0 2H4a1 1 0 1 1 0-2Zm0 5h8a1 1 0 1 1 0 2H4a1 1 0 1 1 0-2Zm13.3-3.6 1.3 1.3 2.9-2.9a1 1 0 1 1 1.4 1.4l-3.6 3.6a1 1 0 0 1-1.4 0l-2-2a1 1 0 1 1 1.4-1.4Z"></path></svg>',
                  shortcut: 'Mod-Alt-Shift-x',
                },
              ]),
          {
            label: 'Previous Change',
            command: 'previousTrackChange',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M11.3 6.3a1 1 0 0 1 1.4 0l5 5a1 1 0 0 1-1.4 1.4L12 8.4l-4.3 4.3a1 1 0 0 1-1.4-1.4l5-5ZM6 17a1 1 0 0 1 1-1h10a1 1 0 1 1 0 2H7a1 1 0 0 1-1-1Z"></path></svg>',
          },
          {
            label: 'Next Change',
            command: 'nextTrackChange',
            icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M12.7 17.7a1 1 0 0 1-1.4 0l-5-5a1 1 0 1 1 1.4-1.4l4.3 4.3 4.3-4.3a1 1 0 1 1 1.4 1.4l-5 5ZM18 7a1 1 0 0 1-1 1H7a1 1 0 0 1 0-2h10a1 1 0 0 1 1 1Z"></path></svg>',
          },
          ...(options.role === 'reviewer'
            ? []
            : [
                {
                  label: 'Accept All Changes',
                  command: 'acceptAllTrackChanges',
                  icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M9.2 16.2 5.8 12.8a1 1 0 1 1 1.4-1.4l2.1 2.1 7.5-7.5a1 1 0 1 1 1.4 1.4l-8.2 8.2a1 1 0 0 1-1.4 0Z"></path></svg>',
                },
                {
                  label: 'Reject All Changes',
                  command: 'rejectAllTrackChanges',
                  icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M7.8 7.8a1 1 0 0 1 1.4 0L12 10.6l2.8-2.8a1 1 0 1 1 1.4 1.4L13.4 12l2.8 2.8a1 1 0 1 1-1.4 1.4L12 13.4l-2.8 2.8a1 1 0 1 1-1.4-1.4l2.8-2.8-2.8-2.8a1 1 0 0 1 0-1.4Z"></path></svg>',
                },
              ]),
        ],
      },
    ],

    commands: {
      toggleTrackChanges: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const resolved = ensureEditorState(context);
        if (!resolved) return false;

        const { editor, state } = resolved;
        // A reviewer's edits are always tracked.
        if (state.role === 'reviewer') {
          setCommandButtonActiveState(editor, 'toggleTrackChanges', true);
          return true;
        }
        state.enabled = !state.enabled;

        if (state.enabled) {
          attachEditorTracking(editor, state);
        } else {
          detachEditorTracking(editor);
          normalizeInsertMarkers(editor);
          moveCaretOutsideActiveInsertMarker(editor);
        }

        updateEditorTrackingClass(editor, state.enabled);
        setCommandButtonActiveState(editor, 'toggleTrackChanges', state.enabled);
        editor.dispatchEvent(new CustomEvent('editora:track-changes-toggle', {
          bubbles: true,
          detail: {
            enabled: state.enabled,
            author: state.author,
          },
        }));

        return state.enabled;
      },

      acceptAllTrackChanges: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const resolved = ensureEditorState(context);
        if (!resolved) return false;
        return applyTrackChangeResolution(resolved.editor, 'accept', 'all', resolved.state);
      },

      rejectAllTrackChanges: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const resolved = ensureEditorState(context);
        if (!resolved) return false;
        return applyTrackChangeResolution(resolved.editor, 'reject', 'all', resolved.state);
      },

      acceptSelectedTrackChanges: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const resolved = ensureEditorState(context);
        if (!resolved) return false;
        return applyTrackChangeResolution(resolved.editor, 'accept', 'selection', resolved.state);
      },

      rejectSelectedTrackChanges: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const resolved = ensureEditorState(context);
        if (!resolved) return false;
        return applyTrackChangeResolution(resolved.editor, 'reject', 'selection', resolved.state);
      },

      /** Accepts one change: `value` is its marker element, or the change at the caret. */
      acceptTrackChange: (value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const resolved = ensureEditorState(context);
        if (!resolved) return false;
        const marker = value instanceof HTMLElement ? value : markerAtSelection(resolved.editor);
        closeReviewCard();
        return resolveOne(resolved.editor, marker, 'accept', resolved.state);
      },

      /** Rejects one change: `value` is its marker element, or the change at the caret. */
      rejectTrackChange: (value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const resolved = ensureEditorState(context);
        if (!resolved) return false;
        const marker = value instanceof HTMLElement ? value : markerAtSelection(resolved.editor);
        closeReviewCard();
        return resolveOne(resolved.editor, marker, 'reject', resolved.state);
      },

      nextTrackChange: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const resolved = ensureEditorState(context);
        if (!resolved) return false;
        return goToChange(resolved.editor, 'next', resolved.state);
      },

      previousTrackChange: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
        const resolved = ensureEditorState(context);
        if (!resolved) return false;
        return goToChange(resolved.editor, 'previous', resolved.state);
      },
    },

    // As Google Docs' suggesting mode. Mod+Shift+T reopens the last closed tab and never reaches the page.
    keymap: {
      'Mod-Alt-Shift-x': 'toggleTrackChanges',
    },

    init: () => {
      liveInstances.add(plugin);
    },

    destroy: (context?: { editorElement?: HTMLElement }) => {
      liveInstances.remove(plugin);
      // Only the editor that goes away. When none is named: the editors this instance served.
      const own = Array.from(trackedEditors).filter((editor) => {
        const plugins = findEditorPlugins(editor);
        return !editor.isConnected || (plugins ? plugins.includes(plugin) : liveInstances.size === 0);
      });
      leavingEditors(context, plugin, own).forEach((editor) => {
        if (openCard?.editor === editor) closeReviewCard();
        detachEditorTracking(editor);
      });
    },
  };
  instanceOptions.set(plugin, options);
  return plugin;
};
