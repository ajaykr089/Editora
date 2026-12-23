import { createUiDialog } from '../../shared/uiDialog';
import { commandContent } from '../../shared/editorPlugins';
import { getCleanEditorHTML } from '../../shared/editorOutput';
import { Plugin } from '@editora/core';
import { sanitizeHtml } from '../../shared/sanitizeHtml';
import { createStyleElement } from '../../shared/injectedStyles';

/**
 * Preview Plugin - Native Implementation
 * 
 * Features:
 * - In-page modal preview dialog
 * - Read-only content display
 * - Clean, sanitized HTML output
 * - Responsive design
 * - Escape key to close
 */

let closeActivePreviewDialog: (() => void) | null = null;

/**
 * Inject preview dialog styles into document head
 */
const injectStyles = (): void => {
  if (typeof document === 'undefined') return;
  
  const styleId = 'rte-preview-plugin-styles';
  if (document.getElementById(styleId)) return;
  
  const style = createStyleElement();
  style.id = styleId;
  style.textContent = `
    .rte-preview-editor-modal { height: min(860px, 100%); }
    .rte-preview-editor-light-editor {
      flex: 1 0 auto;
      font-size: 16px;
      line-height: 1.6;
      color: var(--rte-ui-text);
      overflow-wrap: anywhere;
    }
    .rte-preview-editor-light-editor > :first-child { margin-top: 0; }

    .rte-preview-editor-light-editor h1,
    .rte-preview-editor-light-editor h2,
    .rte-preview-editor-light-editor h3,
    .rte-preview-editor-light-editor h4,
    .rte-preview-editor-light-editor h5,
    .rte-preview-editor-light-editor h6 {
      margin-top: 1.5em;
      margin-bottom: 0.5em;
      font-weight: 600;
    }

    .rte-preview-editor-light-editor h1 {
      font-size: 2em;
    }

    .rte-preview-editor-light-editor h2 {
      font-size: 1.5em;
    }

    .rte-preview-editor-light-editor h3 {
      font-size: 1.25em;
    }

    .rte-preview-editor-light-editor p {
      margin: 1em 0;
    }

    .rte-preview-editor-light-editor ul,
    .rte-preview-editor-light-editor ol {
      padding-left: 2em;
      margin: 1em 0;
    }

    .rte-preview-editor-light-editor li {
      margin: 0.5em 0;
    }

    .rte-preview-editor-light-editor table {
      border-collapse: collapse;
      width: 100%;
      margin: 1em 0;
    }

    .rte-preview-editor-light-editor table td,
    .rte-preview-editor-light-editor table th {
      border: 1px solid var(--rte-ui-line-strong);
      padding: 0.5em;
    }

    .rte-preview-editor-light-editor table th {
      background: var(--rte-ui-hover);
      font-weight: 600;
    }

    .rte-preview-editor-light-editor blockquote {
      border-left: 4px solid var(--rte-ui-line-strong);
      margin: 1em 0;
      padding-left: 1em;
      color: var(--rte-ui-muted);
    }

    .rte-preview-editor-light-editor code {
      background: var(--rte-ui-hover);
      padding: 2px 6px;
      border-radius: 3px;
      font-family: 'Monaco', 'Menlo', 'Courier New', monospace;
      font-size: 0.9em;
    }

    .rte-preview-editor-light-editor pre {
      background: var(--rte-ui-hover);
      padding: 1em;
      border-radius: 4px;
      overflow-x: auto;
      margin: 1em 0;
    }

    .rte-preview-editor-light-editor pre code {
      background: none;
      padding: 0;
    }

    .rte-preview-editor-light-editor img {
      max-width: 100%;
      height: auto;
    }

    .rte-preview-editor-light-editor a {
      color: var(--rte-ui-accent-line);
      text-decoration: underline;
    }


  `;
  
  document.head.appendChild(style);
};

/**
 * Sanitize HTML to prevent XSS attacks, and make the preview read-only.
 *
 * The previous version parsed into a live detached <div> (so <img onerror> ran during the "cleanup")
 * and relied on a blacklist plus `startsWith('javascript:')` (bypassed by whitespace or mixed case).
 */
