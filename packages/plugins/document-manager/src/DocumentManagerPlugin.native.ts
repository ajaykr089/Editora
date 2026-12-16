import type { Plugin } from '@editora/core';
import { notify } from '../../shared/notify';
import { sanitizeHtml } from '../../shared/sanitizeHtml';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';

const DOCUMENT_MANAGER_BUSY_STYLE_ID = 'rte-document-manager-styles';
const DOCUMENT_MANAGER_CSS = `
.rte-toolbar-button[data-busy="true"],
.rte-docmgr-toolbar-button[data-busy="true"] {
  position: relative;
  pointer-events: none;
  cursor: wait;
}
.rte-toolbar-button[data-busy="true"] > *,
.rte-docmgr-toolbar-button[data-busy="true"] > * {
  visibility: hidden;
}
.rte-toolbar-button[data-busy="true"]::after,
.rte-docmgr-toolbar-button[data-busy="true"]::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  width: 14px;
  height: 14px;
  margin: -7px 0 0 -7px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  opacity: 0.7;
  animation: rte-docmgr-spin 0.7s linear infinite;
}
@keyframes rte-docmgr-spin {
  to { transform: rotate(360deg); }
}
`;

function ensureDocumentManagerStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(DOCUMENT_MANAGER_BUSY_STYLE_ID)) return;
  const style = createStyleElement();
  style.id = DOCUMENT_MANAGER_BUSY_STYLE_ID;
  style.textContent = DOCUMENT_MANAGER_CSS;
  document.head.appendChild(style);
}

/**
 * Marks the button that triggered the command as busy (disabled + spinner) for the
 * duration of an async operation, so slow exports don't look like the click did nothing.
 */
async function withBusyButton<T>(run: () => Promise<T>): Promise<T> {
  ensureDocumentManagerStyles();
  const button = (typeof window !== 'undefined' ? (window as any).__editoraLastCommandButton : null) as
    | HTMLButtonElement
    | null;
  if (button) {
    button.disabled = true;
    button.setAttribute('data-busy', 'true');
    button.setAttribute('aria-busy', 'true');
  }
  try {
    return await run();
  } finally {
    if (button) {
      button.disabled = false;
      button.removeAttribute('data-busy');
      button.removeAttribute('aria-busy');
    }
  }
}

/**
 * DocumentManagerPlugin - Native implementation for document import/export
 * 
 * Features:
 * - Import from Microsoft Word (.docx) using mammoth library
 * - Export to Microsoft Word (.docx) via API server
 * - Export to PDF using jsPDF and html2canvas
 * 
 * Commands:
 * - importWord: Opens file picker to import .docx files and convert to HTML
 * - exportWord: Sends HTML content to API server for .docx conversion
 * - exportPdf: Generates PDF using canvas rendering
 * 
 * UI/UX Features:
 * - File picker with .docx filter for import
 * - Async operations with proper error handling
 * - User-friendly error alerts
 * - Professional icons matching React implementation
 * 
 * Dependencies:
 * - mammoth: Word document parsing
 * - jsPDF: PDF generation
 * - html2canvas: HTML to canvas conversion for PDF
 * 
 * Configuration:
 * Use setDocumentManagerConfig() to configure API endpoints for Word export
 */
