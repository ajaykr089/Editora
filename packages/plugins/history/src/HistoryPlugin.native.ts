import type { Plugin } from '@editora/core';
import { activeSelection } from '../../shared/shadowSelection';

type CommandHandler = (...args: any[]) => any;

type TypingGroup = 'insert' | 'delete';

interface DomHistoryEntry {
  undo: () => void;
  redo: () => void;
  /** Set on whole-content transactions so an identical duplicate can be ignored. */
  beforeHTML?: string;
  afterHTML?: string;
  /** Where the caret was after the change. */
  caret?: CaretPlace;
  /** Made with Delete, which takes away what is after the caret. */
  forward?: boolean;
  /** Set while the entry is a run of typed or deleted characters that later keystrokes may extend. */
  group?: TypingGroup;
  startedAt?: number;
  updatedAt?: number;
  /** A closed entry is never extended: a word boundary, a click, a caret key, undo or redo ended it. */
  closed?: boolean;
  /** Its last report came from an input method that is composing text. */
  composing?: boolean;
}

/** Details the host passes with a transaction so keystrokes can be grouped into one undo step. */
export interface DomTransactionOptions {
  /** `InputEvent.inputType` of the change. */
  inputType?: string | null;
  /** `InputEvent.data` of the change (the typed text). */
  data?: string | null;
  /** False when text was selected as the key was pressed: typing over it, or deleting it, is not a plain keystroke. */
  selectionCollapsed?: boolean;
  /** True for a word an input method composed, reported whole once it is finished: the letters were reported before. */
  composed?: boolean;
}

interface EditorHistoryState {
  undoStack: DomHistoryEntry[];
  redoStack: DomHistoryEntry[];
}

interface ElementSnapshot {
  attributes: Record<string, string>;
  innerHTML: string;
  value: string | null;
  checked: boolean | null;
}

const ROOT_EDITOR_SELECTOR = '.rte-content, .editora-content';
const MAX_DOM_HISTORY = 200;
/**
 * Each step keeps the whole content from before and after it, so a long document makes each step big. The oldest steps
 * go once the steps together hold more than this many characters (a step is always kept, however big).
 */
const MAX_DOM_HISTORY_CHARACTERS = 40_000_000;
/** Typing, or deleting, stays one undo step until the user pauses this long. */
const TYPING_GROUP_PAUSE_MS = 1000;
/** ...or until the step has been growing this long, so a minute of typing is not one undo. */
const TYPING_GROUP_MAX_MS = 8000;
const COMMAND_EDITOR_CONTEXT_KEY = '__editoraCommandEditorRoot';
/** Two reports of one change come within the same command, a few milliseconds apart at most. */
const SAME_CHANGE_MS = 100;

const domHistoryByEditor = new Map<HTMLElement, EditorHistoryState>();
const commandHandlers: Record<string, CommandHandler> = {};

let commandSystemInitialized = false;
let lastTouchedEditor: HTMLElement | null = null;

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

function getElementForNode(node: Node | null): HTMLElement | null {
  if (!node) return null;
  if (node.nodeType === Node.ELEMENT_NODE) return node as HTMLElement;
  return node.parentElement;
}

function resolveEditorFromNode(node: Node | null): HTMLElement | null {
  const element = getElementForNode(node);
  if (!element) return null;

  const rootEditor = element.closest(ROOT_EDITOR_SELECTOR) as HTMLElement | null;
  if (rootEditor) return rootEditor;

  const nearestEditable = element.closest('[contenteditable="true"]') as HTMLElement | null;
  if (!nearestEditable) return null;

  let outermost = nearestEditable;
  let parent = outermost.parentElement;
  while (parent) {
    if (parent.getAttribute('contenteditable') === 'true') {
      outermost = parent;
    }
    parent = parent.parentElement;
  }

  return outermost;
}

