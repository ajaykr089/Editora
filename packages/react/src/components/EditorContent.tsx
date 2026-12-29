import React, { useRef, useEffect } from 'react';
import { Editor, KeyboardShortcutManager, sanitizePastedHTML, sanitizeInputHTML, getCleanEditorHTML, stripEditorUiArtifacts, JOIN_INPUT_TYPE, joinSelectedBlocks, keepTextInFirefoxJoin, rememberInlineStyles, removeJoinStyles, TYPING_INPUT_TYPE, ensureParagraphForTyping, gatherTypedText, insertHTMLAtCaret, type InlineStyles } from '@editora/core';
import { useAutosave } from '../hooks/useAutosave';

const isStructurallyEmpty = (el: HTMLElement): boolean => {
  const text = (el.textContent || '').replace(/\u200B/g, '').trim();
  if (text.length > 0) return false;

  // If there is embedded/media content, treat as non-empty.
  return !el.querySelector('img, video, table, iframe, hr, pre, blockquote, ul, ol');
};

const setPlaceholderVisualState = (el: HTMLElement, placeholder?: string): void => {
  const hasPlaceholder = Boolean(placeholder);
  const shouldShowPlaceholder = hasPlaceholder && isStructurallyEmpty(el);
  el.classList.toggle('rte-content-empty', shouldShowPlaceholder);
};

interface SelectionOffsets {
  start: number;
  end: number;
}

interface SelectionMarkersSnapshot {
  collapsed: boolean;
  caretId?: string;
  startId?: string;
  endId?: string;
  fallbackOffsets: SelectionOffsets | null;
}

const CARET_MARKER_ATTR = 'data-rte-caret-marker';
const RANGE_START_MARKER_ATTR = 'data-rte-range-start-marker';
const RANGE_END_MARKER_ATTR = 'data-rte-range-end-marker';

const createMarkerId = (): string => Math.random().toString(36).slice(2);

const saveSelectionOffsets = (root: HTMLElement): SelectionOffsets | null => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;

  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;

  try {
    const startRange = range.cloneRange();
    startRange.selectNodeContents(root);
    startRange.setEnd(range.startContainer, range.startOffset);

    const endRange = range.cloneRange();
    endRange.selectNodeContents(root);
    endRange.setEnd(range.endContainer, range.endOffset);

    return {
      start: startRange.toString().length,
      end: endRange.toString().length,
    };
  } catch {
    return null;
  }
};

const getTextPositionFromOffset = (
  root: HTMLElement,
  offset: number,
): { node: Node; offset: number } => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  let remaining = Math.max(0, offset);
  let lastTextNode: Node | null = null;

  while (current) {
    lastTextNode = current;
    const textLength = current.textContent?.length ?? 0;
    if (remaining <= textLength) {
      return { node: current, offset: remaining };
    }
    remaining -= textLength;
    current = walker.nextNode();
  }

  if (lastTextNode) {
    return {
      node: lastTextNode,
      offset: lastTextNode.textContent?.length ?? 0,
    };
  }

  return { node: root, offset: root.childNodes.length };
};

const insertSelectionMarkers = (root: HTMLElement): SelectionMarkersSnapshot | null => {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;

  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;

  const fallbackOffsets = saveSelectionOffsets(root);

  try {
    if (range.collapsed) {
      const caretId = createMarkerId();
      const caretMarker = document.createElement('span');
      caretMarker.setAttribute(CARET_MARKER_ATTR, caretId);
      caretMarker.appendChild(document.createTextNode('\u200B'));

      const collapsedRange = range.cloneRange();
      collapsedRange.insertNode(caretMarker);

      return { collapsed: true, caretId, fallbackOffsets };
    }

    const startId = createMarkerId();
    const endId = createMarkerId();

    const endMarker = document.createElement('span');
    endMarker.setAttribute(RANGE_END_MARKER_ATTR, endId);
    endMarker.appendChild(document.createTextNode('\u200B'));

    const startMarker = document.createElement('span');
    startMarker.setAttribute(RANGE_START_MARKER_ATTR, startId);
    startMarker.appendChild(document.createTextNode('\u200B'));

    const endRange = range.cloneRange();
    endRange.collapse(false);
    endRange.insertNode(endMarker);

    const startRange = range.cloneRange();
    startRange.collapse(true);
    startRange.insertNode(startMarker);

    return { collapsed: false, startId, endId, fallbackOffsets };
  } catch {
    return { collapsed: range.collapsed, fallbackOffsets };
  }
};

