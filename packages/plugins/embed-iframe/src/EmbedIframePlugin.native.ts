import { initDialogOverlay } from '../../shared/dialogHelpers';
import type { Plugin } from '@editora/core';
import { mountOverlay } from '../../shared/overlayHost';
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
  { label: 'Inline Value', value: 'inline' },
  { label: 'Responsive - 21x9', value: '21x9' },
  { label: 'Responsive - 16x9', value: '16x9' },
  { label: 'Responsive - 4x3', value: '4x3' },
  { label: 'Responsive - 1x1', value: '1x1' },
];
const DARK_THEME_SELECTOR = '[data-theme="dark"], .dark, .editora-theme-dark';
let selectedIframeObject: HTMLElement | null = null;

declare global {
  interface Window {
    __embedIframeObjectSelectionInitialized?: boolean;
  }
}

// Per-editor instance state
const editorStates = new WeakMap<HTMLElement, {
  dialogElement: HTMLElement | null;
  escapeHandler: ((event: KeyboardEvent) => void) | null;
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
      dialogElement: null,
      escapeHandler: null,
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

function isDarkThemeContext(editorElement?: HTMLElement | null): boolean {
  if (editorElement?.matches(DARK_THEME_SELECTOR) || editorElement?.closest(DARK_THEME_SELECTOR)) {
    return true;
  }

  const active = document.activeElement as HTMLElement | null;
  if (active?.closest(DARK_THEME_SELECTOR)) return true;

  return document.body.matches(DARK_THEME_SELECTOR) || document.documentElement.matches(DARK_THEME_SELECTOR);
}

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

  return document.querySelector('[data-editora-editor], .rte-editor, .editora-editor, editora-editor') as HTMLElement | null;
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

  // Fallback to any editor if none found
  if (!editorElement) {
    editorElement = document.querySelector('[data-editora-editor]') as HTMLElement;
  }

  if (!editorElement) {
    console.warn('Editor element not found');
    return;
  }

  const state = getEditorState(editorElement);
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

  // Create dialog overlay
  const overlay = document.createElement('div');
  initDialogOverlay(overlay);
  overlay.className = 'rte-dialog-overlay rte-embed-iframe-overlay';
  if (isDarkThemeContext(editorElement)) {
    overlay.classList.add('rte-theme-dark');
  }
  overlay.onclick = () => closeDialog(editorElement!);

  // Create dialog content
  const dialog = document.createElement('div');
  dialog.className = 'rte-dialog-content embed-iframe-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'embed-iframe-dialog-title');
  dialog.onclick = (e) => e.stopPropagation();

  dialog.innerHTML = `
    <div class="rte-dialog-header">
      <h3 id="embed-iframe-dialog-title">Embed Iframe</h3>
      <button type="button" class="rte-dialog-close" aria-label="Close">×</button>
    </div>
    <div class="rte-dialog-body">
      <div class="rte-vertical-tabs">
        <div class="rte-tab-buttons">
          <button type="button" class="rte-tab-button active" data-tab="general">General</button>
          <button type="button" class="rte-tab-button" data-tab="advanced">Advanced</button>
        </div>
        <div class="rte-tab-content">
          <div class="rte-tab-panel" data-panel="general" style="display: block;">
            <div class="rte-form-group">
              <label class="rte-form-label" for="iframe-src">Source</label>
              <input type="url" class="rte-form-input" id="iframe-src" placeholder="https://example.com" required aria-describedby="iframe-src-error" />
              <div class="rte-form-error" id="iframe-src-error" role="alert" hidden></div>
            </div>
            <div class="rte-form-group">
              <label class="rte-form-label" for="iframe-size">Size</label>
              <select class="rte-form-select" id="iframe-size">
                ${SIZE_OPTIONS.map(opt => `<option value="${opt.value}">${opt.label}</option>`).join('')}
              </select>
            </div>
            <div class="rte-form-row" id="dimensions-row">
              <div class="rte-form-group">
                <label class="rte-form-label" for="iframe-width">Width</label>
                <input type="text" class="rte-form-input" id="iframe-width" placeholder="100%" value="100%" />
              </div>
              <div class="rte-form-group">
                <label class="rte-form-label" for="iframe-height">Height</label>
                <input type="text" class="rte-form-input" id="iframe-height" placeholder="400px" value="400px" />
              </div>
              <div class="rte-form-group constrain-group">
                <button type="button" class="rte-constrain-btn locked" id="constrain-btn" title="Unlock proportions">🔒</button>
              </div>
            </div>
          </div>
          <div class="rte-tab-panel" data-panel="advanced" style="display: none;">
            <div class="rte-form-group">
              <label class="rte-form-label" for="iframe-name">Name</label>
              <input type="text" class="rte-form-input" id="iframe-name" placeholder="Iframe name" />
            </div>
            <div class="rte-form-group">
              <label class="rte-form-label" for="iframe-title">Title</label>
              <input type="text" class="rte-form-input" id="iframe-title" placeholder="Iframe title" />
            </div>
            <div class="rte-form-group">
              <label class="rte-form-label" for="iframe-longdesc">Long Description</label>
              <textarea class="rte-form-textarea" id="iframe-longdesc" placeholder="Detailed description of the iframe content" rows="3"></textarea>
            </div>
            <div class="rte-form-group">
              <label class="rte-form-label" for="iframe-desc-url">Description URL</label>
              <input type="url" class="rte-form-input" id="iframe-desc-url" placeholder="https://example.com/description" aria-describedby="iframe-desc-url-error" />
              <div class="rte-form-error" id="iframe-desc-url-error" role="alert" hidden></div>
            </div>
            <div class="rte-form-group">
              <label class="rte-checkbox-label">
                <input type="checkbox" id="iframe-border" checked />
                Show iframe border
              </label>
            </div>
            <div class="rte-form-group">
              <label class="rte-checkbox-label">
                <input type="checkbox" id="iframe-scrollbar" checked />
                Enable scrollbar
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="rte-dialog-footer">
      <button type="button" class="rte-btn rte-btn-secondary" id="cancel-btn">Cancel</button>
      <button type="submit" class="rte-btn rte-btn-primary" id="save-btn">Save</button>
    </div>
  `;

  overlay.appendChild(dialog);
  mountOverlay(overlay);
  state.dialogElement = overlay;
  state.escapeHandler = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closeDialog(editorElement!);
  };
  document.addEventListener('keydown', state.escapeHandler, true);

  // Add event listeners
  setupDialogEventListeners(dialog, editorElement);
  
  // Inject styles
  injectEmbedDialogStyles();

  // Focus first input
  setTimeout(() => {
    (dialog.querySelector('#iframe-src') as HTMLInputElement)?.focus();
  }, 100);
}