function resolveActiveEditor(): HTMLElement | null {
  const explicitContextEditor = consumeCommandEditorContextEditor();
  if (explicitContextEditor && document.contains(explicitContextEditor)) {
    return explicitContextEditor;
  }

  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    const fromSelection = resolveEditorFromNode(selection.getRangeAt(0).startContainer);
    if (fromSelection) return fromSelection;
  }

  const active = document.activeElement as HTMLElement | null;
  if (active) {
    const fromActive = resolveEditorFromNode(active);
    if (fromActive) return fromActive;
  }

  if (lastTouchedEditor?.isConnected) return lastTouchedEditor;

  const firstConnectedEditor = Array.from(domHistoryByEditor.keys()).find((editor) => editor.isConnected);
  if (firstConnectedEditor) return firstConnectedEditor;

  const rootEditor = document.querySelector(ROOT_EDITOR_SELECTOR) as HTMLElement | null;
  if (rootEditor) return rootEditor;

  return document.querySelector('[contenteditable="true"]') as HTMLElement | null;
}

function cleanupDisconnectedEditors(): void {
  for (const editor of domHistoryByEditor.keys()) {
    if (!editor.isConnected) {
      domHistoryByEditor.delete(editor);
      if (lastTouchedEditor === editor) {
        lastTouchedEditor = null;
      }
    }
  }
}

function getEditorHistoryState(editor: HTMLElement): EditorHistoryState {
  cleanupDisconnectedEditors();

  let state = domHistoryByEditor.get(editor);
  if (!state) {
    state = { undoStack: [], redoStack: [] };
    domHistoryByEditor.set(editor, state);
  }
  return state;
}

function dispatchEditorInput(editor: HTMLElement | null): void {
  if (!editor) return;
  editor.dispatchEvent(new Event('input', { bubbles: true }));
}

function typingGroupOf(inputType: string | null | undefined): TypingGroup | null {
  if (inputType === 'insertText' || inputType === 'insertCompositionText') return 'insert';
  if (inputType === 'deleteContentBackward' || inputType === 'deleteContentForward') return 'delete';
  return null;
}

/** Ends the run of keystrokes the editor's newest history step is collecting. */
function closeTypingGroup(editor: HTMLElement | null): void {
  if (!editor) return;
  const stack = domHistoryByEditor.get(editor)?.undoStack;
  const top = stack && stack[stack.length - 1];
  if (top) top.closed = true;
}

const LINES = 'p, div, h1, h2, h3, h4, h5, h6, blockquote, pre, li, td, th';
const CONTAINERS = `${LINES}, ul, ol, table, thead, tbody, tr`;

/** A <br> that only holds an empty line open, or ends the last line of its paragraph, starts no line. */
function breaksLine(br: Element): boolean {
  for (let node = br; ; node = node.parentElement) {
    let next = node.nextSibling;
    while (next instanceof Text && !next.data) next = next.nextSibling;
    if (next) return true;
    if (!node.parentElement || node.parentElement.matches(LINES)) return false;
  }
}

/** The text of `root`, with a character for the start of every line: an empty line is a place for the caret too. */
interface Flat {
  text: string;
  /** What the text comes from, and where each part starts in it. */
  parts: Array<[start: number, node: Node]>;
}

function flatten(root: Element): Flat {
  const parts: Flat['parts'] = [];
  let text = '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    let own = '';
    // A no-break space counts as a space: browsers swap one for the other as you type.
    if (node instanceof Text) own = node.data.replace(/\u00a0/g, ' ');
    else if ((node as Element).matches(LINES)) own = '\n';
    else if (node.nodeName === 'BR' && breaksLine(node as Element)) own = '\v';
    if (!own) continue;
    parts.push([text.length, node]);
    text += own;
  }
  return { text, parts };
}

/** A caret: its line, as the way there through child elements from the editor, and the place in that line. */
interface CaretPlace {
  line: number[];
  offset: number;
}

function caretPlace(editor: HTMLElement): CaretPlace | undefined {
  const selection = activeSelection();
  if (!selection?.rangeCount) return undefined;
  const caret = selection.getRangeAt(0).cloneRange();
  caret.collapse(false);
  if (!editor.contains(caret.endContainer)) return undefined;

  const closest = getElementForNode(caret.endContainer)?.closest(LINES);
  const block = closest && editor.contains(closest) ? closest : editor;
  const line: number[] = [];
  for (let node: Element = block; node !== editor; node = node.parentElement!) {
    let index = 0;
    for (let before = node.previousElementSibling; before; before = before.previousElementSibling) index++;
    line.unshift(index);
  }

  let offset = 0;
  for (const [start, node] of flatten(block).parts) {
    if (node === caret.endContainer && node instanceof Text) offset = start + caret.endOffset;
    else if (caret.comparePoint(node, 0) < 0) offset = start + (node instanceof Text ? node.length : 1);
    else break;
  }
  return { line, offset };
}

