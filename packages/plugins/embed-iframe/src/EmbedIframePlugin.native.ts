import { createUiDialog } from '../../shared/uiDialog';
import { UI_ICONS } from '../../shared/uiKit';
import { soleEditor } from '../../shared/editorPlugins';
import type { Plugin } from '@editora/core';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';

/**
 * EmbedIframePlugin - Native implementation for embedding external content
 * 
 * Features:
 * - Full-featured dialog with General and Advanced tabs
 * - Embed YouTube, Vimeo, Google Maps, and other iframe content
 * - Responsive aspect ratio presets (21x9, 16x9, 4x3, 1x1)
 * - Inline value sizing with constrain proportions
 * - Advanced options: name, title, long description, border, scrollbar
 * - Auto-conversion of YouTube/Vimeo URLs to embed format
 * - Security validation (HTTPS only)
 * - Multi-instance support
 * 
 * Commands:
 * - openEmbedIframeDialog: Opens the embed iframe dialog
 * 
 * UI/UX Features:
 * - Vertical tab navigation (General/Advanced)
 * - Size presets dropdown
 * - Width/Height inputs with lock/unlock proportions button
 * - Checkboxes for border and scrollbar options
 * - Form validation
 * - Responsive CSS classes for aspect ratios
 */

const SIZE_OPTIONS = [
  { label: 'Set width and height', value: 'inline' },
  { label: 'Full width, 21:9', value: '21x9' },
  { label: 'Full width, 16:9', value: '16x9' },
  { label: 'Full width, 4:3', value: '4x3' },
  { label: 'Full width, square', value: '1x1' },
];
let selectedIframeObject: HTMLElement | null = null;

declare global {
  interface Window {
    __embedIframeObjectSelectionInitialized?: boolean;
  }
}

// Per-editor instance state
const editorStates = new WeakMap<HTMLElement, {
  closeUi: (() => void) | null;
  savedRange: Range | null;
  activeTab: 'general' | 'advanced';
  formData: {
    src: string;
    selectedSize: string;
    width: string;
    height: string;
    constrainProportions: boolean;
    name: string;
    title: string;
    longDescription: string;
    descriptionUrl: string;
    showBorder: boolean;
    enableScrollbar: boolean;
  };
}>();

/**
 * Get or create state for an editor element
 */
const getEditorState = (editorElement: HTMLElement) => {
  if (!editorStates.has(editorElement)) {
    editorStates.set(editorElement, {
      closeUi: null,
      savedRange: null,
      activeTab: 'general',
      formData: {
        src: '',
        selectedSize: 'inline',
        width: '100%',
        height: '400px',
        constrainProportions: true,
        name: '',
        title: '',
        longDescription: '',
        descriptionUrl: '',
        showBorder: true,
        enableScrollbar: true
      }
    });
  }
  return editorStates.get(editorElement)!;
};

function getElementForNode(node: Node | null): HTMLElement | null {
  if (!node) return null;
  return node.nodeType === Node.ELEMENT_NODE ? node as HTMLElement : node.parentElement;
}

function resolveEditorElement(context?: any): HTMLElement | null {
  const contextEditor = context?.editorElement;
  if (contextEditor instanceof HTMLElement) return contextEditor;

  const contextContent = context?.contentElement;
  if (contextContent instanceof HTMLElement) {
    const root = contextContent.closest('[data-editora-editor], .rte-editor, .editora-editor, editora-editor');
    if (root instanceof HTMLElement) return root;
    return contextContent;
  }

  const commandRoot = (window as any).__editoraCommandEditorRoot;
  if (commandRoot instanceof HTMLElement) return commandRoot;

  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) {
    const selectedElement = getElementForNode(selection.getRangeAt(0).startContainer);
    const root = selectedElement?.closest('[data-editora-editor], .rte-editor, .editora-editor, editora-editor');
    if (root instanceof HTMLElement) return root;
  }

  const activeElement = document.activeElement;
  if (activeElement instanceof HTMLElement) {
    const root = activeElement.closest('[data-editora-editor], .rte-editor, .editora-editor, editora-editor');
    if (root instanceof HTMLElement) return root;
  }

  return soleEditor('[data-editora-editor], .rte-editor, .editora-editor, editora-editor');
}

