import { soleEditor } from '../../shared/editorPlugins';
import { createUiDialog } from '../../shared/uiDialog';
import { UI_ICONS } from '../../shared/uiKit';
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
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';
import { getCleanEditorHTML } from '../../shared/editorOutput';

const toolIcon = (path: string) =>
  `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${path}</svg>`;
const SUN = toolIcon('<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>');
const MOON = toolIcon('<path d="M20 13.5A8.5 8.5 0 1 1 10.5 4a7 7 0 0 0 9.5 9.5z"/>');
const GROW = toolIcon('<path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6"/>');
const SHRINK = toolIcon('<path d="M19 10h-5V5M5 14h5v5M14 10l6-6M10 14l-6 6"/>');

let closeOpenSource: (() => void) | null = null;

const SOURCE_EDITOR_CSS = `
.rte-source-editor-modal { height: min(700px, 100%); }
.rte-source-editor-overlay.fullscreen { padding: 0; }
.rte-source-editor-overlay.fullscreen .rte-source-editor-modal { width: 100%; height: 100%; border: 0; border-radius: 0; }
.rte-source-editor-tools { display: flex; gap: 2px; margin-left: auto; }
.rte-source-editor-modal .rte-source-editor-body { gap: 10px; padding-bottom: 14px; overflow: hidden; }
.rte-source-editor-light-editor { flex: 1 1 0; min-height: 160px; border: 1px solid var(--rte-ui-line-strong); border-radius: 8px; overflow: hidden; }
.rte-source-editor-footer-info { flex: 1; color: var(--rte-ui-muted); }
.rte-source-editor-toolbar-btn[aria-pressed="true"] { background: var(--rte-ui-hover); color: var(--rte-ui-text); }
@media (max-width: 560px) {
  .rte-source-editor-modal { height: 92%; }
  .rte-source-editor-footer-info:not(:has(.unsaved-changes:not([hidden]))) { display: none; }
  .rte-source-editor-footer-info { flex-basis: 100%; }
}
`;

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

        // The only editor on the page. With several there is no telling which one is meant.
        return soleEditor(".rte-content");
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
        closeOpenSource?.();

        const originalHtml = currentHtml;
        const formattedOriginalHtml = formatSourceHtml(originalHtml);
        let editorInstance: EditorCore | null = null;
        let isReadOnly = false;
        let isFullscreen = false;
        let hasUnsavedChanges = false;
        let isDialogClosed = false;
        const ui = createUiDialog({
          source: contentElement,
          title: "Edit HTML",
          name: "rte-source-editor",
          dialogClass: "rte-source-editor-modal",
          closeClass: "rte-source-editor-close-btn",
          closeLabel: "Close source editor",
          width: 1100,
          // The close button, the backdrop and Escape are ways to cancel too, so they ask first when there are
          // unsaved edits instead of throwing them away.
          onCancel: () => void handleCancel(),
          // In the code, Escape belongs to the code editor: it closes its find panel, or lets go of Tab, so that the
          // next Tab can reach the Save button. Closing the dialog on it left a keyboard user no way to save.
          onEscape: (event) => {
            if (event.target instanceof Node && editorContainer.contains(event.target)) return false;
            void handleCancel();
          },
          onClosed: () => {
            isDialogClosed = true;
            closeOpenSource = null;
            editorInstance?.destroy();
            editorInstance = null;
          },
        });
        const { overlay, footer } = ui;
        closeOpenSource = ui.close;
        let currentTheme = overlay.getAttribute("data-rte-ui") === "dark" ? "dark" : "light";

        const tools = document.createElement("div");
        tools.className = "rte-source-editor-tools";
        const tool = (className: string, label: string, pressed: boolean | null) =>
          `<button type="button" class="rte-ui-icon-button ${className}" title="${label}" aria-label="${label}"${pressed === null ? "" : ` aria-pressed="${pressed}"`}></button>`;
        tools.innerHTML =
          tool("rte-source-editor-toolbar-btn theme-toggle-btn", "Light or dark code", null) +
          tool("rte-source-editor-toolbar-btn readonly-toggle-btn", "Read only", false) +
          tool("rte-source-editor-fullscreen-btn", "Full screen", false);
        ui.closeButton.before(tools);

        const body = ui.body;
        body.classList.add("rte-source-editor-body");
        const note = document.createElement("p");
        note.className = "rte-ui-help rte-source-editor-warning";
        note.textContent = "Saving replaces the document with this HTML. Scripts and other unsafe code are taken out.";
        const editorContainer = document.createElement("div");
        editorContainer.className = "rte-source-editor-light-editor";
        body.append(note, editorContainer);

        footer.innerHTML = `
          <div class="rte-source-editor-footer-info" role="status"><span class="unsaved-changes" hidden>Unsaved changes</span></div>
          <button type="button" class="rte-ui-button rte-source-editor-btn rte-source-editor-btn-cancel">Cancel</button>
          <button type="button" class="rte-ui-button primary rte-source-editor-btn rte-source-editor-btn-save">Save</button>`;

        if (!document.getElementById("rte-source-editor-styles")) {
          const style = createStyleElement();
          style.id = "rte-source-editor-styles";
          style.textContent = SOURCE_EDITOR_CSS;
          document.head.appendChild(style);
        }

        const themeBtn = tools.querySelector(".theme-toggle-btn") as HTMLButtonElement;
        const readonlyBtn = tools.querySelector(".readonly-toggle-btn") as HTMLButtonElement;
        const fullscreenBtn = tools.querySelector(".rte-source-editor-fullscreen-btn") as HTMLButtonElement;
        const unsavedLabel = footer.querySelector(".unsaved-changes") as HTMLElement;

        const setUnsavedState = (nextValue: boolean) => {
          if (hasUnsavedChanges === nextValue) return;
          hasUnsavedChanges = nextValue;
          unsavedLabel.hidden = !hasUnsavedChanges;
        };

        const closeDialog = ui.close;

        const showTheme = () => {
          themeBtn.innerHTML = currentTheme === "dark" ? SUN : MOON;
        };
        const toggleTheme = () => {
          currentTheme = currentTheme === "dark" ? "light" : "dark";
          editorInstance?.setTheme(currentTheme);
          showTheme();
        };

        const showReadOnly = () => {
          readonlyBtn.setAttribute("aria-pressed", String(isReadOnly));
          readonlyBtn.innerHTML = isReadOnly ? UI_ICONS.lock : UI_ICONS.unlock;
        };
        const toggleReadOnly = () => {
          isReadOnly = !isReadOnly;
          editorInstance?.setReadOnly(isReadOnly);
          showReadOnly();
        };

        const showFullscreen = () => {
          overlay.classList.toggle("fullscreen", isFullscreen);
          fullscreenBtn.setAttribute("aria-pressed", String(isFullscreen));
          fullscreenBtn.innerHTML = isFullscreen ? SHRINK : GROW;
        };
        const toggleFullscreen = () => {
          isFullscreen = !isFullscreen;
          showFullscreen();
        };
        showTheme();
        showReadOnly();
        showFullscreen();

        let isConfirmingDiscard = false;
        async function handleCancel(): Promise<void> {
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
        }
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

        themeBtn.addEventListener("click", toggleTheme);
        readonlyBtn.addEventListener("click", toggleReadOnly);
        fullscreenBtn.addEventListener("click", toggleFullscreen);
        footer.querySelector(".rte-source-editor-btn-cancel")!.addEventListener("click", () => void handleCancel());
        footer.querySelector(".rte-source-editor-btn-save")!.addEventListener("click", handleSave);

        ui.open();

        requestAnimationFrame(() => {
          if (isDialogClosed || !overlay.isConnected) return;
          try {
            editorInstance = createEditor(editorContainer, {
              value: formattedOriginalHtml,
              theme: currentTheme,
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
