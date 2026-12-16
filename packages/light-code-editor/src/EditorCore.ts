/**
 * Lightweight Code Editor - Core Editor Class
 * Author: Ajay Kumar <ajaykr089@gmail.com>
 */

import { TextModel } from './TextModel';
import { View } from './View';
import { expandSearchReplacement } from './searchReplacement';
import {
  EditorAPI,
  EditorConfig,
  EditorDecoration,
  EditorState,
  EditorEvents,
  EditorExtension,
  GutterDecoration,
  InlineDecoration,
  LineDecoration,
  Position,
  Range,
  TextChange,
  Cursor,
  SearchResult,
  SearchOptions,
  FoldRange
} from './types';
import { createStyleElement } from './injectedStyles';

interface HistorySnapshot {
  text: string;
  cursorOffset: number;
  anchorOffset?: number;
  focusOffset?: number;
}

let EDITOR_INSTANCE_COUNTER = 0;

/**
 * From this many characters on, a keystroke re-highlights only the lines it changed, and the whole document once the
 * typing pauses. Below it a full highlight takes a couple of milliseconds, so it is done every time.
 */
const LINE_HIGHLIGHT_MIN_LENGTH = 20000;
/** An edit that changes more lines than this (a paste, a replace-all) is highlighted in full straight away. */
const LINE_HIGHLIGHT_MAX_LINES = 200;
/** How long typing pauses before the whole document is highlighted again. */
const FULL_HIGHLIGHT_DELAY_MS = 250;

/** How many undo steps are kept. */
const MAX_UNDO_STEPS = 200;
/** Typing, or deleting, stays one undo step until the user pauses this long... */
const TYPING_RUN_PAUSE_MS = 1000;
/** ...or until the step has been growing this long, so a minute of typing is not one undo. */
const TYPING_RUN_MAX_MS = 8000;

type DeletionUnit = 'char' | 'word' | 'line';

export class EditorCore implements EditorAPI {
  private static readonly CURSOR_SENTINEL = '\uE000';
  private textModel: TextModel;
  private view: View;
  private config: EditorConfig;
  private extensions: Map<string, EditorExtension> = new Map();
  private commands: Map<string, Function> = new Map();
  private eventListeners: Map<keyof EditorEvents, Function[]> = new Map();
  private folds: FoldRange[] = [];
  private currentTheme = 'default';
  private isDestroyed = false;
  private undoStack: HistorySnapshot[] = [];
  private redoStack: HistorySnapshot[] = [];
  private suppressHistory = false;
  private highlightTimeout: ReturnType<typeof setTimeout> | null = null;
  // What the highlight overlay shows: the text and lines it was made for, the language and colours of the last full
  // highlight, and the pending full highlight that follows line-by-line updates.
  private highlightedText: string | null = null;
  private highlightedLines: string[] | null = null;
  private highlightLanguage: string | null = null;
  private highlightContext = '';
  private fullHighlightTimer: ReturnType<typeof setTimeout> | null = null;
  // When true, callers are about to set the cursor programmatically after a render
  // and we should not auto-restore the caret from a saved offset (avoids clobbering).
  private expectingProgrammaticCursor: boolean = false;
  private lastKnownCursor: Position = { line: 0, column: 0 };
  private lastKnownSelection?: Range;
  private documentSelectionChangeHandler?: () => void;
  private pendingInputSnapshot?: HistorySnapshot;
  /** The run of typed (or deleted) characters that the newest undo step is collecting. */
  private typingRun: {
    kind: 'insert' | 'delete';
    startedAt: number;
    updatedAt: number;
    /** The text the run has produced so far: the next keystroke continues it only if it starts from exactly this. */
    endText: string;
    closed: boolean;
  } | null = null;
  private readonly editorInstanceId = ++EDITOR_INSTANCE_COUNTER;
  private readonly decorationHighlightStyleId =
    `editora-decoration-style-${this.editorInstanceId}`;
  private readonly decorationHighlightLimit = 1000;
  private readonly decorationLayers = new Map<string, EditorDecoration[]>();
  private readonly inlineDecorationHighlightNames = new Set<string>();
  private decorationRenderRaf: number | null = null;
  /** Bumped whenever a decoration layer changes; line and gutter decorations are re-applied only then. */
  private decorationLayersVersion = 0;
  private appliedLineDecorationsKey = '';
  private decorationMutationObserver: MutationObserver | null = null;
  private hasCustomDecorationHighlightSupport = false;
  private lastProgrammaticClipboardInsertAt = 0;
  // Tab indents in the editor, so a keyboard user who tabbed in could never tab out (WCAG 2.1.2). Escape is the
  // way out, as in other code editors: after it, the next Tab (or Shift+Tab) moves the focus on.
  private tabReleased = false;

  // Public accessors for extensions
  public getTextModel(): TextModel {
    return this.textModel;
  }

  public getView(): View {
    return this.view;
  }

  public getConfig(): EditorConfig {
    return { ...this.config };
  }



  constructor(container: HTMLElement, config: EditorConfig = {}) {
    this.config = {
      value: '',
      theme: 'default',
      readOnly: false,
      tabSize: 2,
      lineWrapping: false,
      lineNumbers: true,
      ...config
    };

    // Initialize text model
    this.textModel = new TextModel(this.config.value);

    // Initialize view
    this.view = new View(container);
    this.view.setTabSize(this.config.tabSize || 2);
    this.view.setLineWrapping(!!this.config.lineWrapping);
    this.view.setLineNumbersVisible(this.config.lineNumbers !== false);
    if (this.config.ariaLabel) this.view.setAccessibleName(this.config.ariaLabel);
    this.hasCustomDecorationHighlightSupport = this.detectCustomHighlightSupport();
    this.observeDecorationRelevantMutations();

    // Setup event handlers
    this.setupEventHandlers();

    // Load initial extensions
    if (this.config.extensions) {
      this.config.extensions.forEach(ext => this.addExtension(ext));
    }

    // Apply initial theme
    this.setTheme(this.config.theme!);

    // Apply read-only state
    this.view.setReadOnly(this.config.readOnly || false);

    // Render initial text (use highlighting if available)
    this.renderTextWithHighlight(this.textModel.getText());

    // Register built-in commands
    this.registerBuiltInCommands();
  }

  // Register built-in editor commands like undo/redo/insertTab
  private registerBuiltInCommands(): void {
    this.registerCommand('undo', () => this.undo());
    this.registerCommand('redo', () => this.redo());
    this.registerCommand('insertTab', () => this.insertTab());
    this.registerCommand('outdent', () => {
      this.shiftSelectedLines(true);
    });
    // Provide a default 'save' command so consumers can call it even if not wired.
    // Default 'save' command: emit a 'save' event so consumers can listen via `on('save', ...)`.
    this.registerCommand('save', () => {
      this.emit('save');
    });
  }

  // Get keymap extension if available
  getKeymapExtension(): any {
    return this.extensions.get('keymap');
  }