const sanitizeHTML = (html: string): string => {
  const template = document.createElement('template'); // inert: no scripts, no loads
  template.innerHTML = sanitizeHtml(html);

  // Preview must be fully read-only: strip nested editability.
  template.content.querySelectorAll('*').forEach((el) => {
    el.setAttribute('contenteditable', 'false');
  });

  return template.innerHTML;
};

/**
 * Show the preview dialog
 */
const showPreviewDialog = (context?: { editorElement?: unknown; contentElement?: unknown }): boolean => {
  if (typeof window === 'undefined') return false;
  const source = commandContent(context);
  if (!source) return false;
  injectStyles();

  const ui = createUiDialog({
    source,
    title: 'Preview',
    name: 'rte-preview-editor',
    dialogClass: 'rte-preview-editor-modal',
    closeClass: 'rte-preview-editor-close-btn',
    closeLabel: 'Close preview',
    width: 880,
    onClosed: () => {
      closeActivePreviewDialog = null;
    },
  });
  ui.footer.remove();
  const page = document.createElement('div');
  page.className = 'rte-preview-editor-light-editor';
  page.innerHTML = sanitizeHTML(getCleanEditorHTML(source));
  ui.body.append(page);
  // The document is longer than the dialog: the arrow keys scroll it.
  ui.body.tabIndex = 0;
  ui.body.setAttribute('role', 'region');
  ui.body.setAttribute('aria-label', 'Preview');

  closeActivePreviewDialog = ui.close;
  ui.open();
  return true;
};

export const PreviewPlugin = (): Plugin => ({
  name: 'preview',
  
  toolbar: [
    {
      label: 'Preview',
      command: 'togglePreview',
      icon: '<svg fill="#000000" version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="24px" height="24px" viewBox="0 0 92 92" enable-background="new 0 0 92 92" xml:space="preserve"><g stroke-width="0"></g><g stroke-linecap="round" stroke-linejoin="round"></g><g> <path d="M91.3,43.8C90.6,42.8,74.4,19,46,19C17.6,19,1.4,42.8,0.7,43.8c-0.9,1.3-0.9,3.1,0,4.5 C1.4,49.2,17.6,73,46,73c28.4,0,44.6-23.8,45.3-24.8C92.2,46.9,92.2,45.1,91.3,43.8z M46,65C26.7,65,13.5,51.4,9,46 c4.5-5.5,17.6-19,37-19c19.3,0,32.5,13.6,37,19C78.4,51.5,65.3,65,46,65z M48.3,29.6c-4.4-0.6-8.7,0.5-12.3,3.2c0,0,0,0,0,0 c-7.3,5.5-8.8,15.9-3.3,23.2c2.7,3.6,6.5,5.8,10.9,6.5c0.8,0.1,1.6,0.2,2.3,0.2c3.6,0,7-1.2,9.9-3.3c7.3-5.5,8.8-15.9,3.3-23.2 C56.6,32.5,52.7,30.2,48.3,29.6z M52.3,54.5c-2.2,1.7-5,2.4-7.8,2c-2.8-0.4-5.3-1.9-7-4.1C34.1,47.7,35,41,39.7,37.5 c2.2-1.7,5-2.4,7.8-2c2.8,0.4,5.3,1.9,7,4.1C57.9,44.3,57,51,52.3,54.5z M51.9,40c0.8,0.7,1.2,1.8,1.2,2.8c0,1-0.4,2.1-1.2,2.8 c-0.7,0.7-1.8,1.2-2.8,1.2c-1.1,0-2.1-0.4-2.8-1.2c-0.8-0.8-1.2-1.8-1.2-2.8c0-1.1,0.4-2.1,1.2-2.8c0.7-0.8,1.8-1.2,2.8-1.2 C50.2,38.9,51.2,39.3,51.9,40z"></path> </g></svg>'
    }
  ],
  
  commands: {
    togglePreview: (_value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) => {
      if (!closeActivePreviewDialog) return showPreviewDialog(context);
      closeActivePreviewDialog();
      return true;
    }
  },
  
  // Mod+Shift+P opens a private window in Firefox and never reaches the page.
  keymap: {
    'Mod-Alt-p': 'togglePreview'
  }
});
