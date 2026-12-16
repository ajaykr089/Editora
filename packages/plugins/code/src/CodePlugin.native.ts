import { initDialogOverlay } from '../../shared/dialogHelpers';
import { notify } from '../../shared/notify';
import { confirmAction } from '../../shared/confirmDialog';
import { Plugin } from '@editora/core';
import {
  createEditor,
  EditorCore,
  LineNumbersExtension,
  ThemeExtension,
  ReadOnlyExtension,
  SearchExtension,
  BracketMatchingExtension,
  CodeFoldingExtension,
  SyntaxHighlightingExtension
} from '@editora/light-code-editor';
import { sanitizeHtml } from '../../shared/sanitizeHtml';
import { formatSourceHtml, removeFormattingWhitespace } from './sourceFormat';
import { recordDomHistory } from '../../shared/historyHelpers';
import { mountOverlay } from '../../shared/overlayHost';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';
import { getCleanEditorHTML } from '../../shared/editorOutput';

const DARK_THEME_SELECTOR = '[data-theme="dark"], .dark, .editora-theme-dark';

const SOURCE_EDITOR_CSS = `/* Source Editor Dialog Styles */
.rte-source-editor-overlay {
  position: fixed !important;
  top: 0 !important;
  left: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  background-color: rgba(0, 0, 0, 0.6) !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  z-index: 10000 !important;
  padding: 20px !important;
  box-sizing: border-box !important;
  margin: 0 !important;
}

.rte-source-editor-overlay.fullscreen {
  padding: 0 !important;
}

.rte-source-editor-modal {
  background: white;
  border-radius: 8px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  width: 100%;
  max-width: 1200px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
}

.rte-source-editor-overlay.fullscreen .rte-source-editor-modal {
  border-radius: 0;
  max-width: 100%;
  max-height: 100vh;
  width: 100%;
  height: 100vh;
}

.rte-source-editor-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid #e1e5e9;
  background: #f8f9fa;
  border-radius: 8px 8px 0 0;
}

.rte-source-editor-overlay.fullscreen .rte-source-editor-header {
  border-radius: 0;
}

.rte-source-editor-header h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: #1a1a1a;
}

.rte-source-editor-header-toolbar {
  display: flex;
  gap: 8px;
  margin-left: auto;
  margin-right: 16px;
}

.rte-source-editor-toolbar-btn {
  background: none;
  border: none;
  cursor: pointer;
  padding: 6px;
  border-radius: 4px;
  font-size: 16px;
  line-height: 1;
  transition: all 0.2s ease;
  color: #666;
}

.rte-source-editor-toolbar-btn:hover:not(:disabled) {
  background: #e1e5e9;
  color: #1a1a1a;
}

.rte-source-editor-toolbar-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.rte-source-editor-toolbar-btn.active {
  background: #007acc;
  color: white;
}

.rte-source-editor-toolbar-btn.active:hover {
  background: #0056b3;
}

.rte-source-editor-header-actions {
  display: flex;
  gap: 8px;
}

.rte-source-editor-fullscreen-btn,
.rte-source-editor-close-btn {
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px;
  border-radius: 4px;
  color: #666;
  font-size: 16px;
  line-height: 1;
  transition: all 0.2s ease;
}

.rte-source-editor-fullscreen-btn:hover,
.rte-source-editor-close-btn:hover {
  background: #e1e5e9;
  color: #1a1a1a;
}

.rte-source-editor-body {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.rte-source-editor-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
  color: #666;
  position: absolute;
  z-index: 9;
  margin: 0 auto;
  width: 100%;
  top: 44%;
}

.rte-source-editor-spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #e1e5e9;
  border-top: 3px solid #007acc;
  border-radius: 50%;
  animation: rte-code-spin 1s linear infinite;
  margin-bottom: 16px;
}

@keyframes rte-code-spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

.rte-source-editor-error {
  background: #fee;
  color: #c53030;
  padding: 12px 16px;
  border-left: 4px solid #c53030;
  margin: 16px;
  border-radius: 4px;
  font-size: 14px;
}

.rte-source-editor-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.rte-source-editor-warning {
  background: #fefcbf;
  color: #744210;
  padding: 8px 16px;
  font-size: 12px;
  font-weight: 500;
  border-bottom: 1px solid #f6e05e;
}

.rte-source-editor-codemirror {
  flex: 1;
  overflow: auto;
  font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
  font-size: 14px;
  line-height: 1.5;
}

.rte-source-editor-codemirror .cm-editor {
  height: 100%;
}

.rte-source-editor-codemirror .cm-focused {
  outline: none;
}

.rte-source-editor-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-top: 1px solid #e1e5e9;
  background: #f8f9fa;
  border-radius: 0 0 8px 8px;
}

.rte-source-editor-overlay.fullscreen .rte-source-editor-footer {
  border-radius: 0;
}

.rte-source-editor-footer-info {
  font-size: 12px;
  color: #666;
}

.rte-source-editor-footer-info .unsaved-changes {
  color: #d69e2e;
  font-weight: 500;
}

.rte-source-editor-footer-actions {
  display: flex;
  gap: 12px;
}

.rte-source-editor-btn {
  padding: 8px 16px;
  border-radius: 4px;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.2s ease;
}

.rte-source-editor-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.rte-source-editor-btn-cancel {
  background: white;
  border-color: #d1d5db;
  color: #374151;
}

.rte-source-editor-btn-cancel:hover:not(:disabled) {
  background: #f9fafb;
  border-color: #9ca3af;
}

.rte-source-editor-btn-save {
  background: #007acc;
  color: white;
}

.rte-source-editor-btn-save:hover:not(:disabled) {
  background: #0056b3;
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-modal {
  background: #1e1e1e;
  color: var(--editora-page-text, #f8f9fa);
  border: 1px solid var(--editora-page-field-border, #434d5f);
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-header,
.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-footer {
  background: var(--editora-page-menu, #2a3442);
  border-color: var(--editora-page-field-border, #434d5f);
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-header h2 {
  color: var(--editora-page-text, #f8f9fa);
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-toolbar-btn,
.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-fullscreen-btn,
.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-close-btn {
  color: var(--editora-page-text-muted, #c1cede);
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-toolbar-btn:hover:not(:disabled),
.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-fullscreen-btn:hover,
.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-close-btn:hover {
  background: var(--editora-page-button-hover, #404a5a);
  color: var(--editora-page-text, #f8fafc);
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-toolbar-btn.active {
  background: #2563eb;
  color: #ffffff;
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-toolbar-btn.active:hover {
  background: #2563eb;
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-loading,
.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-footer-info {
  color: var(--editora-page-text, #cbd5e1);
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-spinner {
  border-color: var(--editora-page-border, #3f4b60);
  border-top-color: #58a6ff;
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-error {
  background: #3f2124;
  color: #fecaca;
  border-color: #ef4444;
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-warning {
  background: #3b3220;
  color: #fde68a;
  border-color: #f59e0b;
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-btn-cancel {
  background: var(--editora-page-button, #334155);
  border-color: var(--editora-page-field-border, #475569);
  color: var(--editora-page-text, #f1f5f9);
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-btn-cancel:hover:not(:disabled) {
  background: var(--editora-page-button, #475569);
  border-color: var(--editora-page-field-border, #64748b);
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-btn-save {
  background: #2563eb;
}

.rte-source-editor-overlay.rte-theme-dark .rte-source-editor-btn-save:hover:not(:disabled) {
  background: #1d4ed8;
}

/* Responsive design */
@media (max-width: 768px) {
  .rte-source-editor-overlay {
    padding: 10px;
  }

  .rte-source-editor-modal {
    max-height: 95vh;
  }

  .rte-source-editor-header {
    padding: 12px 16px;
  }

  .rte-source-editor-footer {
    padding: 12px 16px;
    flex-direction: column;
    gap: 12px;
    align-items: stretch;
  }

  .rte-source-editor-footer-actions {
    justify-content: stretch;
  }

  .rte-source-editor-btn {
    flex: 1;
    text-align: center;
  }
}`;