  // Setup DOM event handlers
  private setupEventHandlers(): void {
    const contentElement = this.view.getContentElement();

    // Capture pre-edit selection state before the browser mutates the
    // contenteditable DOM so undo snapshots reflect the actual previous state.
    contentElement.addEventListener('beforeinput', (event: InputEvent) => {
      if (this.suppressHistory || this.config.readOnly) {
        this.pendingInputSnapshot = undefined;
        return;
      }

      if (
        event.inputType === 'insertFromPaste' ||
        event.inputType === 'insertFromPasteAsQuotation' ||
        event.inputType === 'insertFromDrop'
      ) {
        const dataTransfer = (event as InputEvent & {
          dataTransfer?: DataTransfer | null;
        }).dataTransfer;
        const text = this.getPlainTextFromDataTransfer(dataTransfer);

        if (text.length === 0) {
          return;
        }

        event.preventDefault();
        this.pendingInputSnapshot = undefined;

        if (Date.now() - this.lastProgrammaticClipboardInsertAt < 80) {
          return;
        }

        this.insertClipboardText(text);
        return;
      }

      if (
        event.inputType === 'insertParagraph' ||
        event.inputType === 'insertLineBreak'
      ) {
        event.preventDefault();
        this.pendingInputSnapshot = undefined;
        this.insertNewLine();
        return;
      }

      // While an IME composition is active, Backspace/Delete edit the composition itself;
      // taking them over would delete document text underneath it.
      if (!event.isComposing) {
        const backwardUnit = EditorCore.deletionUnit(event.inputType, 'Backward');
        if (backwardUnit) {
          event.preventDefault();
          this.pendingInputSnapshot = undefined;
          this.deleteBackward(backwardUnit);
          return;
        }

        const forwardUnit = EditorCore.deletionUnit(event.inputType, 'Forward');
        if (forwardUnit) {
          event.preventDefault();
          this.pendingInputSnapshot = undefined;
          this.deleteForward(forwardUnit);
          return;
        }
      }

      if (event.inputType === 'deleteByCut') {
        event.preventDefault();
        this.pendingInputSnapshot = undefined;
        this.deleteSelection();
        return;
      }

      if (
        event.inputType === 'insertText' &&
        typeof event.data === 'string' &&
        !event.isComposing
      ) {
        event.preventDefault();
        this.pendingInputSnapshot = undefined;
        this.replaceSelectionWithText(event.data);
        return;
      }

      this.pendingInputSnapshot = this.captureHistorySnapshot();
    });

    contentElement.addEventListener('paste', (event: ClipboardEvent) => {
      if (this.config.readOnly) {
        event.preventDefault();
        return;
      }

      if (Date.now() - this.lastProgrammaticClipboardInsertAt < 80) {
        event.preventDefault();
        return;
      }

      const text = this.getPlainTextFromDataTransfer(event.clipboardData);
      if (text.length === 0) {
        return;
      }

      event.preventDefault();
      this.insertClipboardText(text);
    });

    // Copy and cut put the source text on the clipboard. Left to the browser they copied what is on screen, and a
    // folded block is on screen as its label (" … 3 lines … "): Cut then removed the code and kept only the label.
    const copySelection = (event: ClipboardEvent, cut: boolean) => {
      if (!event.clipboardData) return;
      const selection = this.view.getSelectionOffsets();
      if (!selection.isInEditor || selection.isCollapsed) return;
      const from = Math.min(selection.startOffset, selection.endOffset);
      const to = Math.max(selection.startOffset, selection.endOffset);
      event.clipboardData.setData('text/plain', this.textModel.getText().slice(from, to));
      event.preventDefault();
      if (cut && !this.config.readOnly) {
        this.pendingInputSnapshot = undefined;
        this.replaceOffsetsWithText(from, to, '');
      }
    };
    contentElement.addEventListener('copy', (event: ClipboardEvent) => copySelection(event, false));
    contentElement.addEventListener('cut', (event: ClipboardEvent) => copySelection(event, true));

    // Handle input changes
    contentElement.addEventListener('input', () => {
      const newText = this.view.getText();
      const oldText = this.textModel.getText();

      if (newText !== oldText) {
        if (!this.suppressHistory) {
          const edit = EditorCore.describeEdit(oldText, newText);
          this.recordUndoStep(
            this.pendingInputSnapshot ?? this.captureHistorySnapshot(oldText),
            edit.removedLength,
            edit.inserted,
            newText,
          );
        }
        this.pendingInputSnapshot = undefined;

        this.textModel.setText(newText);
        this.view.syncTrailingNewlineMarkerForText(newText);
        if (this.hasRenderedFoldPlaceholders()) {
          this.clearPendingHighlightRender();
        } else {
          // Debounce re-render to avoid frequent DOM replacements during fast typing.
          this.clearPendingHighlightRender();
          this.highlightTimeout = setTimeout(() => {
            // Race guard: a key event can land near timeout boundary and mutate the DOM
            // before input/model sync settles. Always reconcile with live DOM before render.
            const latestText = this.view.getText();
            if (latestText !== this.textModel.getText()) {
              this.textModel.setText(latestText);
            }
            // When typing, don't force selection restore; keep caret where the browser placed it.
            this.renderTextWithHighlight(this.textModel.getText(), false);
            this.highlightTimeout = null;
          }, 300);
        }

        this.updateLineNumbers();
        this.emit('change', [{ range: this.getFullRange(), text: newText, oldText }]);
      } else {
        this.pendingInputSnapshot = undefined;
      }
    });

    // Handle selection changes at the document level. `selectionchange`
    // does not fire reliably on contenteditable roots themselves.
    this.documentSelectionChangeHandler = () => {
      const selectionState = this.syncSelectionCacheFromView();
      if (!selectionState.isInEditor) {
        return;
      }

      const position = selectionState.cursor ?? this.lastKnownCursor;
      this.emit('cursor', {
        position,
        anchor: selectionState.range?.start ?? position,
      });
      this.emit('selection', selectionState.isCollapsed ? undefined : selectionState.range);
    };
    document.addEventListener('selectionchange', this.documentSelectionChangeHandler);

    // Handle keyboard events
    contentElement.addEventListener('blur', () => {
      this.tabReleased = false;
    });

    contentElement.addEventListener('keydown', (e) => {
      // Moving the caret ends the run of typing: what is typed next is a step of its own.
      if (/^(Arrow(Left|Right|Up|Down)|Home|End|Page(Up|Down))$/.test(e.key)) this.closeTypingRun();
      this.emit('keydown', e);

      // After Escape, one Tab (or Shift+Tab) is left to the browser, which moves the focus. Any other key
      // takes the Tab key back; the modifier keys on their own do not count as one.
      if (e.key === 'Tab' && this.tabReleased && !e.ctrlKey && !e.metaKey && !e.altKey) {
        this.tabReleased = false;
        return;
      }
      if (e.key !== 'Escape' && e.key !== 'Shift' && e.key !== 'Control' && e.key !== 'Alt' && e.key !== 'Meta') {
        this.tabReleased = false;
      }

      const extensions = Array.from(this.extensions.values()).reverse();
      for (const extension of extensions) {
        if (extension.onKeyDown && extension.onKeyDown(e) === false) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }

      // An Escape that nothing handled (a menu or the find panel closing on it would have) lets go of Tab.
      if (e.key === 'Escape' && !e.defaultPrevented) {
        this.tabReleased = true;
      }

      // Handle Tab key directly to ensure consistent insertion
      if (e.key === 'Tab' && !this.config.readOnly) {
        // Over a multi-line selection Tab indents the lines (and Shift+Tab outdents) instead of
        // replacing the selected text with spaces, which destroyed it.
        if (e.shiftKey) {
          this.shiftSelectedLines(true);
        } else {
          this.insertTab();
        }
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Plain Backspace/Delete are handled here for consistency. A modified one (Alt/Ctrl:
      // delete word, Cmd: delete to line edge) or one during IME composition is left to the
      // browser, whose beforeinput event (deleteWordBackward, deleteSoftLineBackward, ...) is
      // handled above - this used to delete a single character for all of them.
      const isModifiedDelete = e.altKey || e.ctrlKey || e.metaKey;
      const isComposingKey = e.isComposing || e.keyCode === 229;

      if (e.key === 'Backspace' && !this.config.readOnly && !isModifiedDelete && !isComposingKey) {
        this.deleteBackward();
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (e.key === 'Delete' && !this.config.readOnly && !isModifiedDelete && !isComposingKey) {
        this.deleteForward();
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Handle Enter through the text model so DOM, selection, and scroll stay in sync.
      if (e.key === 'Enter' && !this.config.readOnly) {
        this.insertNewLine();
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    });

    // Handle mouse events
    contentElement.addEventListener('mousedown', (e) => {
      this.closeTypingRun();
      this.emit('mousedown', e);

      // Let extensions handle the event
      const extensions = Array.from(this.extensions.values()).reverse();
      for (const extension of extensions) {
        if (extension.onMouseDown && extension.onMouseDown(e) === false) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }
    });

    contentElement.addEventListener('contextmenu', (e) => {
      this.emit('contextmenu', e);

      const extensions = Array.from(this.extensions.values()).reverse();
      for (const extension of extensions) {
        if (extension.onContextMenu && extension.onContextMenu(e) === false) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }
    });

    // Handle focus/blur
    contentElement.addEventListener('focus', () => {
      this.emit('focus');
    });

    contentElement.addEventListener('blur', () => {
      this.emit('blur');
    });
  }

  // Update line numbers display
  private updateLineNumbers(): void {
    const lineCount = this.textModel.getLineCount();
    this.view.updateLineNumbers(lineCount);
  }

  // Get full range of document
  private getFullRange(): Range {
    return {
      start: { line: 0, column: 0 },
      end: {
        line: this.textModel.getLineCount() - 1,
        column: this.textModel.getLine(this.textModel.getLineCount() - 1).length
      }
    };
  }

  // Emit events to listeners
  private emit<K extends keyof EditorEvents>(event: K, ...args: Parameters<EditorEvents[K]>): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach(listener => listener(...args));
    }
  }

  // State management
  getValue(): string {
    return this.textModel.getText();
  }

  setValue(value: string): void {
    const old = this.textModel.getText();
    // A new value is an undo step of its own. It used to leave no step, so Undo after it restored the state before
    // the last typing instead, and what had been typed just before setValue() could not be reached again.
    // (Undo and Redo set their text through here too, with history suppressed.)
    if (!this.suppressHistory && value !== old) {
      this.pushUndoSnapshot(this.captureHistorySnapshot(old));
      this.typingRun = null;
    }
    this.textModel.setText(value);
    // When setting programmatically, avoid automatic selection restore so callers
    // can manage caret/selection themselves (e.g., undo/redo).
    this.renderTextWithHighlight(value, false);
    this.updateLineNumbers();
    this.emit('change', [{ range: this.getFullRange(), text: value, oldText: old }]);
  }

  getState(): EditorState {
    return {
      text: this.getValue(),
      cursor: this.getCursor(),
      selection: this.getSelection(),
      readOnly: this.config.readOnly || false,
      theme: this.currentTheme
    };
  }

  // Cursor & Selection
  getCursor(): Cursor {
    const selectionState = this.syncSelectionCacheFromView();
    const position = selectionState.cursor ?? this.lastKnownCursor;
    return {
      position,
      anchor: selectionState.range?.start ?? position
    };
  }

  setCursor(position: Position): void {
    const text = this.textModel.getText();
    const safePosition = this.clampPositionToText(position, text);
    const offset = this.positionToOffsetInText(safePosition, text);
    this.lastKnownCursor = safePosition;
    this.lastKnownSelection = undefined;
    this.view.setSelectionOffsets(offset);
    this.emit('cursor', this.getCursor());
  }

  getSelection(): Range | undefined {
    const selectionState = this.syncSelectionCacheFromView();
    if (!selectionState.isInEditor || selectionState.isCollapsed) {
      return undefined;
    }
    return selectionState.range;
  }

  setSelection(range: Range): void {
    const text = this.textModel.getText();
    const normalizedRange = this.normalizeRange({
      start: this.clampPositionToText(range.start, text),
      end: this.clampPositionToText(range.end, text),
    });
    const startOffset = this.positionToOffsetInText(normalizedRange.start, text);
    const endOffset = this.positionToOffsetInText(normalizedRange.end, text);
    this.lastKnownSelection = normalizedRange;
    this.lastKnownCursor = normalizedRange.end;
    this.view.setSelectionOffsets(startOffset, endOffset);
    this.emit('selection', normalizedRange);
  }

  // Configuration
  setTheme(theme: string): void {
    this.currentTheme = theme;
    // Basic theme support - can be extended
    const dark = theme === 'dark';
    const themeVars: Record<string, string> = {
      'editor-background': dark ? '#1e1e1e' : '#ffffff',
      'editor-foreground': dark ? '#f8f9fa' : '#1a1a1a',
      'editor-gutter-background': dark ? '#252526' : '#f8f9fa',
      // muted text must read on the editor and on a tinted (active, hovered) row: 4.5:1 or better
      'editor-gutter-foreground': dark ? '#a6a6ab' : '#5c6066',
      'editor-gutter-border': dark ? '#3e3e42' : '#e1e5e9',
      // overlays (completion, find, go to line, menus): a raised surface with a hairline and a soft shadow
      'editor-surface': dark ? '#262629' : '#ffffff',
      'editor-surface-hover': dark ? '#2f2f34' : '#f3f4f6',
      'editor-border-strong': dark ? '#505057' : '#cfd4da',
      'editor-accent': dark ? '#4da3ff' : '#0b63c4',
      'editor-accent-soft': dark ? 'rgba(77, 163, 255, 0.16)' : 'rgba(11, 99, 196, 0.10)',
      'editor-accent-contrast': dark ? '#0b1b2b' : '#ffffff',
      'editor-shadow': dark ? '0 12px 32px rgba(0, 0, 0, 0.5), 0 2px 6px rgba(0, 0, 0, 0.35)' : '0 12px 32px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.08)'
    };
    this.view.applyTheme(themeVars);
    // Notify syntax highlighting extension (if present)
    const sh = this.extensions.get('syntax-highlighting') as any;
    if (sh && typeof sh.setTheme === 'function') {
      try {
        sh.setTheme(theme === 'dark' ? 'dark' : 'light');
        // Re-render current text with new theme colors
        this.renderTextWithHighlight(this.textModel.getText());
      } catch (e) {
        // silently ignore extension errors
        console.warn('Error applying theme to syntax-highlighting extension', e);
      }
    }
  }

  setReadOnly(readOnly: boolean): void {
    this.config.readOnly = readOnly;
    this.view.setReadOnly(readOnly);
  }

  // Extensions & Commands
  addExtension(extension: EditorExtension): void {
    if (this.extensions.has(extension.name)) {
      throw new Error(`Extension '${extension.name}' already exists`);
    }

    this.extensions.set(extension.name, extension);
    extension.setup(this);
    // If syntax-highlighting added, re-render current content using it
    if (extension.name === 'syntax-highlighting') {
      const ext: any = extension as any;
      if (typeof ext.highlightHTML === 'function') {
        this.renderTextWithHighlight(this.textModel.getText());
      }
    }
  }

  removeExtension(name: string): void {
    const extension = this.extensions.get(name);
    if (extension && extension.destroy) {
      extension.destroy();
    }
    this.extensions.delete(name);
  }

  executeCommand(name: string, ...args: any[]): void {
    const command = this.commands.get(name);
    if (command) {
      command(...args);
    } else {
      console.warn(`Command '${name}' not found`);
    }
  }

  // Register a command
  registerCommand(name: string, handler: Function): void {
    this.commands.set(name, handler);
  }

  setDecorations(layer: string, decorations: EditorDecoration[]): void {
    const normalizedLayer = layer.trim();
    if (!normalizedLayer) {
      throw new Error('Decoration layer name must not be empty');
    }

    this.decorationLayersVersion += 1;
    if (!Array.isArray(decorations) || decorations.length === 0) {
      this.decorationLayers.delete(normalizedLayer);
      this.scheduleDecorationRender();
      return;
    }

    this.decorationLayers.set(
      normalizedLayer,
      decorations.map((decoration) => this.cloneDecoration(decoration)),
    );
    this.scheduleDecorationRender();
  }

  clearDecorations(layer?: string): void {
    this.decorationLayersVersion += 1;
    if (typeof layer === 'string') {
      this.decorationLayers.delete(layer.trim());
    } else {
      this.decorationLayers.clear();
    }
    this.scheduleDecorationRender();
  }

  getDecorations(layer?: string): EditorDecoration[] {
    if (typeof layer === 'string') {
      return (this.decorationLayers.get(layer.trim()) || []).map((decoration) =>
        this.cloneDecoration(decoration),
      );
    }

    const decorations: EditorDecoration[] = [];
    for (const layerDecorations of this.decorationLayers.values()) {
      decorations.push(
        ...layerDecorations.map((decoration) => this.cloneDecoration(decoration)),
      );
    }
    return decorations;
  }

  // Search & Navigation
  search(query: string, options: Partial<SearchOptions> = {}): SearchResult[] {
    if (!query) return [];

    const opts: SearchOptions = {
      query,
      caseSensitive: false,
      wholeWord: false,
      regex: false,
      ...options
    };

    const results: SearchResult[] = [];
    const rawText = this.textModel.getText();
    const { normalizedText: text, normalizedToRawOffsets } =
      this.buildSearchTextAndOffsetMap(rawText);

    const searchText = opts.caseSensitive ? text : text.toLowerCase();
    const searchQuery = opts.caseSensitive ? query : query.toLowerCase();

    if (opts.regex) {
      let regex: RegExp;
      try {
        regex = new RegExp(query, opts.caseSensitive ? 'g' : 'gi');
      } catch {
        return [];
      }
      let match;
      while ((match = regex.exec(text)) !== null) {
        const matched = match[0] ?? '';
        if (matched.length === 0) {
          regex.lastIndex = match.index + 1;
          continue;
        }
        const startOffset = match.index;
        const endOffset = match.index + matched.length;
        if (opts.wholeWord && !this.isWholeWordBoundary(text, startOffset, endOffset)) {
          continue;
        }
        this.pushSearchResultFromOffsets(
          results,
          startOffset,
          endOffset,
          text,
          normalizedToRawOffsets,
        );
        const result = results[results.length - 1];
        result.groups = match.slice(1);
        if (match.groups) result.namedGroups = { ...match.groups };
      }
    } else {
      let index = 0;
      let startIndex = searchText.indexOf(searchQuery, index);

      while (startIndex !== -1) {
        const endIndex = startIndex + searchQuery.length;
        if (!opts.wholeWord || this.isWholeWordBoundary(text, startIndex, endIndex)) {
          this.pushSearchResultFromOffsets(
            results,
            startIndex,
            endIndex,
            text,
            normalizedToRawOffsets,
          );
          index = endIndex;
        } else {
          index = startIndex + 1;
        }
        startIndex = searchText.indexOf(searchQuery, index);
      }
    }

    return results;
  }

  private pushSearchResultFromOffsets(
    results: SearchResult[],
    startOffset: number,
    endOffset: number,
    text: string,
    normalizedToRawOffsets: number[],
  ): void {
    const rawStartOffset =
      normalizedToRawOffsets[startOffset] ?? startOffset;
    const rawEndOffset =
      normalizedToRawOffsets[endOffset] ?? rawStartOffset;
    const startPos = this.textModel.offsetToPosition(rawStartOffset);
    const endPos = this.textModel.offsetToPosition(rawEndOffset);
    results.push({
      range: { start: startPos, end: endPos },
      match: text.substring(startOffset, endOffset),
    });
  }

  private isWholeWordBoundary(text: string, start: number, end: number): boolean {
    const prev = start > 0 ? text[start - 1] : '';
    const next = end < text.length ? text[end] : '';
    return !this.isWordChar(prev) && !this.isWordChar(next);
  }

  private isWordChar(ch: string): boolean {
    return /^[A-Za-z0-9_]$/.test(ch);
  }

  private buildSearchTextAndOffsetMap(rawText: string): {
    normalizedText: string;
    normalizedToRawOffsets: number[];
  } {
    const normalizedChars: string[] = [];
    const normalizedToRawOffsets: number[] = [0];

    let normalizedOffset = 0;
    for (let i = 0; i < rawText.length; i++) {
      const ch = rawText[i];
      if (ch === '\u200B' || ch === EditorCore.CURSOR_SENTINEL) {
        continue;
      }
      normalizedChars.push(ch);
      normalizedOffset += 1;
      normalizedToRawOffsets[normalizedOffset] = i + 1;
    }

    normalizedToRawOffsets[normalizedOffset] = rawText.length;
    return {
      normalizedText: normalizedChars.join(''),
      normalizedToRawOffsets,
    };
  }

  replace(range: Range, text: string): void {
    const old = this.getValue();
    if (!this.suppressHistory) {
      this.pushUndoSnapshot(this.captureHistorySnapshot(old));
    }

    const change = this.textModel.replaceRange(range, text);
    // Programmatic replace should not let render-time caret restoration
    // (and related ensureCaretVisible) interfere with search replace scrolling.
    this.expectingProgrammaticCursor = true;
    this.renderTextWithHighlight(this.getValue(), false);
    this.expectingProgrammaticCursor = false;
    this.emit('change', [change]);
  }

  replaceAll(query: string, replacement: string, options: Partial<SearchOptions> = {}): number {
    const results = this.search(query, options);
    if (results.length === 0) return 0;

    // One Replace All is one user action: a single undo snapshot, a single render and a
    // single change event. Calling replace() per match pushed N snapshots (N Undo presses to
    // revert) and re-highlighted the whole document N times.
    if (!this.suppressHistory) {
      this.pushUndoSnapshot(this.captureHistorySnapshot(this.getValue()));
    }

    const changes: ReturnType<TextModel['replaceRange']>[] = [];
    // Process in reverse order to maintain positions
    for (let i = results.length - 1; i >= 0; i--) {
      const text = options.regex ? expandSearchReplacement(replacement, results[i]) : replacement;
      changes.push(this.textModel.replaceRange(results[i].range, text));
    }

    this.expectingProgrammaticCursor = true;
    this.renderTextWithHighlight(this.getValue(), false);
    this.expectingProgrammaticCursor = false;
    this.emit('change', changes);

    return results.length;
  }

  // Folding (basic implementation)
  fold(range: Range): void {
    this.clearPendingHighlightRender();
    const normalized = this.normalizeRange(range);
    if (
      normalized.start.line === normalized.end.line &&
      normalized.start.column === normalized.end.column
    ) {
      return;
    }

    const existingIndex = this.folds.findIndex((fold) =>
      this.isSameFoldRange(fold, normalized),
    );
    const fold: FoldRange = {
      start: normalized.start,
      end: normalized.end,
      collapsed: true,
      level: 0
    };

    if (existingIndex !== -1) {
      this.folds[existingIndex] = fold;
    } else {
      this.folds.push(fold);
      this.folds.sort((a, b) => this.comparePositions(a.start, b.start));
    }
  }

  unfold(range: Range): void {
    this.clearPendingHighlightRender();
    const normalized = this.normalizeRange(range);
    this.folds = this.folds.filter(f =>
      !this.isSameFoldRange(f, normalized)
    );
  }

  getFolds(): FoldRange[] {
    return [...this.folds];
  }

  // Utilities
  focus(): void {
    this.view.focus();
  }

  blur(): void {
    this.view.blur();
  }

  // Render text using syntax highlighting extension if available
  // If `restoreSelection` is true (default), the method captures current selection/caret
  // and restores it after updating the DOM. Callers that will explicitly set the caret
  // should pass `false` to avoid stomping programmatic cursor changes.
  private renderTextWithHighlight(text: string, restoreSelection: boolean = true): void {
    const sh = this.extensions.get('syntax-highlighting') as any;
    if (sh && typeof sh.highlightHTML === 'function') {
      try {
        const supportsOverlayHighlight =
          typeof this.view.setHighlightHTML === 'function';

        if (supportsOverlayHighlight) {
          // Writes only the lines that differ from what the editable DOM holds (and replaces fold placeholders,
          // which are never what a line holds), so a keystroke re-lays out one line, not the document.
          this.view.setSourceText(text);
          if (this.highlightChangedLines(sh, text)) {
            this.view.syncTrailingNewlineMarkerForText(text);
            this.scheduleDecorationRender();
            return;
          }
          this.cancelFullHighlight();
          const html =
            typeof sh.highlight === 'function'
              ? sh.highlight(text)
              : sh.highlightHTML(text);
          let lineCount = 1;
          for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) lineCount += 1;
          this.view.setHighlightHTML(html, lineCount);
          this.highlightedText = text;
          this.highlightedLines = null;
          this.highlightLanguage =
            typeof sh.lineSafeLanguage === 'function' && typeof sh.highlight === 'function'
              ? sh.lineSafeLanguage(text)
              : null;
          this.highlightContext = typeof sh.highlightContextKey === 'function' ? sh.highlightContextKey() : '';
          this.view.syncTrailingNewlineMarkerForText(text);
          this.scheduleDecorationRender();
          return;
        }

        // Decide whether we should auto-preserve caret even when callers request
        // `restoreSelection = false`. We want to preserve the caret for user-driven
        // background highlight updates (debounced input), but avoid clobbering
        // when a caller is about to set the cursor programmatically (e.g. insertTab).
        const shouldAutoPreserve = !restoreSelection && !this.expectingProgrammaticCursor;

        let sel: Range | undefined;
        let cursorOffset: number | undefined;
        let anchorOffset: number | undefined;
        let focusOffset: number | undefined;
        const selectionState = this.view.getSelectionState();
        const canRestoreLiveSelection =
          selectionState.isInEditor && !!selectionState.cursor;

        if ((restoreSelection || shouldAutoPreserve) && canRestoreLiveSelection) {
          sel = selectionState.isCollapsed ? undefined : selectionState.range;
          cursorOffset = this.textModel.positionToOffset(selectionState.cursor!);
          if (sel) {
            anchorOffset = this.textModel.positionToOffset(sel.start);
            focusOffset = this.textModel.positionToOffset(sel.end);
          }
        }

        const shouldUseSentinel =
          canRestoreLiveSelection &&
          (restoreSelection || shouldAutoPreserve) &&
          !sel &&
          cursorOffset !== undefined &&
          this.hasCollapsedSelectionInEditor();
        const sourceForRender = shouldUseSentinel
          ? this.insertSentinelAtOffset(text, cursorOffset!)
          : text;

        const html =
          typeof sh.highlight === 'function'
            ? sh.highlight(sourceForRender)
            : sh.highlightHTML(sourceForRender);
        // Render highlights into the overlay to avoid replacing the editable DOM
        if (typeof (this.view as any).setHighlightHTML === 'function') {
          (this.view as any).setHighlightHTML(html);
        } else {
          // Fallback: set innerHTML on content area (legacy)
          this.view.setHTML(html);
        }
        // Keep trailing-newline marker authoritative from source text, not rendered HTML.
        // Some highlight outputs can normalize trailing newline markup and drop the marker state.
        this.view.syncTrailingNewlineMarkerForText(text);

        // Restore selection/caret on next animation frame after DOM updates settle.
        if ((restoreSelection || shouldAutoPreserve) && canRestoreLiveSelection) {
          requestAnimationFrame(() => {
            try {
              if (shouldUseSentinel && this.restoreCursorFromSentinel()) {
                this.view.ensureCaretVisible();
                return;
              }

              if (sel && (anchorOffset !== undefined || focusOffset !== undefined)) {
                const a = anchorOffset !== undefined ? anchorOffset : cursorOffset!;
                const f = focusOffset !== undefined ? focusOffset : cursorOffset!;
                const start = Math.min(a, f);
                const end = Math.max(a, f);
                const startPos = this.textModel.offsetToPosition(start);
                const endPos = this.textModel.offsetToPosition(end);
                this.view.setSelectionRange({ start: startPos, end: endPos });
              } else if (cursorOffset !== undefined) {
                const pos = this.textModel.offsetToPosition(cursorOffset);
                this.view.setCursorPosition(pos);
              }
            } catch (e) {
              // ignore any conversion errors; don't break rendering
            }
          });
        }

        this.scheduleDecorationRender();
        return;
      } catch (e) {
        console.warn('Syntax highlighting failed, falling back to plain text', e);
      }
    }

    // Fallback to plain text
    this.view.setText(text);
    this.scheduleDecorationRender();
  }

  /**
   * In a long document, highlights only the lines an edit changed and leaves the rest of the overlay alone; the whole
   * document follows once the typing pauses, which corrects anything a few lines cannot know on their own (a "/*"
   * just typed that turns the lines below into a comment). Returns false when the full highlight is needed now.
   */
  private highlightChangedLines(sh: any, text: string): boolean {
    if (
      text.length < LINE_HIGHLIGHT_MIN_LENGTH ||
      this.highlightedText === null ||
      text === this.highlightedText ||
      this.highlightLanguage === null ||
      typeof sh.highlightFragment !== 'function' ||
      typeof sh.highlightContextKey !== 'function' ||
      sh.highlightContextKey() !== this.highlightContext
    ) {
      return false;
    }

    const previous = this.highlightedLines ?? this.highlightedText.split('\n');
    if (this.view.getHighlightLineCount() !== previous.length) return false;
    const lines = text.split('\n');
    const shared = Math.min(previous.length, lines.length);
    let head = 0;
    while (head < shared && previous[head] === lines[head]) head += 1;
    let tail = 0;
    while (tail < shared - head && previous[previous.length - 1 - tail] === lines[lines.length - 1 - tail]) tail += 1;
    const changed = lines.slice(head, lines.length - tail);
    if (changed.length > LINE_HIGHLIGHT_MAX_LINES || previous.length - tail - head > LINE_HIGHLIGHT_MAX_LINES) {
      return false;
    }

    const carried = this.view.getHighlightLineStartTags(head);
    let html: string[];
    let startTags: string[];
    if (carried) {
      // Inside a token that spans lines (a block comment, a template string): the lines keep its colour.
      const closers = (carried.match(/<([A-Za-z][\w-]*)/g) ?? [])
        .map((tag) => `</${tag.slice(1)}>`)
        .reverse()
        .join('');
      html = changed.map((line) => `${carried}${EditorCore.escapeHtml(line)}${closers}`);
      startTags = changed.map(() => carried);
    } else {
      ({ lines: html, startTags } = View.splitHtmlLines(sh.highlightFragment(changed.join('\n'), this.highlightLanguage)));
      if (html.length !== changed.length) return false;
    }

    this.view.replaceHighlightLines(head, previous.length - tail - head, html, startTags);
    this.highlightedText = text;
    this.highlightedLines = lines;
    this.scheduleFullHighlight();
    return true;
  }

  private static escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private scheduleFullHighlight(): void {
    this.cancelFullHighlight();
    this.fullHighlightTimer = setTimeout(() => {
      this.fullHighlightTimer = null;
      if (this.isDestroyed) return;
      // Forget what is shown so the next render highlights everything, then render the current text.
      this.highlightedText = null;
      this.renderTextWithHighlight(this.textModel.getText(), false);
    }, FULL_HIGHLIGHT_DELAY_MS);
  }

  private cancelFullHighlight(): void {
    if (this.fullHighlightTimer !== null) {
      clearTimeout(this.fullHighlightTimer);
      this.fullHighlightTimer = null;
    }
  }

  private hasCollapsedSelectionInEditor(): boolean {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) {
      return false;
    }

    const range = selection.getRangeAt(0);
    const contentEl = this.view.getContentElement();
    return contentEl.contains(range.commonAncestorContainer);
  }

  private getCollapsedSelectionOffsetInEditor(): number | undefined {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) {
      return undefined;
    }

    const range = selection.getRangeAt(0);
    const contentEl = this.view.getContentElement();
    if (!contentEl.contains(range.commonAncestorContainer)) {
      return undefined;
    }

    const preCaretRange = range.cloneRange();
    preCaretRange.selectNodeContents(contentEl);
    preCaretRange.setEnd(range.endContainer, range.endOffset);
    return this.stripVirtualMarkers(preCaretRange.toString()).length;
  }

