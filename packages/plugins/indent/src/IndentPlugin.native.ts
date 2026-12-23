import { selectedTextBlocks } from '../../shared/blockPlacement';
import { Plugin } from '@editora/core';
import { soleEditor } from '../../shared/editorPlugins';
import { activeSelection } from '../../shared/shadowSelection';

/**
 * Indent Plugin - Native Implementation
 * Author: Ajay Kumar <ajaykr089@gmail.com>
 * 
 * Provides advanced indentation with:
 * - Custom padding-based indentation (40px increments)
 * - Multi-paragraph selection support
 * - Smart paragraph detection
 * - Unit conversion (px, em)
 * - Keyboard shortcuts (Tab, Shift-Tab, Cmd-[, Cmd-])
 */

declare global {
  interface Window {
    execEditorCommand?: (command: string, ...args: any[]) => any;
    executeEditorCommand?: (command: string, ...args: any[]) => any;
  }
}

const INDENT_AMOUNT = 40; // pixels

const INDENTABLE = 'p, div, h1, h2, h3, h4, h5, h6, li, blockquote, pre';

/**
 * Find the active editor element
 */
const findActiveEditor = (): HTMLElement | null => {
  // Try to find editor from current selection
  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    let node: Node | null = selection.getRangeAt(0).startContainer;
    while (node && node !== document.body) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const element = node as HTMLElement;
        if (element.getAttribute('contenteditable') === 'true') {
          return element;
        }
      }
      node = node.parentNode;
    }
  }
  
  // Try active element
  const activeElement = document.activeElement;
  if (activeElement) {
    if (activeElement.getAttribute('contenteditable') === 'true') {
      return activeElement as HTMLElement;
    }
    const editor = activeElement.closest('[contenteditable="true"]');
    if (editor) return editor as HTMLElement;
  }
  
  // Fallback to first editor
  return soleEditor('.rte-content, .editora-content');
};

const recordDomHistoryTransaction = (editor: HTMLElement, beforeHTML: string): void => {
  if (beforeHTML === editor.innerHTML) return;
  const executor = window.execEditorCommand || window.executeEditorCommand;
  if (typeof executor !== 'function') return;

  try {
    executor('recordDomTransaction', editor, beforeHTML, editor.innerHTML);
  } catch {
    // History plugin may be unavailable.
  }
};

/** Moves the selected blocks by one step, on the side their text starts from. */
const changeIndent = (step: number): boolean => {
  const editor = findActiveEditor();
  const selection = activeSelection();
  if (!editor || !selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.commonAncestorContainer)) return false;

  const beforeHTML = editor.innerHTML;
  selectedTextBlocks(editor, range, INDENTABLE).forEach((block) => {
    const computed = window.getComputedStyle(block);
    const side = computed.direction === 'rtl' ? 'padding-right' : 'padding-left';
    // Only an indent that was given is taken back, not the space a list or a quote has by itself.
    if (step < 0 && !block.style.getPropertyValue(side)) return;
    const next = (parseFloat(computed.getPropertyValue(side)) || 0) + step;
    if (next > 0) block.style.setProperty(side, `${next}px`);
    else block.style.removeProperty(side);
    if (!block.getAttribute('style')) block.removeAttribute('style');
  });
  if (editor.innerHTML === beforeHTML) return false;

  recordDomHistoryTransaction(editor, beforeHTML);
  editor.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
};

export const increaseIndent = (): boolean => changeIndent(INDENT_AMOUNT);
export const decreaseIndent = (): boolean => changeIndent(-INDENT_AMOUNT);

/**
 * Register commands globally
 */
const registerCommand = (command: string, handler: () => void): void => {
  if (typeof window !== 'undefined') {
    (window as any).registerEditorCommand?.(command, handler);
  }
};

/**
 * Initialize global command registration
 */
const initializeCommands = (): void => {
  registerCommand('increaseIndent', increaseIndent);
  registerCommand('decreaseIndent', decreaseIndent);
};

// Initialize on load
if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeCommands);
  } else {
    initializeCommands();
  }
}

export const IndentPlugin = (): Plugin => ({
  name: 'indent',
  
  toolbar: [
    {
      label: 'Increase Indent',
      command: 'increaseIndent',
      type: 'button',
      icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18v2H3V4zm0 14h18v2H3v-2zm8-7h10v2H11v-2zm0 4h10v2H11v-2zM3 8l4 4-4 4V8z"/></svg>',
      shortcut: 'Mod-]'
    },
    {
      label: 'Decrease Indent',
      command: 'decreaseIndent',
      type: 'button',
      icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M3 4h18v2H3V4zm0 14h18v2H3v-2zm8-7h10v2H11v-2zm0 4h10v2H11v-2zM7 8v8l-4-4 4-4z"/></svg>',
      shortcut: 'Mod-['
    }
  ],
  
  commands: {
    increaseIndent,
    decreaseIndent
  },
  
  // No Tab: it is how keyboard users leave the editor (in a list, the list plugin nests items with it).
  keymap: {
    'Mod-]': 'increaseIndent',
    'Mod-[': 'decreaseIndent'
  }
});