function setupDialogEventListeners(dialog: HTMLElement, editorElement: HTMLElement): void {
  // Close button
  dialog.querySelector('.rte-dialog-close')?.addEventListener('click', () => closeDialog(editorElement));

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
    btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
  });

  // Update panel visibility
  dialog.querySelectorAll('.rte-tab-panel').forEach((panel) => {
    (panel as HTMLElement).style.display = panel.getAttribute('data-panel') === tab ? 'block' : 'none';
  });
}

function handleSizeChange(dialog: HTMLElement, sizeValue: string, editorElement: HTMLElement): void {
  const state = getEditorState(editorElement);
  state.formData.selectedSize = sizeValue;

  const dimensionsRow = dialog.querySelector('#dimensions-row') as HTMLElement;
  const widthInput = dialog.querySelector('#iframe-width') as HTMLInputElement;
  const heightInput = dialog.querySelector('#iframe-height') as HTMLInputElement;

  if (sizeValue === 'inline') {
    dimensionsRow.style.display = 'flex';
    widthInput.value = '100%';
    heightInput.value = '400px';
    state.formData.width = '100%';
    state.formData.height = '400px';
  } else {
    dimensionsRow.style.display = 'none';
    state.formData.width = '100%';
    state.formData.height = 'auto';
  }
}

function handleWidthChange(dialog: HTMLElement, newWidth: string, editorElement: HTMLElement): void {
  const state = getEditorState(editorElement);
  state.formData.width = newWidth;

  if (state.formData.constrainProportions && state.formData.selectedSize === 'inline') {
    const widthValue = parseFloat(newWidth);
    if (!isNaN(widthValue)) {
      const heightValue = (widthValue * 9) / 16; // 16:9 aspect ratio
      state.formData.height = `${heightValue}px`;
      const heightInput = dialog.querySelector('#iframe-height') as HTMLInputElement;
      if (heightInput) heightInput.value = state.formData.height;
    }
  }
}