  private stripVirtualMarkers(value: string): string {
    return value.replace(/\u200B/g, '').split(EditorCore.CURSOR_SENTINEL).join('');
  }

  private insertSentinelAtOffset(text: string, offset: number): string {
    const boundedOffset = Math.max(0, Math.min(offset, text.length));
    return (
      text.slice(0, boundedOffset) +
      EditorCore.CURSOR_SENTINEL +
      text.slice(boundedOffset)
    );
  }

  private restoreCursorFromSentinel(): boolean {
    const contentEl = this.view.getContentElement();
    const selection = window.getSelection();

    const walker = document.createTreeWalker(contentEl, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    let targetNode: Node | null = null;
    let targetOffset = 0;

    while (node) {
      const text = node.textContent ?? '';
      const index = text.indexOf(EditorCore.CURSOR_SENTINEL);
      if (index !== -1) {
        if (!targetNode) {
          targetNode = node;
          targetOffset = index;
        }
        (node as Text).textContent = text.split(EditorCore.CURSOR_SENTINEL).join('');
      }
      node = walker.nextNode();
    }

    if (!targetNode || !selection) return false;

    try {
      const range = document.createRange();
      range.setStart(targetNode, targetOffset);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    } catch {
      return false;
    }
  }

  destroy(): void {
    if (this.isDestroyed) return;

    this.isDestroyed = true;

    if (this.highlightTimeout) {
      clearTimeout(this.highlightTimeout);
      this.highlightTimeout = null;
    }
    this.cancelFullHighlight();
    this.pendingInputSnapshot = undefined;

    if (this.documentSelectionChangeHandler) {
      document.removeEventListener('selectionchange', this.documentSelectionChangeHandler);
      this.documentSelectionChangeHandler = undefined;
    }

    if (this.decorationRenderRaf !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.decorationRenderRaf);
      this.decorationRenderRaf = null;
    }
    this.decorationMutationObserver?.disconnect();
    this.decorationMutationObserver = null;
    this.clearInlineDecorationHighlights(true);
    this.decorationLayers.clear();
    this.view.clearDecorations();

    // Destroy extensions
    for (const extension of this.extensions.values()) {
      if (extension.destroy) {
        extension.destroy();
      }
    }
    this.extensions.clear();

    // Destroy view
    this.view.destroy();

    // Clear references
    this.commands.clear();
    this.eventListeners.clear();
  }