/**
 * Where the caret goes in the flattened content before and after a step: to the end of what changed. When that could
 * be in several places (one more empty line among others, a letter next to the same letter), `caret`, noted as the step
 * was recorded, tells which it was.
 */
function caretsOfStep({ beforeHTML, afterHTML, caret, forward }: DomHistoryEntry): { before: number; after: number } {
  const [oldRoot, root] = [beforeHTML, afterHTML].map((html) => {
    const holder = document.createElement('div');
    holder.innerHTML = html as string;
    return holder;
  });
  const { text: before } = flatten(oldRoot);
  const { text: after, parts } = flatten(root);
  const limit = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < limit && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  while (suffix < limit && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;

  if (caret) {
    const block = caret.line.reduce<Element | undefined>((node, index) => node?.children[index], root);
    const part = parts.find(([, node]) => node === block);
    if (part || block === root) {
      const at = (part ? part[0] + 1 : 0) + caret.offset;
      const start = Math.min(at, at - after.length + before.length);
      // Before Delete, which takes away what is after the caret, it was in the same place.
      const old = forward ? at : at - after.length + before.length;
      if (start >= 0 && start <= prefix && limit - start <= suffix) return { before: old, after: at };
    }
  }

  suffix = Math.min(suffix, limit - prefix);
  return { before: before.length - suffix, after: after.length - suffix };
}

/** Puts the caret at an offset of the editor's flattened content (setting innerHTML had left it at the start). */
function placeCaretAt(editor: HTMLElement, offset: number): void {
  const selection = activeSelection();
  if (!selection) return;

  const [start, node] = flatten(editor).parts.filter(([from], index) => !index || from < offset).pop() ?? [0, editor];
  const range = document.createRange();
  if (node instanceof Text) {
    range.setStart(node, Math.min(offset - start, node.length));
  } else if (node.nodeName === 'BR') {
    range.setStartAfter(node);
  } else {
    // Inside the paragraph, not in front of it, where Firefox would put what is typed next, and after a ¶ marker.
    let block = node as Element;
    while (block.firstElementChild?.matches(CONTAINERS)) block = block.firstElementChild;
    range.selectNodeContents(block);
    let child = block.firstChild;
    while (child instanceof HTMLElement && child.getAttribute('contenteditable') === 'false' && !child.textContent && child.nodeName === 'SPAN') {
      range.setStartAfter(child);
      child = child.nextSibling;
    }
  }
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function restoreCaretAfterHistory(editor: HTMLElement, entry: DomHistoryEntry, side: 'before' | 'after'): void {
  const active = document.activeElement;
  const root = editor.closest('[data-editora-editor], .rte-editor, .editora-editor, editora-editor') as HTMLElement | null;
  // Keep the caret in the editor when undo came from its own toolbar, but never take focus from another field.
  const editorOwnsFocus = !active || active === document.body || editor.contains(active) || !!root?.contains(active);
  if (!editorOwnsFocus) return;

  placeCaretAt(editor, caretsOfStep(entry)[side]);
  if (!editor.contains(document.activeElement)) editor.focus({ preventScroll: true });
}

let historyBreakListenersInstalled = false;

/** A click or a caret key moves the insertion point, so what is typed next is a new undo step. */
function installTypingBreakListeners(): void {
  if (historyBreakListenersInstalled || typeof document === 'undefined') return;
  historyBreakListenersInstalled = true;

  document.addEventListener(
    'pointerdown',
    (event) => closeTypingGroup(resolveEditorFromNode(event.target as Node | null)),
    true,
  );
  document.addEventListener(
    'keydown',
    (event) => {
      // Tab moves the caret too: between the cells of a table, or the fields of a form.
      if (!/^(Arrow(Left|Right|Up|Down)|Home|End|Page(Up|Down)|Tab)$/.test(event.key)) return;
      closeTypingGroup(resolveEditorFromNode(event.target as Node | null));
    },
    true,
  );
}

function pushDomHistoryEntry(editor: HTMLElement | null, entry: DomHistoryEntry): void {
  if (!editor) return;

  const state = getEditorHistoryState(editor);
  state.undoStack.push(entry);
  state.redoStack.length = 0;

  if (state.undoStack.length > MAX_DOM_HISTORY) {
    state.undoStack.splice(0, state.undoStack.length - MAX_DOM_HISTORY);
  }

  // Keep the history within a budget of characters: drop the oldest steps while it is over, but never the newest.
  let held = 0;
  state.undoStack.forEach((step) => {
    held += (step.beforeHTML?.length ?? 0) + (step.afterHTML?.length ?? 0);
  });
  let dropped = 0;
  while (held > MAX_DOM_HISTORY_CHARACTERS && state.undoStack.length - dropped > 1) {
    const oldest = state.undoStack[dropped];
    held -= (oldest.beforeHTML?.length ?? 0) + (oldest.afterHTML?.length ?? 0);
    dropped += 1;
  }
  if (dropped > 0) state.undoStack.splice(0, dropped);

  lastTouchedEditor = editor;
}

function getHistoryTargetEditor(preferredEditor?: HTMLElement | null, action: 'undo' | 'redo' = 'undo'): HTMLElement | null {
  cleanupDisconnectedEditors();

  if (preferredEditor?.isConnected) {
    return preferredEditor;
  }

  const active = resolveActiveEditor();
  if (active?.isConnected) {
    return active;
  }

  if (lastTouchedEditor?.isConnected) {
    return lastTouchedEditor;
  }

  const hasActionEntries = (state: EditorHistoryState): boolean => (
    action === 'undo' ? state.undoStack.length > 0 : state.redoStack.length > 0
  );

  for (const [editor, state] of domHistoryByEditor.entries()) {
    if (editor.isConnected && hasActionEntries(state)) {
      return editor;
    }
  }

  return null;
}

function snapshotElement(el: HTMLElement): ElementSnapshot {
  const attributes: Record<string, string> = {};
  for (const name of el.getAttributeNames()) {
    const value = el.getAttribute(name);
    if (value !== null) {
      attributes[name] = value;
    }
  }

  const supportsValue = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
  const supportsChecked = el instanceof HTMLInputElement;

  return {
    attributes,
    innerHTML: el.innerHTML,
    value: supportsValue ? el.value : null,
    checked: supportsChecked ? (el as HTMLInputElement).checked : null,
  };
}

function applyElementSnapshot(el: HTMLElement, snapshot: ElementSnapshot): void {
  const currentNames = new Set(el.getAttributeNames());
  Object.keys(snapshot.attributes).forEach((name) => currentNames.delete(name));
  currentNames.forEach((name) => el.removeAttribute(name));

  Object.entries(snapshot.attributes).forEach(([name, value]) => {
    el.setAttribute(name, value);
  });

  if (el.innerHTML !== snapshot.innerHTML) {
    el.innerHTML = snapshot.innerHTML;
  }

  if (
    snapshot.value !== null
    && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)
  ) {
    el.value = snapshot.value;
  }

  if (snapshot.checked !== null && el instanceof HTMLInputElement) {
    el.checked = snapshot.checked;
  }
}

function registerCommand(command: string, handler: CommandHandler): void {
  commandHandlers[command] = handler;

  if (typeof window === 'undefined') return;

  const registerGlobal = (window as any).registerEditorCommand as ((cmd: string, fn: CommandHandler) => void) | undefined;
  if (typeof registerGlobal === 'function') {
    registerGlobal(command, handler);
  } else {
    (window as any).registerEditorCommand = (cmd: string, fn: CommandHandler) => {
      commandHandlers[cmd] = fn;
    };
    (window as any).registerEditorCommand(command, handler);
  }
}

const execEditorCommand = (cmd: string, ...args: any[]): any => {
  const fn = commandHandlers[cmd];
  if (!fn) return false;
  return fn(...args);
};

function initializeCommandSystem(): void {
  if (commandSystemInitialized || typeof window === 'undefined') return;
  commandSystemInitialized = true;
  installTypingBreakListeners();

  if (!(window as any).execEditorCommand) {
    (window as any).execEditorCommand = execEditorCommand;
  }

  if (!(window as any).executeEditorCommand) {
    (window as any).executeEditorCommand = execEditorCommand;
  }

  registerCommand('undo', undo);
  registerCommand('redo', redo);
  registerCommand('setAttribute', setAttribute);
  registerCommand('setText', setText);
  registerCommand('autoFixA11y', autoFixA11y);
  registerCommand('recordDomTransaction', recordDomTransaction);
  registerCommand('undoDom', undoDom);
  registerCommand('redoDom', redoDom);
}

export const undo = (): boolean => {
  const editor = resolveActiveEditor();
  return undoDom(editor ?? undefined);
};

export const redo = (): boolean => {
  const editor = resolveActiveEditor();
  return redoDom(editor ?? undefined);
};

export const setAttribute = (el: HTMLElement, attr: string, value: string): void => {
  if (!(el instanceof HTMLElement)) return;

  const editor = resolveEditorFromNode(el);
  const hadAttribute = el.hasAttribute(attr);
  const previousValue = el.getAttribute(attr);

  el.setAttribute(attr, value);

  pushDomHistoryEntry(editor, {
    undo: () => {
      if (!el.isConnected) return;
      if (hadAttribute && previousValue !== null) {
        el.setAttribute(attr, previousValue);
      } else {
        el.removeAttribute(attr);
      }
    },
    redo: () => {
      if (!el.isConnected) return;
      el.setAttribute(attr, value);
    },
  });

  dispatchEditorInput(editor);
};

export const setText = (el: HTMLElement, value: string): void => {
  if (!(el instanceof HTMLElement)) return;

  const editor = resolveEditorFromNode(el);
  const previousText = el.textContent ?? '';

  el.textContent = value;

  pushDomHistoryEntry(editor, {
    undo: () => {
      if (!el.isConnected) return;
      el.textContent = previousText;
    },
    redo: () => {
      if (!el.isConnected) return;
      el.textContent = value;
    },
  });

  dispatchEditorInput(editor);
};

export const autoFixA11y = (issue: any): void => {
  const el = issue?.element;
  if (!(el instanceof HTMLElement)) return;

  const editor = resolveEditorFromNode(el);
  const rule = (window as any).a11yRuleRegistry?.find((candidate: any) => candidate.id === issue.rule);
  if (!rule || typeof rule.fix !== 'function') return;

  const before = snapshotElement(el);
  rule.fix(issue);
  const after = snapshotElement(el);

  pushDomHistoryEntry(editor, {
    undo: () => {
      if (!el.isConnected) return;
      applyElementSnapshot(el, before);
    },
    redo: () => {
      if (!el.isConnected) return;
      applyElementSnapshot(el, after);
    },
  });

  dispatchEditorInput(editor);
};

const TRANSACTION_FILTERS = Symbol.for('editora.domTransactionFilters');
type TransactionFilter = (editor: HTMLElement, beforeHTML: string, afterHTML: string, options?: DomTransactionOptions) => unknown;

/**
 * Runs the filters plugins registered on `window[Symbol.for('editora.domTransactionFilters')]` over a change about to
 * be recorded. A filter may change the content and return the new HTML. A registry on window rather than a module,
 * because each plugin package can carry its own copy of this file.
 */
function applyTransactionFilters(editor: HTMLElement, beforeHTML: string, afterHTML: string, options?: DomTransactionOptions): string {
  if (typeof window === 'undefined') return afterHTML;
  const filters = (window as unknown as Record<symbol, TransactionFilter[] | undefined>)[TRANSACTION_FILTERS];
  if (!Array.isArray(filters)) return afterHTML;
  let result = afterHTML;
  for (const filter of filters) {
    try {
      const next = filter(editor, beforeHTML, result, options);
      if (typeof next === 'string') result = next;
    } catch (error) {
      console.error('[History] A change filter failed:', error);
    }
  }
  return result;
}

export const recordDomTransaction = (
  editor: HTMLElement,
  beforeHTML: string,
  afterHTML?: string,
  options?: DomTransactionOptions,
): boolean => {
  if (!(editor instanceof HTMLElement)) return false;

  let finalAfter = typeof afterHTML === 'string' ? afterHTML : editor.innerHTML;
  if (beforeHTML === finalAfter) return false;
  // Other plugins may rework a change before it is recorded: track changes turns it into a suggestion.
  finalAfter = applyTransactionFilters(editor, beforeHTML, finalAfter, options);
  if (beforeHTML === finalAfter) return false;

  // A plugin that records explicitly and the host's native-input recorder can
  // both log the same change (browsers that fire beforeinput for execCommand).
  // Ignore the repeat so one action never needs two Undo clicks.
  const state = getEditorHistoryState(editor);
  if (options?.composed) {
    // The steps of its letters lead from where the word began: one step for the word takes their place.
    const steps = state.undoStack;
    for (let at = steps.length - 1; steps[at]?.group || steps[at]?.composing; at--) {
      if (steps[at].beforeHTML === beforeHTML) {
        steps.length = at;
        break;
      }
    }
  }
  const topEntry = state.undoStack[state.undoStack.length - 1];
  if (topEntry && topEntry.beforeHTML === beforeHTML && topEntry.afterHTML === finalAfter) {
    return false;
  }

  const now = Date.now();

  // The same change reported twice, the second time with the plugin's clean-up in it: WebKit reports a list
  // command (beforeinput, input) and the host records it, then the list plugin tidies the markup and records the
  // change from the same starting point. Two steps for one press meant the first Undo only took back the clean-up.
  // A report from the very state the newest step started from, right after it, replaces that step's result.
  if (
    topEntry &&
    !topEntry.group &&
    topEntry.beforeHTML === beforeHTML &&
    now - (topEntry.updatedAt ?? 0) <= SAME_CHANGE_MS
  ) {
    topEntry.afterHTML = finalAfter;
    topEntry.caret = caretPlace(editor);
    topEntry.updatedAt = now;
    state.redoStack.length = 0;
    lastTouchedEditor = editor;
    return true;
  }

  // Only a keystroke that really is one joins a run. Typing over a selection, or deleting a selection, is reported
  // as insertText or deleteContentBackward like any other keystroke, but it is an edit of its own: the host says
  // when a selection was involved (a host that says nothing is taken to be reporting plain keystrokes).
  // An input method replaces what it has composed so far at each step, and reports that as the selection. Such a step
  // always belongs to the one before it, also when the user took their time or used the arrow keys over the candidates.
  const composing = /Composition/.test(options?.inputType ?? '');
  const ownText = options?.selectionCollapsed === false || /^(deleteC|insertFromC)omposition/.test(options?.inputType ?? ''); // the second pair is Safari's
  const continues = composing && ownText && !!topEntry?.composing && topEntry.afterHTML === beforeHTML;
  const group = composing ? 'insert' : options?.selectionCollapsed === false ? null : typingGroupOf(options?.inputType);
  // The data of a space or a line end is where a word ends: it joins the word before it, and the next key starts a new step.
  const endsWord = group === 'insert' && !composing && typeof options?.data === 'string' && /\s/.test(options.data);

  // Keystrokes that continue the previous run (same kind, nothing else changed in between, no long pause)
  // extend its step, so one Undo takes back a word, not a letter.
  if (
    continues || (
      group &&
      topEntry &&
      topEntry.group === group &&
      !topEntry.closed &&
      !(composing && options?.selectionCollapsed === false) &&
      topEntry.afterHTML === beforeHTML &&
      now - (topEntry.updatedAt ?? 0) <= TYPING_GROUP_PAUSE_MS &&
      now - (topEntry.startedAt ?? 0) <= TYPING_GROUP_MAX_MS
    )
  ) {
    topEntry.afterHTML = finalAfter;
    topEntry.caret = caretPlace(editor);
    topEntry.updatedAt = now;
    topEntry.composing = composing;
    if (endsWord) topEntry.closed = true;
    state.redoStack.length = 0;
    lastTouchedEditor = editor;
    return true;
  }

  const entry: DomHistoryEntry = {
    // A step that starts where the one before it ended shares its string, instead of holding a second copy of the document.
    beforeHTML: topEntry && topEntry.afterHTML === beforeHTML ? topEntry.afterHTML : beforeHTML,
    afterHTML: finalAfter,
    caret: caretPlace(editor),
    group: group ?? undefined,
    forward: options?.inputType === 'deleteContentForward',
    startedAt: now,
    updatedAt: now,
    closed: endsWord,
    composing,
    undo: () => {
      if (!editor.isConnected) return;
      editor.innerHTML = entry.beforeHTML as string;
      restoreCaretAfterHistory(editor, entry, 'before');
    },
    redo: () => {
      if (!editor.isConnected) return;
      editor.innerHTML = entry.afterHTML as string;
      restoreCaretAfterHistory(editor, entry, 'after');
    },
  };
  pushDomHistoryEntry(editor, entry);

  return true;
};

/** For a host that puts another document in the editor: Undo and Redo do not go back to the one before. */
export const forgetDomHistory = (editor: HTMLElement): void => {
  domHistoryByEditor.delete(editor);
};

export const undoDom = (targetEditor?: HTMLElement): boolean => {
  const editor = getHistoryTargetEditor(targetEditor, 'undo');
  if (!editor) return false;

  const state = getEditorHistoryState(editor);
  const entry = state.undoStack.pop();
  if (!entry) return false;

  entry.undo();
  state.redoStack.push(entry);
  closeTypingGroup(editor);
  lastTouchedEditor = editor;
  dispatchEditorInput(editor);
  return true;
};

export const redoDom = (targetEditor?: HTMLElement): boolean => {
  const editor = getHistoryTargetEditor(targetEditor, 'redo');
  if (!editor) return false;

  const state = getEditorHistoryState(editor);
  const entry = state.redoStack.pop();
  if (!entry) return false;

  entry.redo();
  state.undoStack.push(entry);
  closeTypingGroup(editor);
  lastTouchedEditor = editor;
  dispatchEditorInput(editor);
  return true;
};

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeCommandSystem, { once: true });
  } else {
    initializeCommandSystem();
  }
}