function handleHeightChange(dialog: HTMLElement, newHeight: string, editorElement: HTMLElement): void {
  const state = getEditorState(editorElement);
  state.formData.height = newHeight;

  if (state.formData.constrainProportions && state.formData.selectedSize === 'inline') {
    const heightValue = parseFloat(newHeight);
    if (!isNaN(heightValue)) {
      const widthValue = (heightValue * 16) / 9; // 16:9 aspect ratio
      state.formData.width = `${widthValue}px`;
      const widthInput = dialog.querySelector('#iframe-width') as HTMLInputElement;
      if (widthInput) widthInput.value = state.formData.width;
    }
  }
}

function toggleConstrainProportions(dialog: HTMLElement, editorElement: HTMLElement): void {
  const state = getEditorState(editorElement);
  state.formData.constrainProportions = !state.formData.constrainProportions;
  const btn = dialog.querySelector('#constrain-btn') as HTMLButtonElement;
  
  if (btn) {
    btn.textContent = state.formData.constrainProportions ? '🔒' : '🔓';
    btn.className = `rte-constrain-btn ${state.formData.constrainProportions ? 'locked' : 'unlocked'}`;
    btn.title = state.formData.constrainProportions ? 'Unlock proportions' : 'Lock proportions';
  }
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
    showFieldError(srcInput, 'iframe-src-error', 'Please enter a source URL.', 'general');
    return;
  }

  // Must parse as a real http(s) URL with a host - a bare "https://" prefix
  // check lets "https://" and "http://not a url" through.
  if (!isValidEmbedUrl(src)) {
    showFieldError(srcInput, 'iframe-src-error', 'Enter a valid URL starting with https:// or http://.', 'general');
    return;
  }

  const descriptionUrlValue = descUrlInput?.value.trim() || '';
  if (descriptionUrlValue && !isValidEmbedUrl(descriptionUrlValue)) {
    showFieldError(descUrlInput, 'iframe-desc-url-error', 'Enter a valid URL starting with https:// or http://.', 'advanced');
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
  if (state.escapeHandler) {
    document.removeEventListener('keydown', state.escapeHandler, true);
    state.escapeHandler = null;
  }
  if (state.dialogElement) {
    state.dialogElement.remove();
    state.dialogElement = null;
  }
}

