import { createUiDialog, elementOfRange } from '../../shared/uiDialog';
import { notify } from '../../shared/notify';
import type { Plugin } from '@editora/core';
import { findEditorContainerFromSelection, getContentElement } from '../../shared/editorContainerHelpers';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';

/**
 * AnchorPlugin - Native implementation with complete UI/UX dialog
 * 
 * Creates named navigation targets with:
 * - ID uniqueness enforcement
 * - Automatic ID validation and sanitization
 * - URL-safe ID generation
 * - Duplicate collision detection
 * - Reference update on rename
 * - Safe deletion handling
 * - Full UI dialog for adding/editing anchors
 * - Visual hover indicators
 * - Registry sync with DOM
 * 
 * Features:
 * - Add/Edit/Delete anchors with dialog
 * - ID validation (URL-safe, unique)
 * - Visual indicators on hover
 * - Keyboard shortcuts (ESC, Enter)
 * - Auto-sanitization
 * - Mutation observer for cleanup
 */

// --- Anchor Registry ---
const anchorRegistry = new Set<string>();

function recordDomHistoryTransaction(editor: HTMLElement, beforeHTML: string): void {
  if (beforeHTML === editor.innerHTML) return;
  const executor = (window as any).execEditorCommand || (window as any).executeEditorCommand;
  if (typeof executor !== 'function') return;
  try {
    executor('recordDomTransaction', editor, beforeHTML, editor.innerHTML);
  } catch {
    // History plugin may be unavailable.
  }
}

/**
 * Initialize mutation observer to track anchor deletions
 */
function initializeAnchorObserver() {
  if (typeof window === 'undefined') return;
  if ((window as any).__anchorObserverInitialized) return;
  
  (window as any).__anchorObserverInitialized = true;

  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.removedNodes.forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const element = node as HTMLElement;
          
          if (element.classList?.contains('rte-anchor')) {
            const anchorId = element.id;
            if (anchorId) anchorRegistry.delete(anchorId);
          }
          
          const anchors = element.querySelectorAll?.('.rte-anchor');
          anchors?.forEach((anchor: Element) => {
            const anchorId = (anchor as HTMLElement).id;
            if (anchorId) anchorRegistry.delete(anchorId);
          });
        }
      });
    });
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}

/**
 * Validate anchor ID
 */
function validateId(id: string): { valid: boolean; error: string } {
  if (!id || id.trim().length === 0) {
    return { valid: false, error: 'Anchor ID cannot be empty' };
  }

  if (id.length > 256) {
    return { valid: false, error: 'Anchor ID must be less than 256 characters' };
  }

  if (!/^[A-Za-z_]/.test(id)) {
    return { valid: false, error: 'Anchor ID must start with a letter or underscore' };
  }

  if (!/^[A-Za-z0-9\-_]+$/.test(id)) {
    return { valid: false, error: 'Anchor ID can only contain letters, numbers, hyphens, and underscores' };
  }

  return { valid: true, error: '' };
}

/**
 * Sync anchor registry with DOM (multi-instance safe)
 */
function syncAnchorRegistry() {
  const editorContainer = findEditorContainerFromSelection();
  if (!editorContainer) return;
  
  const editor = getContentElement(editorContainer);
  if (!editor) return;
  
  const anchors = editor.querySelectorAll('.rte-anchor');
  const domAnchors = new Set<string>();

  anchors.forEach((anchor) => {
    const id = (anchor as HTMLElement).id;
    if (id) domAnchors.add(id);
  });

  anchorRegistry.clear();
  domAnchors.forEach((id) => anchorRegistry.add(id));
}