  // History: undo/redo
  private undo(): void {
    if (this.undoStack.length === 0) return;
    const snapshot = this.undoStack.pop()!;
    this.closeTypingRun();
    const currentSnapshot = this.captureHistorySnapshot();
    this.pushSnapshot(this.redoStack, currentSnapshot);

    try {
      this.suppressHistory = true;
      // We're about to programmatically call setValue and then restore selection;
      // prevent automatic caret preservation during that render to avoid conflicts.
      this.expectingProgrammaticCursor = true;
      this.restoreHistorySnapshot(snapshot);
      setTimeout(() => { this.expectingProgrammaticCursor = false; }, 30);
    } finally {
      this.suppressHistory = false;
    }
  }

  private redo(): void {
    if (this.redoStack.length === 0) return;
    const snapshot = this.redoStack.pop()!;
    this.closeTypingRun();
    const currentSnapshot = this.captureHistorySnapshot();
    this.pushSnapshot(this.undoStack, currentSnapshot);

    try {
      this.suppressHistory = true;
      this.expectingProgrammaticCursor = true;
      this.restoreHistorySnapshot(snapshot);
      setTimeout(() => { this.expectingProgrammaticCursor = false; }, 30);
    } finally {
      this.suppressHistory = false;
    }
  }

  // Insert a tab character or spaces at current cursor
  private insertTab(): void {
    if (this.config.readOnly) return;
    // Over a multi-line selection Tab indents the lines rather than replacing the selection.
    if (this.shiftSelectedLines(false)) return;
    const tabText = ' '.repeat(this.config.tabSize || 2);
    this.replaceSelectionWithText(tabText);
  }