/**
 * Code Plugin - Framework Agnostic
 * 
 * Adds HTML source view functionality.
 * Opens a dialog to edit the raw HTML source of the editor content.
 * No React dependency required.
 */
export const CodePlugin = (): Plugin => ({
  name: "code",

  // Toolbar button configuration
  toolbar: [
    {
      label: "Source",
      command: "toggleSourceView",
      // type: "button",
      icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><g fill-rule="nonzero"><path d="M9.8 15.7c.3.3.3.8 0 1-.3.4-.9.4-1.2 0l-4.4-4.1a.8.8 0 0 1 0-1.2l4.4-4.2c.3-.3.9-.3 1.2 0 .3.3.3.8 0 1.1L6 12l3.8 3.7ZM14.2 15.7c-.3.3-.3.8 0 1 .4.4.9.4 1.2 0l4.4-4.1c.3-.3.3-.9 0-1.2l-4.4-4.2a.8.8 0 0 0-1.2 0c-.3.3-.3.8 0 1.1L18 12l-3.8 3.7Z"></path></g></svg>',
      shortcut: "Mod-Shift-S",
    },
  ],

  // Native command implementations
  commands: {
    /**
     * Toggle HTML source view
     * Opens a dialog to edit raw HTML
     */
    toggleSourceView: () => {
      // Find the editor container and content area
      const findEditorContent = (): HTMLElement | null => {
        // PRIORITY 1: Try to find from current selection or focus
        // This ensures we get the correct editor in multi-instance scenarios
        const selection = activeSelection();
        if (selection && selection.anchorNode) {
          let current =
            selection.anchorNode instanceof HTMLElement
              ? selection.anchorNode
              : selection.anchorNode.parentElement;

          // Traverse up to find .rte-content (the contenteditable element)
          while (current) {
            if (current.classList?.contains("rte-content")) {
              return current;
            }
            current = current.parentElement;
          }
        }

        // PRIORITY 2: Try to find from document.activeElement
        // If the editor was just focused by the toolbar
        if (document.activeElement) {
          let current = document.activeElement;

          // Check if activeElement itself is the content
          if (current.classList?.contains("rte-content")) {
            return current as HTMLElement;
          }

          // Or traverse up from activeElement
          while (current && current !== document.body) {
            if (current.classList?.contains("rte-content")) {
              return current as HTMLElement;
            }
            // Also check children
            const contentEl = current.querySelector(
              ".rte-content",
            ) as HTMLElement;
            if (contentEl) return contentEl;

            current = current.parentElement!;
          }
        }

        // PRIORITY 3: Find from data-editora-editor (single instance fallback)
        const editorContainer = document.querySelector("[data-editora-editor]");
        if (editorContainer) {
          const contentEl = editorContainer.querySelector(
            ".rte-content",
          ) as HTMLElement;
          if (contentEl) return contentEl;
        }

        // PRIORITY 4: Last resort - find any .rte-content
        return document.querySelector(".rte-content") as HTMLElement;
      };

      const contentElement = findEditorContent();

      if (!contentElement) {
        console.error("[CodePlugin] Editor content area not found");
        notify(
          "Editor content area not found. Please click inside the editor first.",
        );
        return false;
      }

      // The HTML as it is saved: without the plugins' editing-only markup (table resize handles, translation
      // segment numbers...), which showed here as if the author had written it.
      const currentHtml = getCleanEditorHTML(contentElement);

      // Create source editor dialog
      const createSourceDialog = () => {
        document.querySelectorAll(".rte-source-editor-overlay").forEach((el) => el.remove());

        const originalHtml = currentHtml;
        const formattedOriginalHtml = formatSourceHtml(originalHtml);
        let editorInstance: EditorCore | null = null;
        let currentTheme = "dark";
        let isReadOnly = false;
        let isFullscreen = false;
        let hasUnsavedChanges = false;
        let isDialogClosed = false;
        const isDarkTheme =
          !!contentElement.closest(DARK_THEME_SELECTOR) ||
          document.body.matches(DARK_THEME_SELECTOR) ||
          document.documentElement.matches(DARK_THEME_SELECTOR);
        const overlay = document.createElement("div");
        initDialogOverlay(overlay);
        overlay.className = "rte-source-editor-overlay";
        if (isDarkTheme) {
          overlay.classList.add("rte-theme-dark");
        }

        const dialog = document.createElement("div");
        dialog.className = "rte-source-editor-modal";
        dialog.setAttribute("role", "dialog");
        dialog.setAttribute("aria-modal", "true");
        dialog.setAttribute("aria-labelledby", "source-editor-title");

        const header = document.createElement("div");
        header.className = "rte-source-editor-header";
        header.innerHTML = `
          <h2 id="source-editor-title">Source Editor</h2>
          <div class="rte-source-editor-header-toolbar">
            <button type="button" class="rte-source-editor-toolbar-btn theme-toggle-btn" title="Switch theme">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="5"/>
                <line x1="12" y1="1" x2="12" y2="3"/>
                <line x1="12" y1="21" x2="12" y2="23"/>
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                <line x1="1" y1="12" x2="3" y2="12"/>
                <line x1="21" y1="12" x2="23" y2="12"/>
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
              </svg>
            </button>
            <button type="button" class="rte-source-editor-toolbar-btn readonly-toggle-btn" title="Toggle read-only">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
            </button>
          </div>
          <div class="rte-source-editor-header-actions">
            <button type="button" class="rte-source-editor-fullscreen-btn" title="Toggle fullscreen">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
              </svg>
            </button>
            <button type="button" class="rte-source-editor-close-btn" aria-label="Close source editor">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="18" y1="6" x2="6" y2="18"/>
                <line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        `;

        const body = document.createElement("div");
        body.className = "rte-source-editor-body";

        const content = document.createElement("div");
        content.className = "rte-source-editor-content";

        const warning = document.createElement("div");
        warning.className = "rte-source-editor-warning";
        warning.textContent =
          "⚠️ Advanced users only. Invalid HTML may break the editor.";

        const editorContainer = document.createElement("div");
        editorContainer.className = "rte-source-editor-light-editor";
        editorContainer.style.height = "400px";

        content.appendChild(warning);
        content.appendChild(editorContainer);
        body.appendChild(content);

        const footer = document.createElement("div");
        footer.className = "rte-source-editor-footer";
        footer.innerHTML = `
          <div class="rte-source-editor-footer-info">
            <span class="unsaved-changes" style="display: none;">• Unsaved changes</span>
          </div>
          <div class="rte-source-editor-footer-actions">
            <button type="button" class="rte-source-editor-btn rte-source-editor-btn-cancel">Cancel</button>
            <button type="button" class="rte-source-editor-btn rte-source-editor-btn-save">Save</button>
          </div>
        `;

        dialog.appendChild(header);
        dialog.appendChild(body);
        dialog.appendChild(footer);
        overlay.appendChild(dialog);

        if (!document.getElementById("rte-source-editor-styles")) {
          const style = createStyleElement();
          style.id = "rte-source-editor-styles";
          style.textContent = SOURCE_EDITOR_CSS;
          document.head.appendChild(style);
        }

        const themeBtn = header.querySelector(
          ".theme-toggle-btn",
        ) as HTMLButtonElement | null;
        const readonlyBtn = header.querySelector(
          ".readonly-toggle-btn",
        ) as HTMLButtonElement | null;
        const fullscreenBtn = header.querySelector(
          ".rte-source-editor-fullscreen-btn",
        ) as HTMLButtonElement | null;
        const closeBtn = header.querySelector(
          ".rte-source-editor-close-btn",
        ) as HTMLButtonElement | null;
        const cancelBtn = footer.querySelector(
          ".rte-source-editor-btn-cancel",
        ) as HTMLButtonElement | null;
        const saveBtn = footer.querySelector(
          ".rte-source-editor-btn-save",
        ) as HTMLButtonElement | null;
        const unsavedLabel = footer.querySelector(
          ".unsaved-changes",
        ) as HTMLElement | null;

        const teardownListeners: Array<() => void> = [];
        const addListener = (
          target: EventTarget,
          type: string,
          handler: EventListenerOrEventListenerObject,
          options?: boolean | AddEventListenerOptions,
        ) => {
          target.addEventListener(type, handler, options);
          teardownListeners.push(() =>
            target.removeEventListener(type, handler, options),
          );
        };

        const setUnsavedState = (nextValue: boolean) => {
          if (hasUnsavedChanges === nextValue) return;
          hasUnsavedChanges = nextValue;
          if (unsavedLabel) {
            unsavedLabel.style.display = hasUnsavedChanges ? "inline" : "none";
          }
        };

        const closeDialog = () => {
          if (isDialogClosed) return;
          isDialogClosed = true;
          while (teardownListeners.length) {
            const dispose = teardownListeners.pop();
            dispose?.();
          }
          if (editorInstance) {
            editorInstance.destroy();
            editorInstance = null;
          }
          if (overlay.isConnected) {
            overlay.remove();
          }
        };

        const toggleTheme = () => {
          currentTheme = currentTheme === "dark" ? "light" : "dark";
          editorInstance?.setTheme(currentTheme);
          if (themeBtn) {
            themeBtn.innerHTML =
              currentTheme === "light"
                ? `
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
              </svg>
            `
                : `
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="5"/>
                <line x1="12" y1="1" x2="12" y2="3"/>
                <line x1="12" y1="21" x2="12" y2="23"/>
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                <line x1="1" y1="12" x2="3" y2="12"/>
                <line x1="21" y1="12" x2="23" y2="12"/>
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
              </svg>
            `;
          }
        };

        const toggleReadOnly = () => {
          isReadOnly = !isReadOnly;
          editorInstance?.setReadOnly(isReadOnly);
          if (!readonlyBtn) return;
          readonlyBtn.classList.toggle("active", isReadOnly);
          readonlyBtn.innerHTML = isReadOnly
            ? `
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                  <circle cx="12" cy="16" r="1"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
              `
            : `
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                </svg>
              `;
        };

        const toggleFullscreen = () => {
          isFullscreen = !isFullscreen;
          overlay.classList.toggle("fullscreen", isFullscreen);
          editorContainer.style.height = isFullscreen
            ? "calc(100vh - 200px)"
            : "400px";
          if (fullscreenBtn) {
            fullscreenBtn.innerHTML = isFullscreen
              ? `
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 0 2-2h3M3 16h3a2 2 0 0 0 2 2v3"/>
              </svg>
            `
              : `
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
              </svg>
            `;
          }
        };

        let isConfirmingDiscard = false;
        const handleCancel = async () => {
          if (isConfirmingDiscard) return;
          isConfirmingDiscard = true;
          const discard =
            !hasUnsavedChanges ||
            (await confirmAction("You have unsaved changes. Are you sure you want to cancel?", {
              title: 'Discard changes?',
              confirmText: 'Discard changes',
              cancelText: 'Keep editing',
              danger: true,
              context: contentElement,
            }));
          isConfirmingDiscard = false;
          if (discard) closeDialog();
        };
        const handleSave = () => {
          try {
            const htmlContent = editorInstance?.getValue() ?? formattedOriginalHtml;
            // Nothing was edited: leave the document exactly as it is.
            if (htmlContent === formattedOriginalHtml) {
              setUnsavedState(false);
              closeDialog();
              return;
            }

            // Not a detached <div>: assigning to its innerHTML already runs <img onerror>, and a
            // blacklist misses plenty. sanitizeHtml parses inertly and drops scripts/handlers/js: URLs.
            const beforeHTML = contentElement.innerHTML;
            contentElement.innerHTML = sanitizeHtml(removeFormattingWhitespace(htmlContent));
            // Setting innerHTML is invisible to the history plugin, so Undo could not take a source edit back.
            recordDomHistory(contentElement, beforeHTML);
            try {
              contentElement.dispatchEvent(
                new InputEvent("input", {
                  bubbles: true,
                  cancelable: false,
                  inputType: "insertReplacementText",
                }),
              );
            } catch {
              contentElement.dispatchEvent(
                new Event("input", { bubbles: true }),
              );
            }
            contentElement.dispatchEvent(
              new Event("change", { bubbles: true }),
            );
            setUnsavedState(false);
            closeDialog();
          } catch (error) {
            notify("Failed to update HTML. Please check your syntax.", "error");
            console.error("HTML update error:", error);
          }
        };

        if (themeBtn) addListener(themeBtn, "click", toggleTheme);
        if (readonlyBtn) addListener(readonlyBtn, "click", toggleReadOnly);
        if (fullscreenBtn) addListener(fullscreenBtn, "click", toggleFullscreen);
        // The close button, the backdrop and Escape are ways to cancel too, so they ask first when there are
        // unsaved edits instead of throwing them away.
        if (closeBtn) addListener(closeBtn, "click", handleCancel);
        if (cancelBtn) addListener(cancelBtn, "click", handleCancel);
        if (saveBtn) addListener(saveBtn, "click", handleSave);
        addListener(overlay, "click", (e: Event) => {
          if (e.target === overlay) {
            void handleCancel();
          }
        });
        addListener(document, "keydown", (e: Event) => {
          const keyEvent = e as KeyboardEvent;
          // The overlay was removed without closing the dialog (a second source view replaced it): let go.
          if (!overlay.isConnected) {
            closeDialog();
            return;
          }
          // An Escape something else used (the find panel closing on it) is not one for the dialog.
          if (keyEvent.key !== "Escape" || keyEvent.defaultPrevented) return;
          // In the code, Escape belongs to the code editor: it lets go of Tab, so that the next Tab can reach the
          // Save button. Closing the dialog on it left a keyboard user no way to save.
          const target = keyEvent.target;
          if (target instanceof Node && editorContainer.contains(target)) return;
          keyEvent.preventDefault();
          void handleCancel();
        });

        mountOverlay(overlay);

        requestAnimationFrame(() => {
          if (isDialogClosed || !overlay.isConnected) return;
          try {
            editorInstance = createEditor(editorContainer, {
              value: formattedOriginalHtml,
              theme: "dark",
              readOnly: false,
              extensions: [
                new LineNumbersExtension(),
                new ThemeExtension(),
                new ReadOnlyExtension(),
                new BracketMatchingExtension(),
                new SearchExtension(),
                new CodeFoldingExtension(),
                new SyntaxHighlightingExtension(),
              ],
            });

            editorInstance.on("change", () => {
              const newContent = editorInstance?.getValue() || "";
              setUnsavedState(newContent !== formattedOriginalHtml);
            });

            requestAnimationFrame(() => editorInstance?.focus());
          } catch (err) {
            console.error("Failed to initialize code editor:", err);
          }
        });
      };

      createSourceDialog();
      return true;
    },
  },

  // Keyboard shortcuts
  keymap: {
    "Mod-Shift-s": "toggleSourceView",
    "Mod-Shift-S": "toggleSourceView",
  },
});