function resolveContentElement(editorElement: HTMLElement): HTMLElement | null {
  if (editorElement.getAttribute('contenteditable') === 'true') return editorElement;
  return editorElement.querySelector('.rte-content, .editora-content, [contenteditable="true"]') as HTMLElement | null;
}

function getContentElementForNode(node: Node | null): HTMLElement | null {
  const element = getElementForNode(node);
  return element?.closest('.rte-content, .editora-content, [contenteditable="true"]') as HTMLElement | null;
}

function getSelectionRangeInContent(contentEl: HTMLElement): Range | null {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return null;

  const range = selection.getRangeAt(0);
  if (!contentEl.contains(range.startContainer) || !contentEl.contains(range.endContainer)) {
    return null;
  }

  return range.cloneRange();
}

function recordDomHistoryTransaction(editor: HTMLElement, beforeHTML: string, afterHTML: string): void {
  if (beforeHTML === afterHTML) return;
  if (typeof (window as any).execEditorCommand === 'function') {
    (window as any).execEditorCommand('recordDomTransaction', editor, beforeHTML, afterHTML);
    return;
  }

  if (typeof (window as any).executeEditorCommand !== 'function') return;

  try {
    (window as any).executeEditorCommand('recordDomTransaction', { editor, beforeHTML, afterHTML });
  } catch {
    // History plugin may be unavailable.
  }
}

function getTopLevelChildForNode(contentEl: HTMLElement, node: Node): ChildNode | null {
  let current: Node | null = node;

  while (current && current.parentNode && current.parentNode !== contentEl) {
    current = current.parentNode;
  }

  return current && current.parentNode === contentEl ? current as ChildNode : null;
}

function isIframeWrapperElement(element: HTMLElement, iframe: HTMLIFrameElement): boolean {
  if (element.tagName !== 'P') return false;

  return Array.from(element.childNodes).every((child) => {
    if (child === iframe) return true;
    if (child.nodeType === Node.ELEMENT_NODE) return (child as Element).tagName === 'BR';
    return child.nodeType === Node.TEXT_NODE && !child.textContent?.trim();
  });
}

function getIframeObjectFromTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;

  const iframe = target.closest('iframe');
  if (iframe instanceof HTMLIFrameElement) {
    const contentEl = getContentElementForNode(iframe);
    if (!contentEl) return null;

    const parent = iframe.parentElement;
    if (parent && parent.parentElement === contentEl && isIframeWrapperElement(parent, iframe)) {
      return parent;
    }

    return iframe;
  }

  const wrapper = target.closest('p');
  if (!(wrapper instanceof HTMLElement)) return null;

  const wrapperContentEl = getContentElementForNode(wrapper);
  if (!wrapperContentEl || wrapper.parentElement !== wrapperContentEl) return null;

  const directIframe = Array.from(wrapper.children).find(
    (child): child is HTMLIFrameElement => child instanceof HTMLIFrameElement,
  );

  return directIframe && isIframeWrapperElement(wrapper, directIframe) ? wrapper : null;
}

function clearSelectedIframeObject(): void {
  if (!selectedIframeObject) return;
  selectedIframeObject.classList.remove('rte-selected-embed-object');
  selectedIframeObject.querySelector('iframe')?.removeAttribute('data-rte-selected-object');
  if (selectedIframeObject instanceof HTMLIFrameElement) {
    selectedIframeObject.removeAttribute('data-rte-selected-object');
  }
  selectedIframeObject = null;
}

function selectIframeObject(object: HTMLElement): void {
  if (selectedIframeObject === object) return;

  clearSelectedIframeObject();
  selectedIframeObject = object;
  object.classList.add('rte-selected-embed-object');

  const iframe = object instanceof HTMLIFrameElement
    ? object
    : object.querySelector('iframe');
  iframe?.setAttribute('data-rte-selected-object', 'true');

  const selection = activeSelection();
  if (!selection) return;

  const range = document.createRange();
  range.selectNode(object);
  selection.removeAllRanges();
  selection.addRange(range);
}