export const HistoryPlugin = (): Plugin => {
  initializeCommandSystem();

  return {
    name: 'history',
    toolbar: [
      {
        label: 'Undo',
        command: 'undo',
        type: 'button',
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M6.4 8H12c3.7 0 6.2 2 6.8 5.1.6 2.7-.4 5.6-2.3 6.8a1 1 0 0 1-1-1.8c1.1-.6 1.8-2.7 1.4-4.6-.5-2.1-2.1-3.5-4.9-3.5H6.4l3.3 3.3a1 1 0 1 1-1.4 1.4l-5-5a1 1 0 0 1 0-1.4l5-5a1 1 0 0 1 1.4 1.4L6.4 8Z" fill-rule="nonzero"></path></svg>',
        shortcut: 'Mod-z',
      },
      {
        label: 'Redo',
        command: 'redo',
        type: 'button',
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M17.6 10H12c-2.8 0-4.4 1.4-4.9 3.5-.4 2 .3 4 1.4 4.6a1 1 0 1 1-1 1.8c-2-1.2-2.9-4.1-2.3-6.8.6-3 3-5.1 6.8-5.1h5.6l-3.3-3.3a1 1 0 1 1 1.4-1.4l5 5a1 1 0 0 1 0 1.4l-5 5a1 1 0 0 1-1.4-1.4l3.3-3.3Z" fill-rule="nonzero"></path></svg>',
        shortcut: 'Mod-y',
      },
    ],
    commands: {
      undo,
      redo,
      setAttribute,
      setText,
      autoFixA11y,
      recordDomTransaction,
      undoDom,
      redoDom,
    },
    keymap: {
      'Mod-z': 'undo',
      'Mod-Z': 'undo',
      'Mod-y': 'redo',
      'Mod-Y': 'redo',
      'Mod-Shift-z': 'redo',
      'Mod-Shift-Z': 'redo',
    },
  };
};
