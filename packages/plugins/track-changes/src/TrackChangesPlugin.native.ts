import {
  TRACK_DELETE_SELECTOR,
  TRACK_INSERT_SELECTOR,
  createTrackDeleteMarker,
  createTrackInsertMarker,
} from '../../shared/trackChangesMarkup';
import type { Plugin } from '@editora/core';
import { findEditorPlugins } from '../../shared/editorPlugins';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';

const EDITOR_CONTENT_SELECTOR = '.rte-content, .editora-content';
const TRACK_CHANGE_SELECTOR = `${TRACK_INSERT_SELECTOR}, ${TRACK_DELETE_SELECTOR}`;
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
}

/** `detail` of the `editora:track-change-resolved` event, fired on the content element for each decided change. */
export interface TrackChangeResolvedDetail {
  action: 'accept' | 'reject';
  kind: 'insert' | 'delete';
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
}

interface EditorTrackHandlers {
  beforeInput: (event: InputEvent) => void;
  keydown: (event: KeyboardEvent) => void;
  paste: (event: ClipboardEvent) => void;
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
const liveInstances = new Set<Plugin>();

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

  return document.querySelector(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
}

function ensureState(editor: HTMLElement, options: TrackChangesPluginOptions): EditorTrackState {
  normalizeInsertMarkers(editor);
  normalizeDeleteMarkers(editor);
  let state = editorStates.get(editor);
  if (!state) {
    const role: TrackChangesRole = options.role === 'reviewer' ? 'reviewer' : 'editor';
    state = {
      // A reviewer's edits are always tracked.
      enabled: Boolean(options.enabledByDefault) || role === 'reviewer',
      author: options.author?.trim() || 'system',
      includeTimestamp: options.includeTimestamp !== false,
      role,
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

function dispatchEditorInput(editor: HTMLElement): void {
  editor.dispatchEvent(new Event('input', { bubbles: true }));
}

function recordDomHistoryTransaction(editor: HTMLElement, beforeHTML: string): void {
  if (beforeHTML === editor.innerHTML) return;
  const executor = (window as any).execEditorCommand || (window as any).executeEditorCommand;
  if (typeof executor !== 'function') return;

  try {
    executor('recordDomTransaction', editor, beforeHTML, editor.innerHTML);
  } catch {
    // History plugin might not be loaded.
  }
}

function finalizeTrackedMutation(editor: HTMLElement, beforeHTML: string): void {
  dispatchEditorInput(editor);
  recordDomHistoryTransaction(editor, beforeHTML);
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
  return createTrackInsertMarker(document, text, createChangeMeta(state));
}

function normalizeInsertMarkers(editor: HTMLElement): void {
  const markers = Array.from(editor.querySelectorAll(TRACK_INSERT_SELECTOR)) as HTMLElement[];
  markers.forEach((marker) => {
    marker.setAttribute('contenteditable', 'false');
  });
}

function getElementFromNode(node: Node | null): HTMLElement | null {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
}

function markerAuthor(marker: Element): string {
  return marker.getAttribute('data-track-author')?.trim() || 'system';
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

function executeParagraphInsertion(editor: HTMLElement, inputType: string): boolean {
  const beforeHTML = editor.innerHTML;
  normalizeInsertMarkers(editor);
  moveCaretOutsideActiveInsertMarker(editor);

  editor.focus({ preventScroll: true });
  const command = inputType === 'insertLineBreak' ? 'insertLineBreak' : 'insertParagraph';
  const executed = document.execCommand(command, false);
  normalizeInsertMarkers(editor);

  finalizeTrackedMutation(editor, beforeHTML);
  return executed !== false;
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
  return Array.from(element.childNodes).some((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '').length > 0;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return false;
    const child = node as HTMLElement;
    return ['BR', 'IMG', 'TABLE', 'VIDEO', 'AUDIO', 'SVG', 'MATH'].includes(child.tagName);
  });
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

  if (direction === 'backward') {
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

// Elements with no text of their own that a deletion takes whole.
const ATOMIC_DELETE_TAGS = new Set(['br', 'img', 'video', 'audio', 'svg', 'math', 'iframe', 'canvas', 'input']);

function isAtomicForDeletion(node: Node): node is HTMLElement {
  return node instanceof Element && ATOMIC_DELETE_TAGS.has(node.localName);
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

  const units = collectDeletionUnits(editor, range, state);
  if (units.length === 0) return null;

  let after: Range | null = null;
  const wrapped: HTMLElement[] = [];

  units.forEach((unit) => {
    if (unit.kind === 'drop-text') {
      const { node, start, end, marker } = unit;
      node.data = node.data.slice(0, start) + node.data.slice(end);
      after = document.createRange();
      after.setStart(node, start);
      if (node.data.length === 0) {
        after.setStartBefore(marker);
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
      range.setStart(text, text.length - 1);
      range.setEnd(text, text.length);
    } else {
      range.setStart(text, 0);
      range.setEnd(text, 1);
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
      expanded.setStart(textNode, offset - 1);
      return expanded;
    }

    if (direction === 'forward' && offset < textNode.length) {
      const expanded = range.cloneRange();
      expanded.setEnd(textNode, offset + 1);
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

const BLOCK_TAGS = new Set([
  'p', 'div', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'td', 'th', 'tr',
  'table', 'tbody', 'thead', 'tfoot', 'section', 'article', 'figure', 'figcaption', 'dd', 'dt', 'dl',
]);

function isBlockElement(node: Node): boolean {
  return node instanceof Element && BLOCK_TAGS.has(node.localName);
}

function handleInsertText(editor: HTMLElement, state: EditorTrackState, text: string): boolean {
  let range = getSelectionRangeInEditor(editor);
  if (!range) return false;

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

  const startElement = getElementFromNode(range.startContainer);
  const withinInsert = startElement?.closest(TRACK_INSERT_SELECTOR) as HTMLElement | null;
  if (withinInsert && editor.contains(withinInsert)) {
    if (isOwnMarker(withinInsert, state) && range.startContainer.nodeType === Node.TEXT_NODE) {
      const textNode = range.startContainer as Text;
      textNode.insertData(range.startOffset, text);
      setCaretAtOffset(editor, textNode, range.startOffset + text.length);
      finalizeTrackedMutation(editor, beforeHTML);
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
    finalizeTrackedMutation(editor, beforeHTML);
    return true;
  }

  const marker = createInsertMarker(text, state);
  range.insertNode(marker);
  setCaretAfterNode(editor, marker);

  finalizeTrackedMutation(editor, beforeHTML);
  return true;
}

function handleDeleteInput(editor: HTMLElement, state: EditorTrackState, inputType: string): boolean {
  const range = getSelectionRangeInEditor(editor);
  if (!range) return false;

  const direction = inputType.includes('Backward') ? 'backward' : 'forward';
  const beforeHTML = editor.innerHTML;

  if (range.collapsed && trimAdjacentInsertMarker(editor, range.cloneRange(), direction, state)) {
    finalizeTrackedMutation(editor, beforeHTML);
    return true;
  }

  const effectiveRange = range.collapsed
    ? expandCollapsedDeletionRange(editor, range.cloneRange(), direction)
    : range.cloneRange();

  if (!effectiveRange) return false;

  const point = trackDeleteRange(editor, effectiveRange, state);
  if (!point) return false;

  finalizeTrackedMutation(editor, beforeHTML);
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

function normalizeDeleteMarkers(editor: HTMLElement): void {
  const markers = Array.from(editor.querySelectorAll(TRACK_DELETE_SELECTOR)) as HTMLElement[];
  markers.forEach((marker) => {
    marker.setAttribute('contenteditable', 'false');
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

function markerKind(marker: Element): 'insert' | 'delete' | null {
  if (marker.matches(TRACK_INSERT_SELECTOR)) return 'insert';
  if (marker.matches(TRACK_DELETE_SELECTOR)) return 'delete';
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

  const removes = (mode === 'accept') === (kind === 'delete');
  if (removes) {
    const block = closestBlock(editor, marker);
    marker.remove();
    // A paragraph whose whole content was this change goes with it, rather than staying behind empty.
    if (block && block.isConnected && !hasRenderableContentDeep(block) && editor.children.length > 1) {
      block.remove();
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
  const markers = (scope === 'all' ? getAllTrackMarkers(editor) : getSelectionTrackMarkers(editor)).filter((marker) =>
    mayResolve(state, marker, mode),
  );
  if (markers.length === 0) return false;

  const beforeHTML = editor.innerHTML;
  closeReviewCard();
  markers.forEach((marker) => resolveMarker(editor, marker, mode, state));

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
  const markers = getAllTrackMarkers(editor).filter((marker) => !marker.parentElement?.closest(TRACK_CHANGE_SELECTOR));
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
  card.setAttribute('aria-label', `${kind === 'insert' ? 'Insertion' : 'Deletion'} by ${author}`);

  const header = document.createElement('div');
  header.className = 'rte-track-card__meta';
  const who = document.createElement('strong');
  who.textContent = author;
  const what = document.createElement('span');
  what.textContent = `${kind === 'insert' ? 'inserted' : 'deleted'}${time ? ` · ${time}` : ''}`;
  header.append(who, document.createTextNode(' '), what);
  card.appendChild(header);

  const excerpt = document.createElement('div');
  excerpt.className = `rte-track-card__text rte-track-card__text--${kind}`;
  const text = (marker.textContent || '').replace(/\u200B/g, '').trim();
  excerpt.textContent = text.length > 80 ? `${text.slice(0, 77)}…` : text || (kind === 'insert' ? '(content)' : '(content)');
  card.appendChild(excerpt);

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
  if (mayResolve(state, marker, 'accept')) addButton('Accept', 'accept');
  if (mayResolve(state, marker, 'reject')) addButton(state.role === 'reviewer' && own ? 'Withdraw' : 'Reject', 'reject');
  if (actions.childNodes.length === 0) {
    const note = document.createElement('span');
    note.className = 'rte-track-card__note';
    note.textContent = 'An editor decides this change.';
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
    const editor = marker.closest(EDITOR_CONTENT_SELECTOR) as HTMLElement | null;
    if (!editor) return;
    const editorOptions = optionsFor(editor);
    if (!editorOptions) return;
    if (editor.getAttribute('contenteditable') === 'false') return;
    const state = ensureState(editor, editorOptions);
    if (openCard?.marker === marker) return;
    showReviewCard(editor, marker, state, false);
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

    lastActiveEditor = editor;

    const inputType = event.inputType || '';
    if (inputType === 'insertParagraph' || inputType === 'insertLineBreak') {
      if (shouldAllowNativeListExit(editor, inputType)) {
        return;
      }
      event.preventDefault();
      executeParagraphInsertion(editor, inputType);
      return;
    }

    if (inputType.startsWith('delete')) {
      event.preventDefault();
      handleDeleteInput(editor, state, inputType);
      return;
    }

    if (inputType === 'insertText' || inputType === 'insertCompositionText') {
      const text = event.data || '';
      if (!text) return;
      event.preventDefault();
      handleInsertText(editor, state, text);
    }
  };
}

function handleKeydownFactory(editor: HTMLElement, state: EditorTrackState) {
  return (event: KeyboardEvent): void => {
    if (!state.enabled || editor.getAttribute('data-track-changes') !== 'true') return;
    if (event.key !== 'Enter') return;
    if (supportsBeforeInputEvent) return;

    const inputType = event.shiftKey ? 'insertLineBreak' : 'insertParagraph';
    if (shouldAllowNativeListExit(editor, inputType)) return;

    lastActiveEditor = editor;
    event.preventDefault();
    event.stopPropagation();
    executeParagraphInsertion(editor, inputType);
  };
}

function handlePasteFactory(editor: HTMLElement, state: EditorTrackState) {
  return (event: ClipboardEvent): void => {
    if ((event as any).__editoraSmartPasteHandled === true || event.defaultPrevented) return;
    if (!state.enabled || editor.getAttribute('data-track-changes') !== 'true') return;
    const text = event.clipboardData?.getData('text/plain') || '';
    if (!text) return;

    event.preventDefault();
    lastActiveEditor = editor;
    handleInsertText(editor, state, text);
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
    paste: handlePasteFactory(editor, state),
    cut: handleCutFactory(editor, state),
  };

  editor.addEventListener('beforeinput', handlers.beforeInput as EventListener);
  editor.addEventListener('keydown', handlers.keydown as EventListener);
  editor.addEventListener('paste', handlers.paste as EventListener);
  editor.addEventListener('cut', handlers.cut as EventListener);

  editorHandlers.set(editor, handlers);
  trackedEditors.add(editor);
}

function detachEditorTracking(editor: HTMLElement): void {
  const handlers = editorHandlers.get(editor);
  if (!handlers) return;

  editor.removeEventListener('beforeinput', handlers.beforeInput as EventListener);
  editor.removeEventListener('keydown', handlers.keydown as EventListener);
  editor.removeEventListener('paste', handlers.paste as EventListener);
  editor.removeEventListener('cut', handlers.cut as EventListener);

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

    .rte-toolbar-group-items.track-changes,
    .editora-toolbar-group-items.track-changes {
      display: flex;
      border: 1px solid #ccc;
      border-radius: 3px;
      background: #fff;
    }
    .rte-toolbar-group-items.track-changes .rte-toolbar-button,
    .editora-toolbar-group-items.track-changes .editora-toolbar-button {
      border: none;
      border-radius: 0px; 
    }
    .rte-toolbar-group-items.track-changes .rte-toolbar-button,
    .editora-toolbar-group-items.track-changes .editora-toolbar-button {
      border-right: 1px solid #ccc;
    }
    .rte-toolbar-group-items.track-changes .rte-toolbar-item:last-child .rte-toolbar-button,
    .editora-toolbar-group-items.track-changes .editora-toolbar-item:last-child .editora-toolbar-button {
      border-right: none;
    }

    :is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark) .rte-toolbar-group-items.track-changes,
    :is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark) .editora-toolbar-group-items.track-changes {
      border-color: var(--editora-page-field-border, #566275);
    }

    :is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark) .rte-toolbar-group-items.track-changes .rte-toolbar-button,
    :is([data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark) .editora-toolbar-group-items.track-changes .editora-toolbar-button {
      border-right-color: var(--editora-page-field-border, #566275);
    }

    .rte-track-insert[data-track-change="insert"],
    .rte-track-delete[data-track-change="delete"] {
      cursor: pointer;
    }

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
    .rte-track-card__button:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; }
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

    .rte-toolbar-button[data-command="toggleTrackChanges"].active,
    .editora-toolbar-button[data-command="toggleTrackChanges"].active {
      background-color: #ccc;
    }
  `;

  document.head.appendChild(style);
}

export const TrackChangesPlugin = (options: TrackChangesPluginOptions = {}): Plugin => {
  ensureStylesInjected();
  bindSelectionTracking();
  defaultPluginOptions = { ...defaultPluginOptions, ...options };
  bindAutoEnableHandlers();
  bindReviewClicks();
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

    destroy: () => {
      liveInstances.delete(plugin);
      closeReviewCard();
      // Only the editors this instance served: another editor on the page keeps tracking its changes.
      Array.from(trackedEditors).forEach((editor) => {
        const plugins = findEditorPlugins(editor);
        const served = plugins ? plugins.includes(plugin) : liveInstances.size === 0;
        if (!editor.isConnected || served) detachEditorTracking(editor);
      });
    },
  };
  instanceOptions.set(plugin, options);
  liveInstances.add(plugin);
  return plugin;
};