function placeCaretNearRemovedObject(contentEl: HTMLElement, referenceNode: ChildNode | null): void {
  const selection = activeSelection();
  if (!selection) return;

  const range = document.createRange();
  if (referenceNode && referenceNode.parentNode === contentEl) {
    range.setStartBefore(referenceNode);
  } else {
    range.selectNodeContents(contentEl);
    range.collapse(false);
  }

  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function ensureEditableContentHasBlock(contentEl: HTMLElement): void {
  if (contentEl.childNodes.length > 0) return;
  const paragraph = document.createElement('p');
  paragraph.appendChild(document.createElement('br'));
  contentEl.appendChild(paragraph);
}

function deleteSelectedIframeObject(): boolean {
  if (!selectedIframeObject || !selectedIframeObject.isConnected) {
    clearSelectedIframeObject();
    return false;
  }

  const object = selectedIframeObject;
  const contentEl = getContentElementForNode(object);
  if (!contentEl) {
    clearSelectedIframeObject();
    return false;
  }

  const beforeHTML = contentEl.innerHTML;
  const nextSibling = object.nextSibling;
  object.remove();
  ensureEditableContentHasBlock(contentEl);
  clearSelectedIframeObject();
  placeCaretNearRemovedObject(contentEl, nextSibling);

  const afterHTML = contentEl.innerHTML;
  recordDomHistoryTransaction(contentEl, beforeHTML, afterHTML);
  contentEl.dispatchEvent(new window.Event('input', { bubbles: true }));
  return beforeHTML !== afterHTML;
}

function injectEmbedObjectSelectionStyles(): void {
  if (document.getElementById('embed-iframe-object-selection-styles')) return;

  const style = createStyleElement();
  style.id = 'embed-iframe-object-selection-styles';
  style.textContent = `
    .rte-selected-embed-object {
      outline: 2px solid #2563eb;
      outline-offset: 3px;
      border-radius: 4px;
    }

    .rte-content iframe,
    .editora-content iframe,
    [contenteditable="true"] iframe {
      pointer-events: none;
    }

    .rte-selected-embed-object iframe,
    iframe.rte-selected-embed-object {
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.28);
    }
  `;

  document.head.appendChild(style);
}

function initializeIframeObjectSelection(): void {
  if (typeof window === 'undefined' || window.__embedIframeObjectSelectionInitialized) return;
  window.__embedIframeObjectSelectionInitialized = true;
  injectEmbedObjectSelectionStyles();

  document.addEventListener('pointerdown', (event) => {
    const object = getIframeObjectFromTarget(event.target);
    if (!object) {
      const target = event.target as Element | null;
      if (!target?.closest?.('.rte-embed-iframe-overlay')) {
        clearSelectedIframeObject();
      }
      return;
    }

    event.preventDefault();
    getContentElementForNode(object)?.focus();
    selectIframeObject(object);
  }, true);

  document.addEventListener('keydown', (event) => {
    if (!selectedIframeObject) return;

    if (event.key === 'Escape') {
      clearSelectedIframeObject();
      return;
    }

    if (event.key !== 'Backspace' && event.key !== 'Delete') return;

    event.preventDefault();
    event.stopPropagation();
    deleteSelectedIframeObject();
  }, true);
}

function convertToEmbedUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, '');

    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      if (id) return `https://www.youtube.com/embed/${encodeURIComponent(id)}`;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const id = url.searchParams.get('v');
      if (id) return `https://www.youtube.com/embed/${encodeURIComponent(id)}`;
      const embedMatch = url.pathname.match(/^\/embed\/([^/]+)/);
      if (embedMatch?.[1]) return `https://www.youtube.com/embed/${encodeURIComponent(embedMatch[1])}`;
    }

    if (host === 'vimeo.com') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      if (id && /^\d+$/.test(id)) return `https://player.vimeo.com/video/${id}`;
    }

    return rawUrl;
  } catch {
    return rawUrl;
  }
}