  /**
   * Tab / Shift+Tab over whole lines. Tab only applies when the selection spans lines (a caret
   * or single-line selection keeps the plain "insert a tab" behaviour); Shift+Tab always
   * outdents the line(s) it touches. Returns false when the caller should fall back to inserting.
   * The edit is one replace, so it is one undo step, and the selection is kept on the same text.
   */
  private shiftSelectedLines(outdent: boolean): boolean {
    if (this.config.readOnly) return false;

    const text = this.textModel.getText();
    const { startOffset, endOffset } = this.getActiveSelectionOffsets(text);
    const from = Math.min(startOffset, endOffset);
    const to = Math.max(startOffset, endOffset);
    if (!outdent && !text.slice(from, to).includes('\n')) return false;

    const indentUnit = ' '.repeat(this.config.tabSize || 2);
    const blockStart = text.lastIndexOf('\n', from - 1) + 1;
    // A selection that ends at the very start of a line does not include that line.
    const effectiveTo = to > from && text[to - 1] === '\n' ? to - 1 : to;
    const nextBreak = text.indexOf('\n', effectiveTo);
    const blockEnd = nextBreak === -1 ? text.length : nextBreak;

    const lines = text.slice(blockStart, blockEnd).split('\n');
    let firstDelta = 0;
    let totalDelta = 0;
    const shifted = lines.map((line, index) => {
      let next = line;
      if (!outdent) {
        next = line.length === 0 ? line : indentUnit + line;
      } else if (line.startsWith('\t')) {
        next = line.slice(1);
      } else {
        const leading = /^ */.exec(line)![0].length;
        next = line.slice(Math.min(leading, indentUnit.length));
      }
      const delta = next.length - line.length;
      if (index === 0) firstDelta = delta;
      totalDelta += delta;
      return next;
    });

    if (totalDelta === 0) return true; // nothing to shift (e.g. already at column 0)

    this.replaceOffsetsWithText(blockStart, blockEnd, shifted.join('\n'));

    const newFrom = Math.max(blockStart, from + firstDelta);
    const newTo = Math.max(newFrom, to + totalDelta);
    if (from === to) {
      this.setCursor(this.textModel.offsetToPosition(newFrom));
    } else {
      this.setSelection({
        start: this.textModel.offsetToPosition(newFrom),
        end: this.textModel.offsetToPosition(newTo),
      });
    }
    return true;
  }

  // Insert a newline at current cursor position
  private insertNewLine(): void {
    if (this.config.readOnly) return;
    if (this.config.autoIndent === false) {
      this.replaceSelectionWithText('\n');
      return;
    }

    // A code editor keeps the indentation: Enter used to start every new line at column 0.
    const text = this.textModel.getText();
    const { startOffset, endOffset } = this.getActiveSelectionOffsets(text);
    const from = Math.min(startOffset, endOffset);
    const to = Math.max(startOffset, endOffset);
    const lineStart = text.lastIndexOf('\n', from - 1) + 1;
    const indent = /^[ \t]*/.exec(text.slice(lineStart, from))![0];
    const unit = indent.includes('\t') ? '\t' : ' '.repeat(this.config.tabSize || 2);
    const opener = /([{[(])[ \t]*$/.exec(text.slice(lineStart, from))?.[1];
    const lineEnd = text.indexOf('\n', to);
    const closer = /^[ \t]*([}\])])/.exec(text.slice(to, lineEnd === -1 ? text.length : lineEnd))?.[1];
    const pairs: Record<string, string> = { '{': '}', '[': ']', '(': ')' };

    if (!opener) {
      this.replaceOffsetsWithText(from, to, `\n${indent}`);
      return;
    }
    if (closer && pairs[opener] === closer) {
      // Between a pair, as in "{|}": the closing bracket goes down a line, the caret onto an indented line between.
      this.replaceOffsetsWithText(from, to, `\n${indent}${unit}\n${indent}`);
      this.setCursor(this.textModel.offsetToPosition(from + 1 + indent.length + unit.length));
      return;
    }
    this.replaceOffsetsWithText(from, to, `\n${indent}${unit}`);
  }

  private deleteBackward(unit: DeletionUnit = 'char'): void {
    if (this.config.readOnly) return;
    this.deleteUsingDirection('backward', unit);
  }

  private deleteForward(unit: DeletionUnit = 'char'): void {
    if (this.config.readOnly) return;
    this.deleteUsingDirection('forward', unit);
  }

  /** Map an InputEvent.inputType to the unit it deletes, or null when it isn't a delete in that direction. */
  private static deletionUnit(inputType: string, direction: 'Backward' | 'Forward'): DeletionUnit | null {
    if (inputType === `deleteContent${direction}`) return 'char';
    if (inputType === `deleteWord${direction}`) return 'word';
    if (inputType === `deleteSoftLine${direction}` || inputType === `deleteHardLine${direction}`) return 'line';
    return null;
  }