export const DocumentManagerPlugin = (): Plugin => {
  return {
    name: 'document-manager',
    
    toolbar: [
      {
        label: 'Import Word',
        command: 'importWord',
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path fill-rule="evenodd" clip-rule="evenodd" d="M7 3h7.4L19 7.6V15h-2V9h-4V5H5c0-1.1.9-2 2-2Z"></path><path d="M9.5 7A1.5 1.5 0 0 1 11 8.4v7.1A1.5 1.5 0 0 1 9.6 17H2.5A1.5 1.5 0 0 1 1 15.6V8.5A1.5 1.5 0 0 1 2.4 7h7.1Zm-1 2.8-1 2.6-1-2.5v-.1a.6.6 0 0 0-1 0l-.1.1-.9 2.5-1-2.5v-.1a.6.6 0 0 0-1 .4v.1l1.5 4v.1a.6.6 0 0 0 1 0v-.1l1-2.5.9 2.5v.1a.6.6 0 0 0 1 0H8l1.6-4v-.2a.6.6 0 0 0-1.1-.4Z"></path><path fill-rule="evenodd" clip-rule="evenodd" d="M11.4 18.2a1 1 0 0 0 1.2 1.6l1.4-1V22a1 1 0 1 0 2 0v-3.1l1.4 1a1 1 0 0 0 1.2-1.7L15 15.8l-3.6 2.4Z"></path></svg>',
        type: 'button'
      },
      {
        label: 'Export Word',
        command: 'exportWord',
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M9.5 7A1.5 1.5 0 0 1 11 8.4v7.1A1.5 1.5 0 0 1 9.6 17H2.5A1.5 1.5 0 0 1 1 15.6V8.5A1.5 1.5 0 0 1 2.4 7h7.1Zm-1 2.8-1 2.6-1-2.5v-.1a.6.6 0 0 0-1 0l-.1.1-.9 2.5-1-2.5v-.1a.6.6 0 0 0-1 .4v.1l1.5 4v.1a.6.6 0 0 0 1 0v-.1l1-2.5.9 2.5v.1a.6.6 0 0 0 1 0H8l1.6-4v-.2a.6.6 0 0 0-1.1-.4Z"></path><path fill-rule="evenodd" clip-rule="evenodd" d="M7 3h7.4L19 7.6V17h-2V9h-4V5H7v3H5V5c0-1.1.9-2 2-2ZM15 17a1 1 0 1 0-2 0v3.1l-1.4-1a1 1 0 1 0-1.2 1.7l3.6 2.4 3.6-2.4a1 1 0 0 0-1.2-1.6l-1.4 1V17Z"></path></svg>',
        type: 'button'
      },
      {
        label: 'Export PDF',
        command: 'exportPdf',
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path fill-rule="evenodd" clip-rule="evenodd" d="M7 3h7.4L19 7.6V17h-2V9h-4V5H7v3H5V5c0-1.1.9-2 2-2Z"></path><path d="M2.6 15.2v-1.9h1c.6 0 1-.2 1.4-.5.3-.3.5-.7.5-1.2s-.2-.9-.5-1.2a2 2 0 0 0-1.3-.4H1v5.2h1.6Zm.4-3h-.4v-1.1h.5l.6.1.2.5c0 .1 0 .3-.2.4l-.7.1Zm5.7 3 1-.1c.3 0 .5-.2.7-.4l.5-.8c.2-.3.2-.7.2-1.3v-1l-.5-.8c-.2-.3-.4-.5-.7-.6L8.7 10H6.3v5.2h2.4Zm-.4-1.1H8v-3h.4c.5 0 .8.2 1 .4l.2 1.1-.1 1-.3.3-.8.2Zm5.3 1.2V13h2v-1h-2v-1H16V10h-4v5.2h1.6Z"></path><path fill-rule="evenodd" clip-rule="evenodd" d="M15 17a1 1 0 1 0-2 0v3.1l-1.4-1a1 1 0 1 0-1.2 1.7l3.6 2.4 3.6-2.4a1 1 0 0 0-1.2-1.6l-1.4 1V17Z"></path></svg>',
        type: 'button'
      }
    ],
    
    commands: {
      importWord: () => {
        // Helper to find active editor
        const findActiveEditor = (): HTMLElement | null => {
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
          const activeElement = document.activeElement;
          if (activeElement?.getAttribute('contenteditable') === 'true') {
            return activeElement as HTMLElement;
          }
          const editor = activeElement?.closest('[contenteditable="true"]');
          if (editor) return editor as HTMLElement;
          return document.querySelector('[contenteditable="true"]');
        };
        
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.docx';
        
        input.onchange = async (event) => {
          const file = (event.target as HTMLInputElement).files?.[0];
          if (file) {
            try {
              const editorElement = findActiveEditor();
              if (editorElement) {
                const { importFromWord } = await import('./documentManager');
                const htmlContent = await importFromWord(file);
                // Mammoth documents that its output is not sanitised; a .docx is untrusted input.
                editorElement.innerHTML = sanitizeHtml(htmlContent);
                editorElement.dispatchEvent(new Event('input', { bubbles: true }));
              }
            } catch (error) {
              console.error('Import failed:', error);
              notify('Failed to import Word document. Please check the console for details.', 'error');
            }
          }
        };
        
        input.click();
        return true;
      },
      
      exportWord: async () => {
        const findActiveEditor = (): HTMLElement | null => {
          const selection = activeSelection();
          if (selection && selection.rangeCount > 0) {
            let node: Node | null = selection.getRangeAt(0).startContainer;
            while (node && node !== document.body) {
              if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).getAttribute('contenteditable') === 'true') {
                return node as HTMLElement;
              }
              node = node.parentNode;
            }
          }
          const activeElement = document.activeElement;
          if (activeElement?.getAttribute('contenteditable') === 'true') return activeElement as HTMLElement;
          const editor = activeElement?.closest('[contenteditable="true"]');
          return (editor as HTMLElement) || document.querySelector('[contenteditable="true"]');
        };
        
        return withBusyButton(async () => {
          try {
            const editorElement = findActiveEditor();
            if (editorElement) {
              const htmlContent = editorElement.innerHTML;
              const { exportToWord } = await import('./documentManager');
              await exportToWord(htmlContent, 'document.docx');
            }
            return true;
          } catch (error) {
            console.error('Export failed:', error);
            notify('Failed to export to Word. Please check the console for details.', 'error');
            return false;
          }
        });
      },
      
      exportPdf: async () => {
        const findActiveEditor = (): HTMLElement | null => {
          const selection = activeSelection();
          if (selection && selection.rangeCount > 0) {
            let node: Node | null = selection.getRangeAt(0).startContainer;
            while (node && node !== document.body) {
              if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).getAttribute('contenteditable') === 'true') {
                return node as HTMLElement;
              }
              node = node.parentNode;
            }
          }
          const activeElement = document.activeElement;
          if (activeElement?.getAttribute('contenteditable') === 'true') return activeElement as HTMLElement;
          const editor = activeElement?.closest('[contenteditable="true"]');
          return (editor as HTMLElement) || document.querySelector('[contenteditable="true"]');
        };
        
        return withBusyButton(async () => {
          try {
            const editorElement = findActiveEditor();
            if (editorElement) {
              const htmlContent = editorElement.innerHTML;
              const { exportToPdf } = await import('./documentManager');
              await exportToPdf(htmlContent, 'document.pdf', editorElement);
            } else {
              console.error('PDF Export: No editor element found');
              notify('No active editor found. Please click in the editor area first.');
            }
            return true;
          } catch (error) {
            console.error('PDF Export: Export failed:', error);
            notify('Failed to export to PDF. Please check the console for details.', 'error');
            return false;
          }
        });
      }
    },
    
    keymap: {}
  };
};