function isValidEmbedUrl(value: string): boolean {
  // Modern URL parsers percent-encode whitespace in the host instead of
  // throwing, so "http://not a url" would otherwise parse as valid.
  if (/\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.length > 0;
  } catch {
    return false;
  }
}

export const EmbedIframePlugin = (): Plugin => {
  return {
    name: 'embedIframe',
    init: initializeIframeObjectSelection,
    
    toolbar: [
      {
        label: 'Embed Content',
        command: 'openEmbedIframeDialog',
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M19 6V5H5v14h2A13 13 0 0 1 19 6Zm0 1.4c-.8.8-1.6 2.4-2.2 4.6H19V7.4Zm0 5.6h-2.4c-.4 1.8-.6 3.8-.6 6h3v-6Zm-4 6c0-2.2.2-4.2.6-6H13c-.7 1.8-1.1 3.8-1.1 6h3Zm-4 0c0-2.2.4-4.2 1-6H9.6A12 12 0 0 0 8 19h3ZM4 3h16c.6 0 1 .4 1 1v16c0 .6-.4 1-1 1H4a1 1 0 0 1-1-1V4c0-.6.4-1 1-1Zm11.8 9c.4-1.9 1-3.4 1.8-4.5a9.2 9.2 0 0 0-4 4.5h2.2Zm-3.4 0a12 12 0 0 1 2.8-4 12 12 0 0 0-5 4h2.2Z" fill-rule="nonzero"></path></svg>',
        shortcut: 'Mod-Shift-e',
        type: 'button'
      }
    ],

    commands: {
      openEmbedIframeDialog: (_params?: unknown, context?: any) => {
        createEmbedDialog(resolveEditorElement(context) || undefined);
        return true;
      }
    },

    keymap: {
      'Mod-Shift-e': 'openEmbedIframeDialog'
    }
  };
};