  private deleteSelection(): void {
    if (this.config.readOnly) return;
    const currentText = this.textModel.getText();
    const { startOffset, endOffset } = this.getActiveSelectionOffsets(currentText);
    const fromOffset = Math.min(startOffset, endOffset);
    const toOffset = Math.max(startOffset, endOffset);
    if (fromOffset === toOffset) {
      return;
    }
    this.replaceOffsetsWithText(fromOffset, toOffset, '');
  }

  // Events
  on<K extends keyof EditorEvents>(event: K, handler: EditorEvents[K]): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, []);
    }
    this.eventListeners.get(event)!.push(handler);
  }

  off<K extends keyof EditorEvents>(event: K, handler?: EditorEvents[K]): void {
    if (!this.eventListeners.has(event)) return;

    const listeners = this.eventListeners.get(event)!;
    if (handler) {
      const index = listeners.indexOf(handler);
      if (index !== -1) {
        listeners.splice(index, 1);
      }
    } else {
      listeners.length = 0;
    }
  }

  private normalizeRange(range: Range): Range {
    return this.comparePositions(range.start, range.end) <= 0
      ? range
      : { start: range.end, end: range.start };
  }

  private comparePositions(a: Position, b: Position): number {
    if (a.line !== b.line) {
      return a.line - b.line;
    }
    return a.column - b.column;
  }

  private captureHistorySnapshot(text: string = this.textModel.getText()): HistorySnapshot {
    const selectionState = this.view.getSelectionState();
    const liveSelection =
      selectionState.isInEditor && !selectionState.isCollapsed
        ? selectionState.range
        : undefined;
    const liveCursor =
      selectionState.isInEditor && selectionState.cursor
        ? selectionState.cursor
        : undefined;

    const selection = liveSelection ?? this.lastKnownSelection;
    const cursor = liveCursor ?? this.lastKnownCursor;
    const safeCursor = this.clampPositionToText(cursor, text);
    const snapshot: HistorySnapshot = {
      text,
      cursorOffset: this.positionToOffsetInText(safeCursor, text),
    };

    if (selection) {
      const anchor = this.clampPositionToText(selection.start, text);
      const focus = this.clampPositionToText(selection.end, text);
      snapshot.anchorOffset = this.positionToOffsetInText(anchor, text);
      snapshot.focusOffset = this.positionToOffsetInText(focus, text);
    }

    return snapshot;
  }

  private restoreHistorySnapshot(snapshot: HistorySnapshot): void {
    this.setValue(snapshot.text);

    requestAnimationFrame(() => {
      try {
        const hasExpandedSelection =
          snapshot.anchorOffset !== undefined &&
          snapshot.focusOffset !== undefined &&
          snapshot.anchorOffset !== snapshot.focusOffset;

        if (hasExpandedSelection) {
          const start = Math.min(snapshot.anchorOffset!, snapshot.focusOffset!);
          const end = Math.max(snapshot.anchorOffset!, snapshot.focusOffset!);
          this.setSelection({
            start: this.textModel.offsetToPosition(start),
            end: this.textModel.offsetToPosition(end),
          });
          return;
        }

        this.setCursor(this.textModel.offsetToPosition(snapshot.cursorOffset));
      } catch {
        // ignore if conversion fails
      }
    });
  }

  private pushUndoSnapshot(snapshot: HistorySnapshot): void {
    this.pushSnapshot(this.undoStack, snapshot);
    this.redoStack.length = 0;
  }

  /** A change of one or two characters, nothing else replaced, is typing; anything bigger is an edit of its own. */
  private static typingKind(removedLength: number, inserted: string): 'insert' | 'delete' | null {
    if (removedLength === 0 && inserted.length > 0 && inserted.length <= 2 && !inserted.includes('\n')) return 'insert';
    if (removedLength > 0 && removedLength <= 2 && inserted.length === 0) return 'delete';
    return null;
  }

  /** What changed between two versions of the text, found from both ends. */
  private static describeEdit(oldText: string, newText: string): { removedLength: number; inserted: string } {
    const limit = Math.min(oldText.length, newText.length);
    let start = 0;
    while (start < limit && oldText.charCodeAt(start) === newText.charCodeAt(start)) start++;
    let end = 0;
    while (
      end < limit - start &&
      oldText.charCodeAt(oldText.length - 1 - end) === newText.charCodeAt(newText.length - 1 - end)
    ) {
      end++;
    }
    return { removedLength: oldText.length - start - end, inserted: newText.slice(start, newText.length - end) };
  }

  /**
   * Records the state before an edit as an undo step, unless the edit continues the typing (or deleting) the
   * newest step is already collecting: then one Undo takes back the whole word, not one letter. A space or a
   * line end finishes a word (it stays with the word before it); a pause, a click, a caret key, Undo and Redo
   * start a new step.
   */
  private recordUndoStep(previous: HistorySnapshot, removedLength: number, inserted: string, newText: string): void {
    const kind = EditorCore.typingKind(removedLength, inserted);
    const now = Date.now();
    const endsWord = kind === 'insert' && /\s/.test(inserted);
    const run = this.typingRun;

    if (
      kind &&
      run &&
      run.kind === kind &&
      !run.closed &&
      run.endText === previous.text &&
      now - run.updatedAt <= TYPING_RUN_PAUSE_MS &&
      now - run.startedAt <= TYPING_RUN_MAX_MS
    ) {
      run.endText = newText;
      run.updatedAt = now;
      if (endsWord) run.closed = true;
      return;
    }

    this.pushUndoSnapshot(previous);
    this.typingRun = kind ? { kind, startedAt: now, updatedAt: now, endText: newText, closed: endsWord } : null;
  }

  private closeTypingRun(): void {
    if (this.typingRun) this.typingRun.closed = true;
  }

  private pushSnapshot(stack: HistorySnapshot[], snapshot: HistorySnapshot): void {
    stack.push(snapshot);
    if (stack.length > MAX_UNDO_STEPS) {
      stack.shift();
    }
  }

  private clampPositionToText(position: Position, text: string): Position {
    // Usually the text is the document itself: then its lines are at hand instead of splitting it again.
    if (text === this.textModel.getText()) {
      const lineCount = this.textModel.getLineCount();
      const safeLine = Math.max(0, Math.min(position.line, lineCount - 1));
      return { line: safeLine, column: Math.max(0, Math.min(position.column, this.textModel.getLine(safeLine).length)) };
    }
    const lines = text.split('\n');
    const safeLine = Math.max(0, Math.min(position.line, lines.length - 1));
    const safeColumn = Math.max(
      0,
      Math.min(position.column, lines[safeLine]?.length ?? 0),
    );
    return {
      line: safeLine,
      column: safeColumn,
    };
  }

  private positionToOffsetInText(position: Position, text: string): number {
    const safe = this.clampPositionToText(position, text);
    if (text === this.textModel.getText()) {
      return this.textModel.positionToOffset(safe);
    }
    const lines = text.split('\n');
    let offset = 0;
    for (let i = 0; i < safe.line; i++) {
      offset += (lines[i]?.length ?? 0) + 1;
    }
    return offset + safe.column;
  }

  private clearPendingHighlightRender(): void {
    if (this.highlightTimeout) {
      clearTimeout(this.highlightTimeout);
      this.highlightTimeout = null;
    }
  }

  private hasRenderedFoldPlaceholders(): boolean {
    return !!this.view
      .getContentElement()
      .querySelector('[data-lce-fold-placeholder]');
  }

  private replaceSelectionWithText(text: string): TextChange {
    const normalizedText = text.replace(/\r\n?/g, '\n');
    const currentText = this.textModel.getText();
    const { startOffset, endOffset } = this.getActiveSelectionOffsets(currentText);
    const fromOffset = Math.max(0, Math.min(startOffset, endOffset));
    const toOffset = Math.max(0, Math.max(startOffset, endOffset));
    return this.replaceOffsetsWithText(fromOffset, toOffset, normalizedText);
  }

  private insertClipboardText(text: string): void {
    this.pendingInputSnapshot = this.captureHistorySnapshot();
    this.lastProgrammaticClipboardInsertAt = Date.now();
    this.replaceSelectionWithText(this.normalizeClipboardText(text));
  }

  private normalizeClipboardText(text: string): string {
    return text
      .replace(/\r\n?/g, '\n')
      .replace(/\u00a0/g, ' ');
  }

  private getPlainTextFromDataTransfer(dataTransfer?: DataTransfer | null): string {
    if (!dataTransfer) {
      return '';
    }

    const plainText = dataTransfer.getData('text/plain');
    if (plainText) {
      return plainText;
    }

    const html = dataTransfer.getData('text/html');
    return html ? this.htmlClipboardToPlainText(html) : '';
  }

  private htmlClipboardToPlainText(html: string): string {
    const doc = document.implementation.createHTMLDocument('');
    doc.body.innerHTML = html;
    const blockTags = new Set([
      'ADDRESS',
      'ARTICLE',
      'ASIDE',
      'BLOCKQUOTE',
      'BR',
      'DD',
      'DIV',
      'DL',
      'DT',
      'FIGCAPTION',
      'FIGURE',
      'FOOTER',
      'H1',
      'H2',
      'H3',
      'H4',
      'H5',
      'H6',
      'HEADER',
      'HR',
      'LI',
      'MAIN',
      'NAV',
      'OL',
      'P',
      'PRE',
      'SECTION',
      'TABLE',
      'TR',
      'UL',
    ]);

    const hasTrailingNewline = (output: string[]): boolean => {
      for (let i = output.length - 1; i >= 0; i--) {
        const segment = output[i] ?? '';
        if (segment.length === 0) {
          continue;
        }
        return segment.endsWith('\n');
      }
      return false;
    };

    const appendNodeText = (node: Node, output: string[]): void => {
      if (node instanceof Text) {
        output.push(node.data);
        return;
      }

      if (!(node instanceof HTMLElement)) {
        node.childNodes.forEach((child) => appendNodeText(child, output));
        return;
      }

      if (node.tagName === 'BR') {
        output.push('\n');
        return;
      }

      const isBlock = blockTags.has(node.tagName);
      if (isBlock && output.length > 0 && !hasTrailingNewline(output)) {
        output.push('\n');
      }

      node.childNodes.forEach((child) => appendNodeText(child, output));

      if (isBlock && !hasTrailingNewline(output)) {
        output.push('\n');
      }
    };

    const output: string[] = [];
    doc.body.childNodes.forEach((child) => appendNodeText(child, output));
    return output
      .join('')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]+\n/g, '\n')
      .trimEnd();
  }

  private getActiveSelectionOffsets(text: string): {
    startOffset: number;
    endOffset: number;
  } {
    const selectionOffsets = this.view.getSelectionOffsets();
    if (selectionOffsets.isInEditor) {
      return {
        startOffset: selectionOffsets.startOffset,
        endOffset: selectionOffsets.endOffset,
      };
    }

    if (this.lastKnownSelection) {
      return {
        startOffset: this.positionToOffsetInText(this.lastKnownSelection.start, text),
        endOffset: this.positionToOffsetInText(this.lastKnownSelection.end, text),
      };
    }

    const cursorOffset = this.positionToOffsetInText(this.lastKnownCursor, text);
    return {
      startOffset: cursorOffset,
      endOffset: cursorOffset,
    };
  }

  private deleteUsingDirection(direction: 'backward' | 'forward', unit: DeletionUnit = 'char'): void {
    const currentText = this.textModel.getText();
    const { startOffset, endOffset } = this.getActiveSelectionOffsets(currentText);
    const fromOffset = Math.min(startOffset, endOffset);
    const toOffset = Math.max(startOffset, endOffset);

    if (fromOffset !== toOffset) {
      this.replaceOffsetsWithText(fromOffset, toOffset, '');
      return;
    }

    if (direction === 'backward') {
      if (fromOffset === 0) {
        return;
      }
      const start = EditorCore.deletionBoundary(currentText, fromOffset, 'backward', unit);
      this.replaceOffsetsWithText(start, fromOffset, '');
      return;
    }

    if (toOffset >= currentText.length) {
      return;
    }
    const end = EditorCore.deletionBoundary(currentText, toOffset, 'forward', unit);
    this.replaceOffsetsWithText(toOffset, end, '');
  }

  private static graphemeSegmenter: { segment(input: string): Iterable<{ segment: string }> } | null | undefined;

  private static getGraphemeSegmenter() {
    if (EditorCore.graphemeSegmenter === undefined) {
      const Segmenter = (Intl as unknown as {
        Segmenter?: new (locale?: string, options?: { granularity: 'grapheme' }) => {
          segment(input: string): Iterable<{ segment: string }>;
        };
      }).Segmenter;
      EditorCore.graphemeSegmenter = Segmenter ? new Segmenter(undefined, { granularity: 'grapheme' }) : null;
    }
    return EditorCore.graphemeSegmenter;
  }

  /**
   * Where a deletion of `unit` starting at `offset` ends. Characters are whole grapheme
   * clusters (an emoji is two UTF-16 units, a flag or ZWJ sequence several), so Backspace
   * never leaves half a surrogate pair behind - that used to turn "a😀b" into "a\uD83Db",
   * which is invalid text once saved.
   */
  private static deletionBoundary(
    text: string,
    offset: number,
    direction: 'backward' | 'forward',
    unit: DeletionUnit,
  ): number {
    const isWordChar = (ch: string) => /[A-Za-z0-9_]/.test(ch);
    const isSpace = (ch: string) => ch === ' ' || ch === '\t';

    if (unit === 'line') {
      if (direction === 'backward') {
        const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
        // At the start of a line, deleting "to the line start" removes the line break.
        return lineStart === offset ? offset - 1 : lineStart;
      }
      const nl = text.indexOf('\n', offset);
      const lineEnd = nl === -1 ? text.length : nl;
      return lineEnd === offset ? Math.min(text.length, offset + 1) : lineEnd;
    }

    if (unit === 'word') {
      let i = offset;
      if (direction === 'backward') {
        if (text[i - 1] === '\n') return i - 1;
        while (i > 0 && isSpace(text[i - 1])) i--;
        if (i > 0 && text[i - 1] !== '\n') {
          const wordy = isWordChar(text[i - 1]);
          while (i > 0 && text[i - 1] !== '\n' && !isSpace(text[i - 1]) && isWordChar(text[i - 1]) === wordy) i--;
        }
        return i;
      }
      if (text[i] === '\n') return i + 1;
      while (i < text.length && isSpace(text[i])) i++;
      if (i < text.length && text[i] !== '\n') {
        const wordy = isWordChar(text[i]);
        while (i < text.length && text[i] !== '\n' && !isSpace(text[i]) && isWordChar(text[i]) === wordy) i++;
      }
      return i;
    }

    // Single character: the whole grapheme cluster next to the caret.
    if (direction === 'backward') {
      const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
      if (lineStart === offset) return offset - 1; // the line break
      const segmenter = EditorCore.getGraphemeSegmenter();
      if (segmenter) {
        let last = 1;
        for (const { segment } of segmenter.segment(text.slice(lineStart, offset))) last = segment.length;
        return offset - last;
      }
      const code = text.charCodeAt(offset - 1);
      const prev = offset >= 2 ? text.charCodeAt(offset - 2) : 0;
      return code >= 0xdc00 && code <= 0xdfff && prev >= 0xd800 && prev <= 0xdbff ? offset - 2 : offset - 1;
    }

    if (text[offset] === '\n') return offset + 1;
    const nl = text.indexOf('\n', offset);
    const lineEnd = nl === -1 ? text.length : nl;
    const segmenter = EditorCore.getGraphemeSegmenter();
    if (segmenter) {
      for (const { segment } of segmenter.segment(text.slice(offset, lineEnd))) return offset + segment.length;
      return offset + 1;
    }
    const code = text.charCodeAt(offset);
    const next = offset + 1 < text.length ? text.charCodeAt(offset + 1) : 0;
    return code >= 0xd800 && code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff ? offset + 2 : offset + 1;
  }

  private replaceOffsetsWithText(
    startOffset: number,
    endOffset: number,
    text: string,
  ): TextChange {
    const normalizedText = text.replace(/\r\n?/g, '\n');
    const currentText = this.textModel.getText();
    const boundedStart = Math.max(0, Math.min(startOffset, currentText.length));
    const boundedEnd = Math.max(0, Math.min(endOffset, currentText.length));
    const fromOffset = Math.min(boundedStart, boundedEnd);
    const toOffset = Math.max(boundedStart, boundedEnd);
    // Folds the edit does not touch stay folded (the folding extension draws them again), and those below it move
    // with the text. A fold the edit reaches into opens.
    const keptFolds = this.foldsOutsideEdit(fromOffset, toOffset);
    this.ensureEditableSurfaceIsUnfolded();
    const previousSnapshot =
      this.pendingInputSnapshot ?? this.captureHistorySnapshot(currentText);

    const change = this.textModel.replaceRange(
      {
        start: this.textModel.offsetToPosition(fromOffset),
        end: this.textModel.offsetToPosition(toOffset),
      },
      normalizedText,
    );

    this.pendingInputSnapshot = undefined;
    this.folds = this.moveFoldsPastEdit(keptFolds, toOffset, normalizedText.length - (toOffset - fromOffset));

    if (!this.suppressHistory) {
      this.recordUndoStep(previousSnapshot, toOffset - fromOffset, normalizedText, this.textModel.getText());
    }

    const nextCursorOffset = fromOffset + normalizedText.length;
    this.expectingProgrammaticCursor = true;
    this.renderTextWithHighlight(this.textModel.getText(), false);
    this.setCursor(this.textModel.offsetToPosition(nextCursorOffset));
    setTimeout(() => {
      this.expectingProgrammaticCursor = false;
    }, 20);
    this.emit('change', [change]);
    return change;
  }

  /** The folds wholly before or after the text between two offsets (with their offsets), ahead of an edit there. */
  private foldsOutsideEdit(fromOffset: number, toOffset: number): Array<{ fold: FoldRange; start: number; end: number }> {
    const kept: Array<{ fold: FoldRange; start: number; end: number }> = [];
    for (const fold of this.folds) {
      const start = this.textModel.positionToOffset(fold.start);
      const end = this.textModel.positionToOffset(fold.end);
      // An edit right at a fold's edge is outside it: the edge is on a line that is shown.
      if (end <= fromOffset || start >= toOffset) kept.push({ fold, start, end });
    }
    return kept;
  }

  /** Places kept folds in the edited text: those after the edit move by the length it added (or removed). */
  private moveFoldsPastEdit(
    kept: Array<{ fold: FoldRange; start: number; end: number }>,
    editEnd: number,
    delta: number,
  ): FoldRange[] {
    return kept.map(({ fold, start, end }) => {
      if (start < editEnd || delta === 0) return fold;
      return {
        ...fold,
        start: this.textModel.offsetToPosition(start + delta),
        end: this.textModel.offsetToPosition(end + delta),
      };
    });
  }

  private ensureEditableSurfaceIsUnfolded(): void {
    if (!this.hasRenderedFoldPlaceholders() && this.folds.length === 0) {
      return;
    }

    this.clearPendingHighlightRender();
    this.folds = [];
    this.expectingProgrammaticCursor = true;
    this.renderTextWithHighlight(this.textModel.getText(), false);
    setTimeout(() => {
      this.expectingProgrammaticCursor = false;
    }, 20);
  }

  private syncSelectionCacheFromView(): ReturnType<View['getSelectionState']> {
    const selectionState = this.view.getSelectionState();

    if (selectionState.isInEditor && selectionState.cursor) {
      this.lastKnownCursor = selectionState.cursor;
      this.lastKnownSelection = selectionState.isCollapsed
        ? undefined
        : selectionState.range;
    }

    return selectionState;
  }

  private isSameFoldRange(fold: FoldRange, range: Range): boolean {
    return (
      fold.start.line === range.start.line &&
      fold.start.column === range.start.column &&
      fold.end.line === range.end.line &&
      fold.end.column === range.end.column
    );
  }

  private scheduleDecorationRender(): void {
    if (this.isDestroyed) {
      return;
    }

    if (typeof requestAnimationFrame !== 'function') {
      this.applyDecorations();
      return;
    }

    if (this.decorationRenderRaf !== null) {
      return;
    }

    this.decorationRenderRaf = requestAnimationFrame(() => {
      this.decorationRenderRaf = null;
      this.applyDecorations();
    });
  }

  private applyDecorations(): void {
    if (this.isDestroyed) {
      return;
    }

    if (this.decorationLayers.size === 0) {
      this.view.clearDecorations();
      this.clearInlineDecorationHighlights();
      this.appliedLineDecorationsKey = '';
      return;
    }

    // Line and gutter decorations depend on the layers and the number of lines, not on the DOM, so typing (which
    // calls this for the inline ones after every DOM change) does not rebuild them. It used to serialise every one of
    // them, a thousand indent guides in a long file, on each keystroke, only to find nothing had changed.
    const lineDecorationsKey = `${this.decorationLayersVersion}:${this.textModel.getLineCount()}`;
    const refreshLineDecorations = lineDecorationsKey !== this.appliedLineDecorationsKey;
    this.appliedLineDecorationsKey = lineDecorationsKey;

    const lineDecorations: LineDecoration[] = [];
    const gutterDecorations: GutterDecoration[] = [];
    const inlineDecorations: InlineDecoration[] = [];

    for (const [layer, decorations] of this.decorationLayers.entries()) {
      for (const decoration of decorations) {
        const layerDecorationId = `${layer}::${decoration.id}`;
        if (decoration.type !== 'inline' && !refreshLineDecorations) {
          continue;
        }
        if (decoration.type === 'line') {
          lineDecorations.push({
            ...decoration,
            id: layerDecorationId,
          });
          continue;
        }

        if (decoration.type === 'gutter') {
          gutterDecorations.push({
            ...decoration,
            id: layerDecorationId,
          });
          continue;
        }

        inlineDecorations.push({
          ...decoration,
          id: layerDecorationId,
        });
      }
    }

    if (refreshLineDecorations) {
      this.view.setDecorations(
        this.normalizeLineDecorations(lineDecorations),
        this.normalizeGutterDecorations(gutterDecorations),
      );
    }
    this.renderInlineDecorations(inlineDecorations);
  }

  private normalizeLineDecorations(
    decorations: LineDecoration[],
  ): LineDecoration[] {
    const maxLine = Math.max(0, this.textModel.getLineCount() - 1);
    return decorations
      .filter((decoration) => Number.isFinite(decoration.line))
      .map((decoration) => ({
        ...decoration,
        line: Math.max(0, Math.min(maxLine, Math.floor(decoration.line))),
        style: decoration.style ? { ...decoration.style } : undefined,
      }));
  }

  private normalizeGutterDecorations(
    decorations: GutterDecoration[],
  ): GutterDecoration[] {
    const maxLine = Math.max(0, this.textModel.getLineCount() - 1);
    return decorations
      .filter((decoration) => Number.isFinite(decoration.line))
      .map((decoration) => ({
        ...decoration,
        line: Math.max(0, Math.min(maxLine, Math.floor(decoration.line))),
        style: decoration.style ? { ...decoration.style } : undefined,
      }));
  }

  private renderInlineDecorations(decorations: InlineDecoration[]): void {
    if (!this.hasCustomDecorationHighlightSupport) {
      this.clearInlineDecorationHighlights();
      return;
    }

    const cssAny = CSS as unknown as {
      highlights?: Map<string, unknown>;
    };
    const HighlightCtor = (window as unknown as {
      Highlight?: new (...ranges: globalThis.Range[]) => unknown;
    }).Highlight;
    if (!cssAny.highlights || !HighlightCtor) {
      this.clearInlineDecorationHighlights();
      return;
    }

    this.clearInlineDecorationHighlights();
    if (decorations.length === 0) {
      return;
    }

    const text = this.textModel.getText();
    const rules: string[] = [];
    let rendered = 0;

    for (const decoration of decorations) {
      if (rendered >= this.decorationHighlightLimit) {
        break;
      }

      const normalized = this.normalizeInlineDecoration(decoration, text);
      if (!normalized) {
        continue;
      }

      const domRange = this.view.createDomRangeFromRange(normalized.range);
      if (!domRange) {
        continue;
      }

      const highlightName = this.buildInlineDecorationHighlightName(
        normalized.id,
      );
      cssAny.highlights.set(highlightName, new HighlightCtor(domRange));
      this.inlineDecorationHighlightNames.add(highlightName);
      rules.push(`
        ::highlight(${highlightName}) {
          ${this.serializeInlineDecorationStyle(normalized.style)}
        }
      `);
      rendered += 1;
    }

    const styleNode = this.ensureDecorationHighlightStyleNode();
    styleNode.textContent = rules.join('\n');
  }

  private normalizeInlineDecoration(
    decoration: InlineDecoration,
    text: string,
  ): InlineDecoration | null {
    const normalizedRange = this.normalizeRange({
      start: this.clampPositionToText(decoration.range.start, text),
      end: this.clampPositionToText(decoration.range.end, text),
    });
    if (
      normalizedRange.start.line === normalizedRange.end.line &&
      normalizedRange.start.column === normalizedRange.end.column
    ) {
      return null;
    }

    return {
      ...decoration,
      range: normalizedRange,
      style: decoration.style ? { ...decoration.style } : undefined,
    };
  }

  private clearInlineDecorationHighlights(removeStyleNode: boolean = false): void {
    try {
      const cssAny = CSS as unknown as { highlights?: Map<string, unknown> };
      if (cssAny.highlights) {
        for (const name of this.inlineDecorationHighlightNames) {
          cssAny.highlights.delete(name);
        }
      }
    } catch {
      // Ignore highlight cleanup failures during teardown or unsupported runtimes.
    }

    this.inlineDecorationHighlightNames.clear();

    if (typeof document === 'undefined') {
      return;
    }

    const styleNode = document.getElementById(this.decorationHighlightStyleId);
    if (removeStyleNode) {
      if (styleNode?.parentNode) {
        styleNode.parentNode.removeChild(styleNode);
      }
      return;
    }

    if (styleNode) {
      styleNode.textContent = '';
    }
  }

  private ensureDecorationHighlightStyleNode(): HTMLStyleElement {
    let styleNode = document.getElementById(
      this.decorationHighlightStyleId,
    ) as HTMLStyleElement | null;
    if (styleNode) {
      return styleNode;
    }

    styleNode = createStyleElement();
    styleNode.id = this.decorationHighlightStyleId;
    document.head.appendChild(styleNode);
    return styleNode;
  }

  private observeDecorationRelevantMutations(): void {
    if (typeof MutationObserver === 'undefined') {
      return;
    }

    this.decorationMutationObserver = new MutationObserver(() => {
      if (this.decorationLayers.size === 0) {
        return;
      }
      this.scheduleDecorationRender();
    });

    this.decorationMutationObserver.observe(this.view.getContentElement(), {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  private detectCustomHighlightSupport(): boolean {
    try {
      if (typeof CSS === 'undefined' || typeof window === 'undefined') {
        return false;
      }
      const cssAny = CSS as unknown as { highlights?: Map<string, unknown> };
      const highlightCtor = (window as unknown as { Highlight?: unknown }).Highlight;
      return !!cssAny.highlights && !!highlightCtor;
    } catch {
      return false;
    }
  }

  private buildInlineDecorationHighlightName(id: string): string {
    return `editora-decoration-${this.editorInstanceId}-${this.sanitizeHighlightIdentifier(id)}`;
  }

  private sanitizeHighlightIdentifier(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  }

  private serializeInlineDecorationStyle(
    style: Record<string, string> | undefined,
  ): string {
    const serializedStyle = this.serializeStyleObject(style);
    if (serializedStyle) {
      return serializedStyle;
    }

    return 'background-color: var(--lce-inline-decoration-bg, rgba(86, 156, 214, 0.18)); border-radius: 2px;';
  }

  private serializeStyleObject(style: Record<string, string> | undefined): string {
    if (!style) {
      return '';
    }

    return Object.entries(style)
      .filter(([, value]) => typeof value === 'string' && value.length > 0)
      .map(([key, value]) => `${this.toKebabCase(key)}: ${value};`)
      .join(' ');
  }

  private toKebabCase(value: string): string {
    return value.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
  }

  private cloneDecoration(decoration: EditorDecoration): EditorDecoration {
    if (decoration.type === 'inline') {
      return {
        ...decoration,
        range: {
          start: { ...decoration.range.start },
          end: { ...decoration.range.end },
        },
        style: decoration.style ? { ...decoration.style } : undefined,
      };
    }

    return {
      ...decoration,
      style: decoration.style ? { ...decoration.style } : undefined,
    };
  }
}