const removeSelectionMarkers = (root: HTMLElement): void => {
  root.querySelectorAll(
    `[${CARET_MARKER_ATTR}], [${RANGE_START_MARKER_ATTR}], [${RANGE_END_MARKER_ATTR}]`,
  ).forEach((node) => node.remove());
};

const restoreSelectionFromMarkers = (
  root: HTMLElement,
  snapshot: SelectionMarkersSnapshot | null,
): boolean => {
  if (!snapshot) return false;
  const selection = window.getSelection();
  if (!selection) return false;

  try {
    const range = document.createRange();

    if (snapshot.collapsed && snapshot.caretId) {
      const caretMarker = root.querySelector(`[${CARET_MARKER_ATTR}="${snapshot.caretId}"]`);
      if (!caretMarker || !caretMarker.parentNode) return false;
      range.setStartAfter(caretMarker);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    }

    if (!snapshot.collapsed && snapshot.startId && snapshot.endId) {
      const startMarker = root.querySelector(`[${RANGE_START_MARKER_ATTR}="${snapshot.startId}"]`);
      const endMarker = root.querySelector(`[${RANGE_END_MARKER_ATTR}="${snapshot.endId}"]`);
      if (!startMarker || !endMarker || !startMarker.parentNode || !endMarker.parentNode) return false;

      range.setStartAfter(startMarker);
      range.setEndBefore(endMarker);
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    }
  } catch {
    return false;
  }

  return false;
};

const restoreSelectionOffsets = (root: HTMLElement, offsets: SelectionOffsets | null): void => {
  if (!offsets) return;

  const selection = window.getSelection();
  if (!selection) return;

  try {
    const start = getTextPositionFromOffset(root, offsets.start);
    const end = getTextPositionFromOffset(root, offsets.end);

    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);

    selection.removeAllRanges();
    selection.addRange(range);
  } catch {
    // If restoration fails, keep browser default caret behavior.
  }
};

interface EditorContentProps {
  editor: Editor;
  defaultValue?: string;
  value?: string;
  readonly?: boolean;
  autofocus?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  ariaInvalid?: boolean;
  onChange?: (html: string) => void;
  pasteConfig?: {
    clean?: boolean;
    keepFormatting?: boolean;
    convertWord?: boolean;
  };
  contentConfig?: {
    allowedTags?: string[];
    allowedAttributes?: Record<string, string[]>;
    sanitize?: boolean;
    autoHeight?: boolean;
    minHeight?: number;
    maxHeight?: number;
  };
  securityConfig?: {
    sanitizeOnPaste?: boolean;
    sanitizeOnInput?: boolean;
  };
  performanceConfig?: {
    debounceInputMs?: number;
    viewportOnlyScan?: boolean;
  };
  accessibilityConfig?: {
    enableARIA?: boolean;
    keyboardNavigation?: boolean;
    checker?: boolean;
  };
  autosaveConfig?: {
    enabled?: boolean;
    intervalMs?: number;
    storageKey?: string;
    provider?: 'localStorage' | 'api';
    apiUrl?: string;
  };
  contextMenuConfig?: {
    enabled?: boolean;
  };
  spellcheckConfig?: {
    enabled?: boolean;
    provider?: 'browser' | 'local' | 'api';
  };
  /** False when a bottom toolbar or status bar follows the content, so its bottom edge should stay flush instead of closing off as its own rounded box. */
  roundBottomCorners?: boolean;
}