function createEmbedDialog(editorElement?: HTMLElement): void {
  document.querySelectorAll('.rte-embed-iframe-overlay').forEach((el) => el.remove());

  // If no editor element provided, find the currently focused one
  if (!editorElement) {
    const focusedElement = document.activeElement;
    if (focusedElement && focusedElement.closest('[data-editora-editor]')) {
      editorElement = focusedElement.closest('[data-editora-editor]') as HTMLElement;
    }
  }

  if (!editorElement) {
    console.warn('Editor element not found');
    return;
  }

  const state = getEditorState(editorElement);
  state.closeUi?.();
  const contentEl = resolveContentElement(editorElement);
  state.savedRange = contentEl ? getSelectionRangeInContent(contentEl) : null;

  // Reset form data
  state.formData = {
    src: '',
    selectedSize: 'inline',
    width: '100%',
    height: '400px',
    constrainProportions: true,
    name: '',
    title: '',
    longDescription: '',
    descriptionUrl: '',
    showBorder: true,
    enableScrollbar: true
  };
  
  state.activeTab = 'general';

  const ui = createUiDialog({
    source: contentEl ?? editorElement,
    title: 'Embed Web Page',
    name: 'embed-iframe-dialog',
    overlayClass: 'rte-embed-iframe-overlay',
    dialogClass: 'embed-iframe-dialog',
    closeClass: 'rte-embed-iframe-close',
    onCancel: () => closeDialog(editorElement!),
  });
  const dialog = ui.dialog;
  ui.body.innerHTML = `
    <div class="rte-ui-segments rte-tab-buttons" role="group" aria-label="Settings">
      <button type="button" class="rte-tab-button active" data-tab="general" aria-pressed="true">General</button>
      <button type="button" class="rte-tab-button" data-tab="advanced" aria-pressed="false">Advanced</button>
    </div>
    <div class="rte-tab-content">
      <div class="rte-tab-panel rte-ui-stack" data-panel="general">
        <div class="rte-ui-field">
          <label for="iframe-src">Address</label>
          <input type="url" class="rte-ui-input" id="iframe-src" placeholder="https://example.com" required aria-describedby="iframe-src-error iframe-src-help" />
          <p class="rte-ui-error-text" id="iframe-src-error" role="alert" hidden></p>
          <p class="rte-ui-help" id="iframe-src-help">A page, a map or a video. Some sites do not allow their pages to be embedded.</p>
        </div>
        <div class="rte-ui-field">
          <label for="iframe-size">Size</label>
          <select class="rte-ui-input" id="iframe-size">
            ${SIZE_OPTIONS.map(opt => `<option value="${opt.value}">${opt.label}</option>`).join('')}
          </select>
        </div>
        <div id="dimensions-row">
          <div class="rte-ui-field">
            <label for="iframe-width">Width</label>
            <input type="text" class="rte-ui-input" id="iframe-width" value="100%" />
          </div>
          <div class="rte-ui-field">
            <label for="iframe-height">Height</label>
            <input type="text" class="rte-ui-input" id="iframe-height" value="400px" />
          </div>
          <button type="button" class="rte-ui-icon-button rte-constrain-btn locked" id="constrain-btn" aria-label="Keep proportions" aria-pressed="true" title="Keep proportions">${UI_ICONS.lock}</button>
        </div>
      </div>
      <div class="rte-tab-panel rte-ui-stack" data-panel="advanced" data-off>
        <div class="rte-ui-field">
          <label for="iframe-title">Title, read by screen readers</label>
          <input type="text" class="rte-ui-input" id="iframe-title" />
        </div>
        <div class="rte-ui-field">
          <label for="iframe-name">Frame name</label>
          <input type="text" class="rte-ui-input" id="iframe-name" />
        </div>
        <div class="rte-ui-field">
          <label for="iframe-longdesc">Description</label>
          <textarea class="rte-ui-input" id="iframe-longdesc" rows="2"></textarea>
        </div>
        <div class="rte-ui-field">
          <label for="iframe-desc-url">Address of a longer description</label>
          <input type="url" class="rte-ui-input" id="iframe-desc-url" placeholder="https://example.com/description" aria-describedby="iframe-desc-url-error" />
          <p class="rte-ui-error-text" id="iframe-desc-url-error" role="alert" hidden></p>
        </div>
        <label class="rte-ui-check"><input type="checkbox" id="iframe-border" checked /> Show a border</label>
        <label class="rte-ui-check"><input type="checkbox" id="iframe-scrollbar" checked /> Let the page scroll</label>
      </div>
    </div>`;
  ui.footer.innerHTML = `
    <button type="button" class="rte-ui-button" id="cancel-btn">Cancel</button>
    <button type="button" class="rte-ui-button primary" id="save-btn">Embed</button>`;

  state.closeUi = ui.close;
  // Add event listeners
  setupDialogEventListeners(dialog, editorElement);
  
  injectEmbedDialogStyles();
  ui.open();
  dialog.querySelector<HTMLInputElement>('#iframe-src')?.focus();
}

function setupDialogEventListeners(dialog: HTMLElement, editorElement: HTMLElement): void {
  // Tab switching
  dialog.querySelectorAll('.rte-tab-button').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).getAttribute('data-tab') as 'general' | 'advanced';
      if (tab) switchTab(dialog, tab, editorElement);
    });
  });

  // Size dropdown
  const sizeSelect = dialog.querySelector('#iframe-size') as HTMLSelectElement;
  sizeSelect?.addEventListener('change', (e) => handleSizeChange(dialog, (e.target as HTMLSelectElement).value, editorElement));

  // Width/Height with proportions
  const widthInput = dialog.querySelector('#iframe-width') as HTMLInputElement;
  const heightInput = dialog.querySelector('#iframe-height') as HTMLInputElement;
  
  widthInput?.addEventListener('input', (e) => handleWidthChange(dialog, (e.target as HTMLInputElement).value, editorElement));
  heightInput?.addEventListener('input', (e) => handleHeightChange(dialog, (e.target as HTMLInputElement).value, editorElement));

  // Constrain proportions button
  dialog.querySelector('#constrain-btn')?.addEventListener('click', () => toggleConstrainProportions(dialog, editorElement));

  // Cancel button
  dialog.querySelector('#cancel-btn')?.addEventListener('click', () => closeDialog(editorElement));

  // Save button
  dialog.querySelector('#save-btn')?.addEventListener('click', () => handleSave(dialog, editorElement));
}