function injectEmbedDialogStyles(): void {
  injectEmbedObjectSelectionStyles();
  if (document.getElementById('embed-iframe-dialog-styles')) return;

  const style = createStyleElement();
  style.id = 'embed-iframe-dialog-styles';
  style.textContent = `
    /* Embed Iframe Dialog Styles */
    .embed-iframe-dialog {
      max-width: 600px;
      width: 100%;
    }

    .rte-vertical-tabs {
      display: flex;
      gap: 20px;
      min-height: 400px;
    }

    .rte-tab-buttons {
      display: flex;
      flex-direction: column;
      width: 120px;
      border-right: 1px solid #e1e5e9;
    }

    .rte-tab-button {
      padding: 12px 16px;
      border: none;
      background: none;
      text-align: left;
      cursor: pointer;
      font-size: 14px;
      font-weight: 500;
      color: #666;
      border-right: 3px solid transparent;
      transition: all 0.2s ease;
    }

    .rte-tab-button:hover {
      background-color: #f8f9fa;
      color: #333;
    }

    .rte-tab-button.active {
      background-color: #e3f2fd;
      color: #1565c0;
      border-right-color: #1565c0;
      font-weight: 600;
    }

    .rte-tab-content {
      flex: 1;
      padding: 0 0 0 20px;
    }

    .rte-tab-panel {
      padding: 0;
    }

    .rte-form-group {
      margin-bottom: 16px;
    }

    .rte-form-label {
      display: block;
      margin-bottom: 6px;
      font-size: 14px;
      font-weight: 500;
      color: #333;
    }

    .rte-form-textarea,
    .rte-form-error {
      margin-top: 4px;
      font-size: 12px;
      color: #c62828;
    }

    .rte-form-error[hidden] {
      display: none;
    }

    .rte-form-input[aria-invalid="true"] {
      border-color: #c62828;
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-form-error {
      color: #ff8a80;
    }

    .rte-form-input,
    .rte-form-select {
      width: 100%;
      padding: 8px 12px;
      border: 1px solid #ccc;
      border-radius: 4px;
      font-size: 14px;
      transition: border-color 0.2s ease;
      box-sizing: border-box;
    }

    .rte-form-textarea:focus,
    .rte-form-input:focus,
    .rte-form-select:focus {
      outline: none;
      border-color: #0066cc;
      box-shadow: 0 0 0 2px rgba(0, 102, 204, 0.2);
    }

    .rte-form-textarea {
      resize: vertical;
      min-height: 80px;
      font-family: inherit;
    }

    .rte-form-row {
      display: flex;
      gap: 12px;
      align-items: flex-end;
    }

    .rte-form-row .rte-form-group {
      flex: 1;
    }

    .rte-form-row .constrain-group {
      flex: 0 0 auto;
      margin-bottom: 0;
    }

    .rte-constrain-btn {
      padding: 8px 12px;
      border: 1px solid #ddd;
      background: white;
      border-radius: 4px;
      cursor: pointer;
      font-size: 18px;
      transition: all 0.2s ease;
      height: 38px;
      width: 48px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .rte-constrain-btn:hover {
      background-color: #f5f5f5;
      border-color: #1565c0;
    }

    .rte-constrain-btn.locked {
      background-color: #e3f2fd;
      border-color: #1565c0;
    }

    .rte-checkbox-label {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
      color: #333;
      cursor: pointer;
      padding: 4px 0;
    }

    .rte-checkbox-label input[type="checkbox"] {
      width: 18px;
      height: 18px;
      cursor: pointer;
      accent-color: #0066cc;
    }

    .rte-checkbox-label:hover {
      color: #000;
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-dialog-content {
      background: var(--editora-page-menu, #1f2937);
      border: 1px solid var(--editora-page-field-border, #4b5563);
      color: var(--editora-page-text, #e2e8f0);
      box-shadow: 0 18px 45px rgba(0, 0, 0, 0.6);
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-dialog-header,
    .rte-embed-iframe-overlay.rte-theme-dark .rte-dialog-footer {
      background: var(--editora-page-menu, #222d3a);
      border-color: var(--editora-page-border, #3b4657);
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-dialog-header h3,
    .rte-embed-iframe-overlay.rte-theme-dark .rte-form-label,
    .rte-embed-iframe-overlay.rte-theme-dark .rte-checkbox-label {
      color: var(--editora-page-text, #e2e8f0);
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-tab-buttons {
      border-right-color: var(--editora-page-border, #3b4657);
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-tab-button {
      color: var(--editora-page-text-muted, #a8b5c8);
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-tab-button:hover {
      background: var(--editora-page-button, #334155);
      color: var(--editora-page-text, #f8fafc);
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-tab-button.active {
      background: rgba(88, 166, 255, 0.18);
      color: #8cc6ff;
      border-right-color: #58a6ff;
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-form-input,
    .rte-embed-iframe-overlay.rte-theme-dark .rte-form-select,
    .rte-embed-iframe-overlay.rte-theme-dark .rte-form-textarea {
      background: var(--editora-page-content, #111827);
      border-color: var(--editora-page-field-border, #4b5563);
      color: var(--editora-page-text, #e2e8f0);
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-form-input::placeholder,
    .rte-embed-iframe-overlay.rte-theme-dark .rte-form-textarea::placeholder {
      color: var(--editora-page-text-muted, #94a3b8);
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-form-input:focus,
    .rte-embed-iframe-overlay.rte-theme-dark .rte-form-select:focus,
    .rte-embed-iframe-overlay.rte-theme-dark .rte-form-textarea:focus {
      border-color: #58a6ff;
      box-shadow: 0 0 0 2px rgba(88, 166, 255, 0.28);
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-constrain-btn {
      background: var(--editora-page-content, #111827);
      border-color: var(--editora-page-field-border, #4b5563);
      color: var(--editora-page-text, #e2e8f0);
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-constrain-btn:hover {
      background: var(--editora-page-button, #334155);
      border-color: #58a6ff;
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-constrain-btn.locked {
      background: rgba(88, 166, 255, 0.22);
      border-color: #58a6ff;
      color: #d9ecff;
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-btn-secondary {
      background: var(--editora-page-button, #334155);
      border-color: var(--editora-page-field-border, #4b5563);
      color: var(--editora-page-text, #e2e8f0);
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-btn-secondary:hover {
      background: var(--editora-page-button, #475569);
      border-color: var(--editora-page-field-border, #64748b);
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-btn-primary {
      background: #2563eb;
      color: #fff;
    }

    .rte-embed-iframe-overlay.rte-theme-dark .rte-btn-primary:hover {
      background: #2563eb;
    }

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