/** Asks for an anchor's name: a new one, or `currentId` changed. */
function createAnchorDialog(mode: 'add' | 'edit', currentId?: string, onSave?: (id: string) => void, savedRange?: Range) {
  document.querySelectorAll('.rte-anchor-dialog-overlay').forEach((el) => el.remove());
  syncAnchorRegistry();

  const ui = createUiDialog({
    source: elementOfRange(savedRange) ?? document.activeElement,
    title: mode === 'add' ? 'Add Anchor' : 'Edit Anchor',
    name: 'rte-anchor-dialog',
    dialogClass: 'rte-anchor-dialog',
    width: 420,
  });
  ui.body.innerHTML = `
    <div class="rte-ui-field">
      <label for="anchor-id-input">Name</label>
      <input id="anchor-id-input" class="rte-ui-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="section-introduction" aria-describedby="anchor-id-error anchor-id-help">
      <p id="anchor-id-error" class="rte-ui-error-text rte-anchor-error" role="alert" hidden></p>
      <p id="anchor-id-help" class="rte-ui-help">Letters, numbers, hyphens and underscores. A link to #name jumps here.</p>
    </div>`;
  ui.footer.innerHTML = `
    <button type="button" class="rte-ui-button" data-action="cancel">Cancel</button>
    <button type="button" class="rte-ui-button primary" data-action="save">${mode === 'add' ? 'Add Anchor' : 'Save Changes'}</button>`;
  const input = ui.body.querySelector('input')!;
  const error = ui.body.querySelector<HTMLElement>('.rte-anchor-error')!;
  const saveButton = ui.footer.querySelector<HTMLButtonElement>('[data-action="save"]')!;
  input.value = currentId || '';

  const problem = (value: string): string => {
    const validation = validateId(value);
    if (!validation.valid) return validation.error;
    const taken = anchorRegistry.has(value) && (mode === 'add' || value !== currentId);
    return taken ? `There is already an anchor named \u201c${value}\u201d.` : '';
  };
  const check = () => {
    const value = input.value.trim();
    const message = value ? problem(value) : '';
    error.textContent = message;
    error.hidden = !message;
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    saveButton.disabled = !value || !!message;
  };
  const save = () => {
    const value = input.value.trim();
    if (!value || problem(value)) return;
    onSave?.(value);
    ui.close();
  };

  input.addEventListener('input', check);
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    save();
  });
  saveButton.addEventListener('click', save);
  ui.footer.querySelector('[data-action="cancel"]')!.addEventListener('click', ui.close);
  check();
  ui.open();
  input.focus();
}

/**
 * Insert anchor at cursor
 */