function switchTab(dialog: HTMLElement, tab: 'general' | 'advanced', editorElement: HTMLElement): void {
  const state = getEditorState(editorElement);
  state.activeTab = tab;

  // Update button states
  dialog.querySelectorAll('.rte-tab-button').forEach((btn) => {
    const active = btn.getAttribute('data-tab') === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  // Update panel visibility
  dialog.querySelectorAll('.rte-tab-panel').forEach((panel) => {
    panel.toggleAttribute('data-off', panel.getAttribute('data-panel') !== tab);
  });
}

function handleSizeChange(dialog: HTMLElement, sizeValue: string, editorElement: HTMLElement): void {
  const state = getEditorState(editorElement);
  state.formData.selectedSize = sizeValue;

  const dimensionsRow = dialog.querySelector('#dimensions-row') as HTMLElement;
  const widthInput = dialog.querySelector('#iframe-width') as HTMLInputElement;
  const heightInput = dialog.querySelector('#iframe-height') as HTMLInputElement;

  if (sizeValue === 'inline') {
    dimensionsRow.hidden = false;
    widthInput.value = '100%';
    heightInput.value = '400px';
    state.formData.width = '100%';
    state.formData.height = '400px';
  } else {
    dimensionsRow.hidden = true;
    state.formData.width = '100%';
    state.formData.height = 'auto';
  }
}

/** Keeps the other side at 16:9 while both are in pixels: a width of "50%" says nothing about a height. */
function otherSide(typed: string, other: string, ratio: number): string | null {
  const pixels = /^\s*(\d+(?:\.\d+)?)\s*(px)?\s*$/i;
  const value = pixels.exec(typed);
  return value && !other.trim().endsWith('%') ? `${Math.round(Number(value[1]) * ratio)}px` : null;
}

function handleWidthChange(dialog: HTMLElement, newWidth: string, editorElement: HTMLElement): void {
  const { formData } = getEditorState(editorElement);
  formData.width = newWidth;
  const height = formData.constrainProportions ? otherSide(newWidth, formData.height, 9 / 16) : null;
  if (!height) return;
  formData.height = height;
  dialog.querySelector<HTMLInputElement>('#iframe-height')!.value = height;
}

function handleHeightChange(dialog: HTMLElement, newHeight: string, editorElement: HTMLElement): void {
  const { formData } = getEditorState(editorElement);
  formData.height = newHeight;
  const width = formData.constrainProportions ? otherSide(newHeight, formData.width, 16 / 9) : null;
  if (!width) return;
  formData.width = width;
  dialog.querySelector<HTMLInputElement>('#iframe-width')!.value = width;
}

function toggleConstrainProportions(dialog: HTMLElement, editorElement: HTMLElement): void {
  const { formData } = getEditorState(editorElement);
  const locked = (formData.constrainProportions = !formData.constrainProportions);
  const btn = dialog.querySelector('#constrain-btn')!;
  btn.innerHTML = locked ? UI_ICONS.lock : UI_ICONS.unlock;
  btn.classList.toggle('locked', locked);
  btn.classList.toggle('unlocked', !locked);
  btn.setAttribute('aria-pressed', String(locked));
}

function handleSave(dialog: HTMLElement, editorElement: HTMLElement): void {
  const state = getEditorState(editorElement);

  // Get values from form
  const srcInput = dialog.querySelector('#iframe-src') as HTMLInputElement | null;
  const descUrlInput = dialog.querySelector('#iframe-desc-url') as HTMLInputElement | null;
  let src = srcInput?.value.trim() || '';
  // A pasted "www.example.com" has no scheme; assume https rather than reject
  // it. Anything that already carries a scheme (javascript:, data:, ftp:, ...)
  // is left alone and fails validation below.
  if (src && !/^[a-z][a-z0-9+.-]*:/i.test(src) && /^[^\s/]+\.[^\s/]+/.test(src)) {
    src = `https://${src}`;
    if (srcInput) srcInput.value = src;
  }

  const showFieldError = (input: HTMLInputElement | null, errorId: string, message: string, tab: 'general' | 'advanced') => {
    switchTab(dialog, tab, editorElement);
    const errorEl = dialog.querySelector(`#${errorId}`) as HTMLElement | null;
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    }
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    }
  };
  const clearFieldError = (input: HTMLInputElement | null, errorId: string) => {
    const errorEl = dialog.querySelector(`#${errorId}`) as HTMLElement | null;
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
    input?.removeAttribute('aria-invalid');
  };
  clearFieldError(srcInput, 'iframe-src-error');
  clearFieldError(descUrlInput, 'iframe-desc-url-error');

  if (!src) {
    showFieldError(srcInput, 'iframe-src-error', 'Enter the address of the page.', 'general');
    return;
  }

  // Must parse as a real http(s) URL with a host - a bare "https://" prefix
  // check lets "https://" and "http://not a url" through.
  if (!isValidEmbedUrl(src)) {
    showFieldError(srcInput, 'iframe-src-error', 'Enter an address that starts with https:// or http://.', 'general');
    return;
  }

  const descriptionUrlValue = descUrlInput?.value.trim() || '';
  if (descriptionUrlValue && !isValidEmbedUrl(descriptionUrlValue)) {
    showFieldError(descUrlInput, 'iframe-desc-url-error', 'Enter an address that starts with https:// or http://.', 'advanced');
    return;
  }

  // Get all form values
  const name = (dialog.querySelector('#iframe-name') as HTMLInputElement)?.value.trim();
  const title = (dialog.querySelector('#iframe-title') as HTMLInputElement)?.value.trim();
  const longDescription = (dialog.querySelector('#iframe-longdesc') as HTMLTextAreaElement)?.value.trim();
  const descriptionUrl = descriptionUrlValue;
  const showBorder = (dialog.querySelector('#iframe-border') as HTMLInputElement)?.checked ?? true;
  const enableScrollbar = (dialog.querySelector('#iframe-scrollbar') as HTMLInputElement)?.checked ?? true;

  // Get final dimensions
  let finalWidth = state.formData.width;
  let finalHeight = state.formData.height;
  
  if (state.formData.selectedSize !== 'inline') {
    finalWidth = '100%';
    finalHeight = 'auto';
  }

  // Insert iframe
  insertIframe(editorElement, {
    src,
    width: finalWidth,
    height: finalHeight,
    aspectRatio: state.formData.selectedSize,
    name: name || undefined,
    title: title || undefined,
    longDescription: longDescription || undefined,
    descriptionUrl: descriptionUrl || undefined,
    showBorder,
    enableScrollbar
  });

  closeDialog(editorElement);
}