export const EditorContent: React.FC<EditorContentProps> = ({
  editor,
  defaultValue,
  value,
  readonly = false,
  autofocus = false,
  placeholder,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  ariaInvalid,
  onChange,
  pasteConfig,
  contentConfig,
  securityConfig,
  performanceConfig,
  accessibilityConfig,
  autosaveConfig,
  contextMenuConfig,
  spellcheckConfig,
  roundBottomCorners = true,
}) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const isControlled = value !== undefined;
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout>>();
  /** HTML typed but not reported yet: `onChange` waits for a pause in the typing. */
  const pendingChangeRef = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  // The last HTML this editor reported through onChange. When it comes back as `value`, it is our
  // own echo: the DOM may already be ahead of it (the report is debounced), so it must not be
  // written back, or the newer characters are lost and the caret jumps to the start.
  const lastEmittedRef = useRef<string | null>(null);

  const dropPendingChange = (): void => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = undefined;
    pendingChangeRef.current = null;
  };

  /** Report a waiting change now. */
  const flushPendingChange = (): void => {
    const html = pendingChangeRef.current;
    dropPendingChange();
    if (html === null) return;
    lastEmittedRef.current = html;
    onChangeRef.current?.(html);
  };

  // An editor that is gone reports nothing: a page that swaps editors by `key` usually gives them the same
  // onChange, which would write the old document's text into the new one.
  useEffect(() => dropPendingChange, []);
  useEffect(() => () => clearTimeout(compositionEndTimerRef.current), []);
  const pendingHistorySnapshotRef = useRef<{ beforeHTML: string; inputType: string | null; data: string | null; selectionCollapsed: boolean } | null>(null);
  /** True while a paste is being inserted, so the browser's report of it does not replace the paste's snapshot. */
  const pasteInProgressRef = useRef(false);
  /** True while text is being composed with an input method: the browser holds on to the nodes it writes in. */
  const composingRef = useRef(false);
  const compositionEndTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Style spans already in the blocks the current edit can change (see joinStyles in core). */
  const spansBeforeInputRef = useRef<InlineStyles | null>(null);
  /** The paragraph made for the keystroke now being handled (see gatherTypedText). */
  const startedParagraphRef = useRef<HTMLElement | null>(null);
  const autoHeightEnabled = contentConfig?.autoHeight === true;
  const minEditorHeight = typeof contentConfig?.minHeight === 'number' ? contentConfig.minHeight : 200;
  const maxEditorHeight = typeof contentConfig?.maxHeight === 'number' ? contentConfig.maxHeight : 0;

  const syncAutoHeight = (el: HTMLElement | null): void => {
    if (!el || !autoHeightEnabled) return;

    el.style.height = 'auto';
    const targetHeight = Math.max(minEditorHeight, el.scrollHeight);

    if (maxEditorHeight > 0) {
      el.style.height = `${Math.min(targetHeight, maxEditorHeight)}px`;
      return;
    }

    el.style.height = `${targetHeight}px`;
  };

  // Autosave setup
  const { restore } = useAutosave(
    () => getCleanEditorHTML(contentRef.current),
    autosaveConfig
  );

  // Set initial content
  useEffect(() => {
    if (!contentRef.current) return;
    
    // Try to restore autosaved content first
    const restoredContent = restore();
    // value / defaultValue / the autosave are caller- or storage-supplied HTML. Sanitise it before
    // it is parsed into the live DOM: doing it only on the first input event leaves an
    // <img onerror> in stored content free to run on load.
    const initialContent = sanitizeInputHTML(
      restoredContent ?? value ?? defaultValue ?? '',
      contentConfig,
      securityConfig
    );
    const trimmedInitialContent = initialContent.trim();

    if (trimmedInitialContent) {
      if (contentRef.current.innerHTML !== initialContent) {
        contentRef.current.innerHTML = initialContent;
      }
    } else if (placeholder) {
      // Keep truly empty so CSS placeholder can render.
      contentRef.current.innerHTML = '';
    } else if (!contentRef.current.innerHTML.trim()) {
      contentRef.current.innerHTML = '<p><br></p>';
    }
    
    setPlaceholderVisualState(contentRef.current, placeholder);
    syncAutoHeight(contentRef.current);

    if (restoredContent && onChange) {
      // Notify parent of restored content (as sanitised, i.e. what the editor now holds)
      lastEmittedRef.current = initialContent;
      onChange(initialContent);
    }
  }, []); // Only run on mount

  // Handle controlled value changes
  useEffect(() => {
    if (!contentRef.current || !isControlled) return;
    
    // Compare against the DOM as onChange reports it (minus editing-only handles), otherwise a
    // value we just emitted while the caret is in a table never matches and would be written
    // back, wiping the handles and the caret on every keystroke.
    if (value === lastEmittedRef.current) {
      setPlaceholderVisualState(contentRef.current, placeholder);
      return;
    }
    const currentHtml = getCleanEditorHTML(contentRef.current);
    if (value !== currentHtml) {
      const safeValue = sanitizeInputHTML(value, contentConfig, securityConfig);
      // Skip the write when sanitising already matches the DOM, so a normalised round trip
      // does not reset the caret.
      if (safeValue !== currentHtml) {
        contentRef.current.innerHTML = safeValue;
        // Typed into the content this just replaced.
        dropPendingChange();
      }
    }
    setPlaceholderVisualState(contentRef.current, placeholder);
    syncAutoHeight(contentRef.current);
  }, [value, isControlled]);

  useEffect(() => {
    if (!contentRef.current) return;

    const el = contentRef.current;
    if (placeholder) {
      el.setAttribute('data-placeholder', placeholder);

      // Convert structural empty markup (<p><br></p>) to real empty content so placeholder shows.
      if (isStructurallyEmpty(el)) {
        el.innerHTML = '';
      }
      setPlaceholderVisualState(el, placeholder);
      syncAutoHeight(el);
      return;
    }

    el.removeAttribute('data-placeholder');
    setPlaceholderVisualState(el, placeholder);
    syncAutoHeight(el);
  }, [placeholder]);

  useEffect(() => {
    if (!contentRef.current) return;

    const el = contentRef.current;
    const ariaEnabled = accessibilityConfig?.enableARIA !== false;

    if (ariaEnabled) {
      el.setAttribute('role', 'textbox');
      el.setAttribute('aria-multiline', 'true');
      // Its text can be read, selected and copied: a screen reader should not call it unavailable.
      if (readonly) el.setAttribute('aria-readonly', 'true');
      else el.removeAttribute('aria-readonly');
      // A textbox needs an accessible name: the placeholder when there is one, otherwise a
      // generic label so the surface is never announced as unnamed.
      if (ariaLabelledBy) {
        el.setAttribute('aria-labelledby', ariaLabelledBy);
        el.removeAttribute('aria-label');
      } else {
        el.removeAttribute('aria-labelledby');
        el.setAttribute('aria-label', ariaLabel?.trim() || placeholder?.trim() || 'Rich text editor');
      }
      // A hint or an error message, and whether the form found a problem: as on any form field.
      if (ariaDescribedBy?.trim()) el.setAttribute('aria-describedby', ariaDescribedBy.trim());
      else el.removeAttribute('aria-describedby');
      if (ariaInvalid) el.setAttribute('aria-invalid', 'true');
      else el.removeAttribute('aria-invalid');
    } else {
      el.removeAttribute('role');
      el.removeAttribute('aria-multiline');
      el.removeAttribute('aria-label');
      el.removeAttribute('aria-labelledby');
      el.removeAttribute('aria-describedby');
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-readonly');
    }
  }, [accessibilityConfig?.enableARIA, placeholder, readonly, ariaLabel, ariaLabelledBy, ariaDescribedBy, ariaInvalid]);

  useEffect(() => {
    syncAutoHeight(contentRef.current);
  }, [autoHeightEnabled, minEditorHeight, maxEditorHeight, value]);

  useEffect(() => {
    if (!contentRef.current) return;

    const recordNativeInputHistory = (el: HTMLElement, afterHTML: string) => {
      const snapshot = pendingHistorySnapshotRef.current;
      pendingHistorySnapshotRef.current = null;
      if (!snapshot || snapshot.beforeHTML === afterHTML) return;
      if (snapshot.inputType === 'historyUndo' || snapshot.inputType === 'historyRedo') return;

      const executor = (window as any).execEditorCommand;
      if (typeof executor === 'function') {
        // inputType and data let the history group a run of keystrokes into one undo step.
        executor('recordDomTransaction', el, snapshot.beforeHTML, afterHTML, {
          inputType: snapshot.inputType,
          data: snapshot.data,
          selectionCollapsed: snapshot.selectionCollapsed,
        });
      }
    };

    const handleBeforeInput = (event: InputEvent) => {
      if (!contentRef.current || readonly) return;
      // A plugin that cancelled the keystroke makes the edit itself and records it: nothing native to wait for.
      if (event.defaultPrevented) {
        pendingHistorySnapshotRef.current = null;
        return;
      }

      const inputType = event.inputType || null;
      // A join can wrap the moved text in a style span with the look of its old block.
      spansBeforeInputRef.current = inputType && JOIN_INPUT_TYPE.test(inputType) ? rememberInlineStyles(contentRef.current, inputType) : null;
      // Typing into an empty editor (kept empty so the placeholder shows) put bare text at the
      // root, and Enter then added <div>s: "Hello<div>Second line</div>". Start a paragraph
      // first, with the caret in it, so the browser types into <p>.
      if (inputType && TYPING_INPUT_TYPE.test(inputType)) {
        startedParagraphRef.current = ensureParagraphForTyping(contentRef.current) ?? startedParagraphRef.current;
      }
      if (inputType === 'historyUndo' || inputType === 'historyRedo') {
        pendingHistorySnapshotRef.current = null;
        return;
      }
      // A paste inserts through execCommand, which WebKit reports as typed text: keep the paste's own snapshot.
      if (pasteInProgressRef.current) return;

      // Dragging text, WebKit announces the drop before it reports the deletion: record that one now, or Undo
      // could never bring the text back to where it was.
      if (inputType === 'insertFromDrop' && pendingHistorySnapshotRef.current?.inputType === 'deleteByDrag') {
        recordNativeInputHistory(contentRef.current, contentRef.current.innerHTML);
      }
      pendingHistorySnapshotRef.current = {
        beforeHTML: contentRef.current.innerHTML,
        inputType,
        data: typeof event.data === 'string' ? event.data : null,
        selectionCollapsed: window.getSelection()?.isCollapsed ?? true,
      };
      keepTextInFirefoxJoin(contentRef.current, event);
    };

    // Composed text needs its paragraph before the composition begins (see ensureParagraphForTyping).
    const handleCompositionStart = () => {
      clearTimeout(compositionEndTimerRef.current);
      composingRef.current = true;
      if (contentRef.current && !readonly) ensureParagraphForTyping(contentRef.current);
    };
    // Cancelled in an empty editor: handleInput empties it again, now that nothing is being composed.
    const handleCompositionEnd = () => {
      const el = contentRef.current;
      if (placeholder && !readonly && el?.firstChild && isStructurallyEmpty(el)) el.dispatchEvent(new Event('input', { bubbles: true }));
      // Sanitize what was left alone meanwhile. A moment later, as Safari may still put the final text in.
      clearTimeout(compositionEndTimerRef.current);
      compositionEndTimerRef.current = setTimeout(() => {
        composingRef.current = false;
        const content = contentRef.current;
        if (!content || readonly || securityConfig?.sanitizeOnInput === false || contentConfig?.sanitize === false) return;
        if (sanitizeInputHTML(content.innerHTML, contentConfig, securityConfig) !== content.innerHTML) {
          content.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }, 0);
    };

    const handleInput = (event?: Event) => {
      if (!contentRef.current) return;
      if (readonly) return;

      gatherTypedText(contentRef.current, startedParagraphRef.current);
      startedParagraphRef.current = null;

      removeJoinStyles(contentRef.current, spansBeforeInputRef.current);
      spansBeforeInputRef.current = null;

      // Not after a command: the heading it made, or in Safari the line it made bold, would be gone with it.
      const inputType = (event as InputEvent | undefined)?.inputType ?? '';
      const byCommand = inputType.startsWith('format') ||
        (!/^(insert|delete)/.test(inputType) && !!contentRef.current.querySelector('h1, h2, h3, h4, h5, h6'));
      // Not while composing: Safari takes the composed text out just before it puts the final text in the same place.
      if (!byCommand && !(event as InputEvent | undefined)?.isComposing && placeholder && isStructurallyEmpty(contentRef.current)) {
        contentRef.current.innerHTML = '';
      }

      let html = contentRef.current.innerHTML;
      // What the history records: the content as it is, which during a composition is not yet sanitized.
      let liveHtml = html;

      // A plugin that just made its own trusted, explicit insertion (e.g.
      // embed-iframe's dialog) can mark the 'input' event it dispatches with
      // detail.allowedTags so that specific mutation survives sanitizeOnInput
      // without reopening those tags to arbitrary typed/pasted content -
      // sanitizePastedHTML never reads this, so paste stays unaffected.
      const trustedAllowedTags = (event as CustomEvent | undefined)?.detail?.allowedTags as
        | string[]
        | undefined;

      // Sanitize input if enabled
      if (securityConfig?.sanitizeOnInput !== false && contentConfig?.sanitize !== false) {
        const sanitizedHtml = sanitizeInputHTML(html, contentConfig, securityConfig, trustedAllowedTags);

        // Update content if sanitization changed it. Not while text is being composed: with its nodes replaced, the
        // browser writes the next step beside the last one ("ににほ"). It is done when the composition ends.
        if (composingRef.current) {
          html = sanitizedHtml;
        } else if (sanitizedHtml !== contentRef.current.innerHTML) {
          // Keep caret/selection stable when sanitization rewrites DOM.
          const snapshot = insertSelectionMarkers(contentRef.current);
          const htmlWithMarkers = contentRef.current.innerHTML;
          const sanitizedWithMarkers = sanitizeInputHTML(htmlWithMarkers, contentConfig, securityConfig, trustedAllowedTags);

          contentRef.current.innerHTML = sanitizedWithMarkers;

          const restoredFromMarkers = restoreSelectionFromMarkers(contentRef.current, snapshot);
          if (!restoredFromMarkers) {
            restoreSelectionOffsets(contentRef.current, snapshot?.fallbackOffsets || null);
          }

          removeSelectionMarkers(contentRef.current);
          html = contentRef.current.innerHTML;
          liveHtml = html;
        } else {
          html = sanitizedHtml;
        }
      }

      setPlaceholderVisualState(contentRef.current, placeholder);
      syncAutoHeight(contentRef.current);
      // A plugin that made an edit itself and recorded it (track changes) marks its input event `editoraRecorded`;
      // a snapshot left by the keystroke it cancelled would record the edit a second time.
      const pluginReported =
        !pasteInProgressRef.current && (event as (Event & { editoraRecorded?: boolean }) | undefined)?.editoraRecorded === true;
      if (pluginReported) pendingHistorySnapshotRef.current = null;
      else recordNativeInputHistory(contentRef.current, liveHtml);

      if (!onChange) return;

      // History above keeps the live DOM; what we report must not carry editing-only chrome
      // (e.g. the table plugin's resize handles).
      const outputHtml = stripEditorUiArtifacts(html);
      
      // Debounce onChange if performance config specified
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      pendingChangeRef.current = outputHtml;
      if (performanceConfig?.debounceInputMs) {
        debounceTimerRef.current = setTimeout(flushPendingChange, performanceConfig.debounceInputMs);
      } else {
        flushPendingChange();
      }
    };

    const handlePaste = (e: ClipboardEvent) => {
      if ((e as any).__editoraSmartPasteHandled === true || e.defaultPrevented) {
        return;
      }
      if (readonly) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      
      // Get pasted content
      let pastedHTML = e.clipboardData?.getData('text/html');
      const pastedText = e.clipboardData?.getData('text/plain');
      const isWordLikeHTML = !!pastedHTML && /class=["'][^"']*Mso|xmlns:w=|urn:schemas-microsoft-com:office/i.test(pastedHTML);
      const el = contentRef.current;
      if (!el) return;

      const insert = () => {
        // If clean paste is enabled, strip formatting
        if (pasteConfig?.clean || !pasteConfig?.keepFormatting) {
          if (pastedText) {
            joinSelectedBlocks(el);
            document.execCommand('insertText', false, pastedText);
          }
          return;
        }

        // If Word conversion is disabled, fallback to plain text for Word/Office payloads.
        if (pasteConfig?.convertWord === false && isWordLikeHTML) {
          if (pastedText) {
            joinSelectedBlocks(el);
            document.execCommand('insertText', false, pastedText);
          }
          return;
        }

        // Sanitize pasted HTML if enabled
        if (pastedHTML) {
          if (securityConfig?.sanitizeOnPaste !== false && contentConfig?.sanitize !== false) {
            pastedHTML = sanitizePastedHTML(pastedHTML, contentConfig, securityConfig);
          }

          if (insertHTMLAtCaret(el, pastedHTML)) {
            // Inserted by hand, so no input event would say the content changed.
            el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
          }
        } else if (pastedText) {
          // Fallback to plain text
          joinSelectedBlocks(el);
          document.execCommand('insertText', false, pastedText);
        }
      };

      // A paste is an undo step of its own. Inserted as text, the browsers reported it as typing (WebKit) or not
      // at all (Chromium), so Undo took it back together with the words typed before it; inserted as HTML, it
      // was never recorded and onChange did not hear of it.
      pendingHistorySnapshotRef.current = {
        beforeHTML: el.innerHTML,
        inputType: 'insertFromPaste',
        data: null,
        selectionCollapsed: window.getSelection()?.isCollapsed ?? true,
      };
      pasteInProgressRef.current = true;
      try {
        insert();
      } finally {
        pasteInProgressRef.current = false;
      }
      // execCommand may change the content without an input event; record the paste all the same.
      if (pendingHistorySnapshotRef.current?.inputType === 'insertFromPaste') {
        recordNativeInputHistory(el, el.innerHTML);
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (contextMenuConfig?.enabled === false) {
        e.preventDefault();
      }
    };
    
    const handleFocusOrBlur = () => {
      if (!contentRef.current) return;
      if (placeholder && isStructurallyEmpty(contentRef.current)) {
        contentRef.current.innerHTML = '';
      }
      setPlaceholderVisualState(contentRef.current, placeholder);
      syncAutoHeight(contentRef.current);
    };

    // The app may act on the content next: a click on Save moves the focus out, a shortcut such as Cmd+S does not.
    // The ref is already empty while React removes the editor, when Chromium sends a blur too.
    const handleBlurChange = () => {
      if (contentRef.current) flushPendingChange();
    };
    const handleShortcutChange = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.key === 'Escape') flushPendingChange();
    };

    const el = contentRef.current;
    // Enter makes <p>, not the browser's default <div> (the web component does the same).
    const setParagraphSeparator = () => {
      try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* unsupported */ }
    };
    el.addEventListener('focus', setParagraphSeparator);
    el.addEventListener('beforeinput', handleBeforeInput as EventListener);
    el.addEventListener('input', handleInput);
    el.addEventListener('compositionstart', handleCompositionStart);
    el.addEventListener('compositionend', handleCompositionEnd);
    el.addEventListener('paste', handlePaste);
    el.addEventListener('contextmenu', handleContextMenu);
    el.addEventListener('focus', handleFocusOrBlur);
    el.addEventListener('blur', handleFocusOrBlur);
    el.addEventListener('blur', handleBlurChange);
    el.addEventListener('keydown', handleShortcutChange, true);

    // A waiting change stays: this runs on every render, as `onChange` is usually a new function each time.
    return () => {
      el.removeEventListener('blur', handleBlurChange);
      el.removeEventListener('keydown', handleShortcutChange, true);
      el.removeEventListener('focus', setParagraphSeparator);
      el.removeEventListener('beforeinput', handleBeforeInput as EventListener);
      el.removeEventListener('input', handleInput);
      el.removeEventListener('compositionstart', handleCompositionStart);
      el.removeEventListener('compositionend', handleCompositionEnd);
      el.removeEventListener('paste', handlePaste);
      el.removeEventListener('contextmenu', handleContextMenu);
      el.removeEventListener('focus', handleFocusOrBlur);
      el.removeEventListener('blur', handleFocusOrBlur);
    };
  }, [editor, onChange, pasteConfig, contentConfig, securityConfig, performanceConfig, placeholder, contextMenuConfig, readonly]);

  // With `autofocus`, focus the editor when it mounts and when it becomes editable. Only on request:
  // focus() also scrolls the page to the editor, so an editor further down a page (or several on one
  // page) used to pull the page down to itself on load and take focus from wherever the user was.
  // This stays out of the effect above, which re-runs whenever `onChange` or any config prop changes
  // identity (an inline arrow function is a new one on every parent render): there it stole focus back
  // from any other field on the page after each keystroke that re-rendered the parent.
  useEffect(() => {
    if (autofocus && !readonly) contentRef.current?.focus();
  }, [readonly, autofocus]);

  const nativeSpellcheckEnabled =
    (spellcheckConfig?.enabled ?? false) &&
    (spellcheckConfig?.provider ?? 'browser') === 'browser';

  useEffect(() => {
    if (!contentRef.current || typeof window === 'undefined') return;
    if (readonly) return;

    if (accessibilityConfig?.keyboardNavigation === false) {
      return;
    }

    // The loaded plugins' keymaps, not the built-in list: that list ran its commands without the plugins for them,
    // blocking Cmd/Ctrl+P, Cmd+[ and more for nothing, and a plugin's own keys never ran.
    const manager = new KeyboardShortcutManager({ defaults: false });
    const el = contentRef.current;
    const plugins: any[] = editor?.pluginManager?.plugins ?? [];
    const keymapContext = {
      get editorElement() { return el.closest('[data-editora-editor]') as HTMLElement | null; },
      contentElement: el,
    };
    manager.blockNativeFormattingKeys();
    plugins.forEach((plugin) => manager.registerKeymap(plugin?.keymap, keymapContext));
    const hasCommand = (command: string) => plugins.some((plugin) => typeof plugin?.commands?.[command] === 'function');

    const handleKeyDown = (event: KeyboardEvent) => {
      manager.handleKeyDown(
        event,
        (command, params) => {
          if (typeof window === 'undefined' || !(window as any).executeEditorCommand) return false;
          const editorContainer = contentRef.current?.closest('[data-editora-editor]') as HTMLElement | null;
          (window as any).__editoraCommandEditorRoot = editorContainer || null;
          const ran = (window as any).executeEditorCommand(command, params) !== false;
          // With nothing left to undo or redo, the key still must not reach the browser: its own undo knows nothing
          // of the content the history has put back, and Firefox's then lost the caret, so typing did nothing.
          return ran || command === 'undo' || command === 'redo';
        },
        hasCommand,
      );
    };

    el.addEventListener('keydown', handleKeyDown as any);

    return () => {
      el.removeEventListener('keydown', handleKeyDown as any);
    };
  }, [accessibilityConfig?.keyboardNavigation, readonly, editor]);

  return (
    <div
      ref={contentRef}
      contentEditable={!readonly}
      suppressContentEditableWarning
      spellCheck={readonly ? false : nativeSpellcheckEnabled}
      tabIndex={accessibilityConfig?.keyboardNavigation === false ? -1 : 0}
      aria-keyshortcuts={accessibilityConfig?.keyboardNavigation === false ? undefined : 'Ctrl+B Ctrl+I Ctrl+U Ctrl+Z Ctrl+Y'}
      data-viewport-only-scan={performanceConfig?.viewportOnlyScan ? 'true' : 'false'}
      data-a11y-checker={accessibilityConfig?.checker ? 'true' : 'false'}
      data-readonly={readonly ? 'true' : 'false'}
      className={`rte-content ${readonly ? 'rte-content-readonly' : ''}`}
      style={{
        minHeight: `${minEditorHeight}px`,
        maxHeight: autoHeightEnabled
          ? (maxEditorHeight > 0 ? `${maxEditorHeight}px` : "none")
          : "100%",
        padding: "16px",
        outline: "none",
        // Editora UI tokens when the app has them (see @editora/themes default.css).
        border: "1px solid var(--ui-color-border, #ddd)",
        borderRadius: roundBottomCorners ? "0px 0px var(--ui-radius, 4px) var(--ui-radius, 4px)" : "0px",
        fontSize: "14px",
        lineHeight: "1.5",
        overflow: autoHeightEnabled ? (maxEditorHeight > 0 ? "auto" : "hidden") : "auto",
        flex: autoHeightEnabled ? undefined : 1,
        boxSizing: "border-box",
        wordWrap: "break-word",
        overflowWrap: "break-word",
      }}
    />
  );
};