function insertAnchor(anchorId: string, savedRange?: Range) {
  let range: Range;
  
  if (savedRange) {
    range = savedRange;
  } else {
    const selection = activeSelection();
    if (!selection || selection.rangeCount === 0) return;
    range = selection.getRangeAt(0);
  }

  let historyEditor: HTMLElement | null = null;
  let ancestor: Node | null = range.startContainer;
  while (ancestor && ancestor !== document.body) {
    if (ancestor.nodeType === Node.ELEMENT_NODE) {
      const el = ancestor as HTMLElement;
      if (el.getAttribute('contenteditable') === 'true') {
        historyEditor = el;
        break;
      }
    }
    ancestor = ancestor.parentNode;
  }
  const beforeHTML = historyEditor?.innerHTML ?? '';

  // Create anchor element
  const anchor = document.createElement('span');
  anchor.id = anchorId;
  anchor.className = 'rte-anchor';
  anchor.setAttribute('data-type', 'anchor');
  anchor.setAttribute('data-anchor-id', anchorId);
  anchor.setAttribute('title', `Anchor: ${anchorId}`);
  
  // Add inline styles for visibility
  anchor.style.cssText = `
    display: inline;
    position: relative;
    cursor: pointer;
  `;

  range.insertNode(anchor);
  anchorRegistry.add(anchorId);

  // Move cursor after anchor
  range.setStartAfter(anchor);
  range.collapse(true);
  const sel = activeSelection();
  if (sel) {
    sel.removeAllRanges();
    sel.addRange(range);
  }
  
  // Trigger history + input event to update editor state
  if (historyEditor) {
    recordDomHistoryTransaction(historyEditor, beforeHTML);
    historyEditor.dispatchEvent(new Event('input', { bubbles: true }));
  } else {
    const editorContainer = findEditorContainerFromSelection();
    if (editorContainer) {
      const contentElement = getContentElement(editorContainer);
      if (contentElement) {
        contentElement.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  }
  
  // Add hover CSS if not already present
  addAnchorStyles();
}

/**
 * Add anchor hover styles
 */
function addAnchorStyles() {
  if (document.getElementById('rte-anchor-styles')) return;
  
  const style = createStyleElement();
  style.id = 'rte-anchor-styles';
  style.textContent = `
    .rte-anchor {
      display: inline;
      position: relative;
      cursor: pointer;
      transition: all 0.2s ease;
    }
    
    .rte-anchor:hover::before {
      content: '⚓';
      position: absolute;
      top: -1.2em;
      left: 0;
      background: #333;
      color: #fff;
      padding: 2px 6px;
      border-radius: 3px;
      font-size: 0.8em;
      white-space: nowrap;
      z-index: 100;
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
    }
    
    .rte-anchor:hover::after {
      content: attr(data-anchor-id);
      position: absolute;
      top: -1.2em;
      left: 1.4em;
      background: #333;
      color: #fff;
      padding: 2px 6px;
      border-radius: 3px;
      font-size: 0.75em;
      font-family: 'Courier New', monospace;
      white-space: nowrap;
      z-index: 100;
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
    }
    
    [contenteditable='true'] .rte-anchor::before {
      content: '';
      position: absolute;
      width: 8px;
      height: 8px;
      background: #0066cc;
      border-radius: 50%;
      top: -3px;
      left: 0;
      opacity: 0.5;
      transition: opacity 0.2s ease;
    }
    
    [contenteditable='true'] .rte-anchor:hover::before {
      opacity: 1;
      width: auto;
      height: auto;
      background: #333;
      border-radius: 3px;
      top: -1.2em;
      padding: 2px 6px;
      font-size: 0.8em;
      content: '⚓';
    }
    
    @media print {
      .rte-anchor::before,
      .rte-anchor::after {
        display: none;
      }
      .rte-anchor {
        cursor: auto;
      }
    }
    
    .rte-anchor:focus {
      outline: 2px solid #0066cc;
      outline-offset: 2px;
    }
  `;
  document.head.appendChild(style);
}

export const AnchorPlugin = (): Plugin => {
  // Initialize observer
  if (typeof window !== 'undefined') {
    initializeAnchorObserver();
    addAnchorStyles();
  }

  return {
    name: "anchor",

    toolbar: [
      {
        label: "Anchor",
        command: "insertAnchor",
        icon: '<svg width="24px" height="24px" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><g stroke-width="0"></g><g stroke-linecap="round" stroke-linejoin="round"></g><g> <path d="M12 8.4C13.4912 8.4 14.7 7.19117 14.7 5.7C14.7 4.20883 13.4912 3 12 3C10.5088 3 9.3 4.20883 9.3 5.7C9.3 7.19117 10.5088 8.4 12 8.4ZM12 8.4V20.9999M12 20.9999C9.61305 20.9999 7.32387 20.0518 5.63604 18.364C3.94821 16.6761 3 14.3869 3 12H5M12 20.9999C14.3869 20.9999 16.6761 20.0518 18.364 18.364C20.0518 16.6761 21 14.3869 21 12H19" stroke="#000000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path> </g></svg>',
        shortcut: 'Mod-Shift-k'
      },
    ],

    commands: {
      insertAnchor: () => {
        try {
          const selection = activeSelection();
          if (!selection || selection.rangeCount === 0) {
            notify('Please place your cursor where you want to insert the anchor.');
            return false;
          }
          
          const savedRange = selection.getRangeAt(0).cloneRange();
          
          createAnchorDialog('add', '', (anchorId) => {
            insertAnchor(anchorId, savedRange);
          }, savedRange);
          return true;
        } catch (error) {
          console.error('Failed to insert anchor:', error);
          return false;
        }
      },
    },

    keymap: {
      'Mod-Shift-k': 'insertAnchor',
    },
  };
};