function insertIframe(editorElement: HTMLElement, data: {
  src: string;
  width: string;
  height: string;
  aspectRatio: string;
  name?: string;
  title?: string;
  longDescription?: string;
  descriptionUrl?: string;
  showBorder: boolean;
  enableScrollbar: boolean;
}): void {
  const state = getEditorState(editorElement);
  const contentEl = resolveContentElement(editorElement);
  if (!contentEl) return;

  const beforeHTML = contentEl.innerHTML;
  const iframe = document.createElement('iframe');
  iframe.src = convertToEmbedUrl(data.src);
  iframe.width = data.width;
  iframe.height = data.height;
  iframe.allowFullscreen = true;
  iframe.setAttribute('frameborder', data.showBorder ? '1' : '0');
  iframe.setAttribute('scrolling', data.enableScrollbar ? 'auto' : 'no');
  iframe.setAttribute('data-aspect-ratio', data.aspectRatio);
  // Tells the editor's input sanitiser this iframe came from the embed dialog (and so, with an
  // http(s) src, may stay) - otherwise the next edit deletes it. Mirrors TRUSTED_EMBED_ATTRIBUTE
  // in @editora/core's sanitizeHTML.
  iframe.setAttribute('data-editora-embed', 'true');

  if (data.aspectRatio !== 'inline') {
    iframe.classList.add(`rte-iframe-${data.aspectRatio}`);
  }
  if (data.name) iframe.name = data.name;
  if (data.title) iframe.title = data.title;
  if (data.longDescription) iframe.setAttribute('data-long-description', data.longDescription);
  if (data.descriptionUrl) iframe.setAttribute('longdesc', data.descriptionUrl);

  const wrapper = document.createElement('p');
  wrapper.appendChild(iframe);
  wrapper.appendChild(document.createElement('br'));

  const range = state.savedRange && contentEl.contains(state.savedRange.commonAncestorContainer)
    ? state.savedRange
    : document.createRange();

  if (!state.savedRange || !contentEl.contains(state.savedRange.commonAncestorContainer)) {
    range.selectNodeContents(contentEl);
    range.collapse(false);
  }

  const topLevelBlock = getTopLevelChildForNode(contentEl, range.startContainer);
  const referenceNode = topLevelBlock ? topLevelBlock.nextSibling : null;
  contentEl.insertBefore(wrapper, referenceNode);

  const nextRange = document.createRange();
  nextRange.setStartAfter(wrapper);
  nextRange.collapse(true);
  const selection = activeSelection();
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(nextRange);
  }

  state.savedRange = null;
  const afterHTML = contentEl.innerHTML;
  recordDomHistoryTransaction(contentEl, beforeHTML, afterHTML);
  // 'iframe' is deliberately excluded from the editor's default sanitizeOnInput
  // allowlist (arbitrary pasted/typed content shouldn't silently embed one) -
  // a plain Event here would otherwise have the sanitizer strip the iframe
  // right back out moments after this explicit, user-initiated insertion.
  // detail.allowedTags marks this specific mutation as trusted without
  // reopening 'iframe' to anything else; sanitizePastedHTML never reads it.
  contentEl.dispatchEvent(new CustomEvent('input', { bubbles: true, detail: { allowedTags: ['iframe'] } }));
}

function closeDialog(editorElement: HTMLElement): void {
  const state = getEditorState(editorElement);
  state.savedRange = null;
  state.closeUi?.();
  state.closeUi = null;
}

function injectEmbedDialogStyles(): void {
  injectEmbedObjectSelectionStyles();
  if (document.getElementById('embed-iframe-dialog-styles')) return;

  const style = createStyleElement();
  style.id = 'embed-iframe-dialog-styles';
  // Both tabs take the same place, so the dialog keeps its size (and its place) when the tab changes.
  style.textContent = `
    .embed-iframe-dialog .rte-tab-content { display: grid; }
    .embed-iframe-dialog .rte-tab-panel { grid-area: 1 / 1; min-width: 0; }
    .embed-iframe-dialog .rte-tab-panel[data-off] { visibility: hidden; }
    .embed-iframe-dialog #dimensions-row { display: grid; grid-template-columns: 1fr 1fr auto; align-items: end; gap: 8px; }
    .embed-iframe-dialog .rte-constrain-btn { width: 34px; height: 34px; border: 1px solid var(--rte-ui-line-strong); }
    .embed-iframe-dialog .rte-constrain-btn.locked { border-color: var(--rte-ui-accent-line); color: var(--rte-ui-text); }
    @media (max-width: 560px) { .embed-iframe-dialog .rte-constrain-btn { width: 42px; height: 42px; } }

    /* Responsive iframe classes */
    .rte-iframe-21x9,
    .rte-iframe-16x9,
    .rte-iframe-4x3,
    .rte-iframe-1x1 {
      position: relative;
      width: 100%;
      padding-bottom: 56.25%;
      height: 0;
      overflow: hidden;
    }

    .rte-iframe-21x9 {
      padding-bottom: 42.857%;
    }

    .rte-iframe-16x9 {
      padding-bottom: 56.25%;
    }

    .rte-iframe-4x3 {
      padding-bottom: 75%;
    }

    .rte-iframe-1x1 {
      padding-bottom: 100%;
    }

    .rte-iframe-21x9 iframe,
    .rte-iframe-16x9 iframe,
    .rte-iframe-4x3 iframe,
    .rte-iframe-1x1 iframe {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
    }
  `;

  document.head.appendChild(style);
}
