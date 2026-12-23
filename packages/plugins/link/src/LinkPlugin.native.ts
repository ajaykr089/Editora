import { createUiDialog } from '../../shared/uiDialog';
import { Plugin } from '@editora/core';
import { recordDomHistory } from '../../shared/historyHelpers';
import { activeSelection } from '../../shared/shadowSelection';

/**
 * Link Plugin - Native Implementation
 * Author: Ajay Kumar <ajaykr089@gmail.com>
 * 
 * Provides hyperlink functionality with:
 * - Dialog-based link insertion/editing
 * - Link text, URL, title, and target options
 * - Edit existing links
 * - Smart link detection
 * - Security (rel="noopener noreferrer" for _blank)
 */

interface LinkData {
  text: string;
  url: string;
  target: '_blank' | '_self';
  title?: string;
}

let selectionRange: Range | null = null;
let selectionText = '';
let isEditingLink = false;
let editingLinkElement: HTMLAnchorElement | null = null;

const ALLOWED_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:', 'sms:', 'ftp:']);
const LINK_URL_HINT = 'Enter an address such as https://example.com, /page, #section or mailto:name@example.com';

/**
 * Validate and normalise what the user typed into the URL field.
 *
 * The field used to be type="url", which makes the browser reject anything that
 * isn't an absolute URL - so in-page links (#anchor, the whole point of the Anchor
 * plugin), site-relative paths and mailto: links couldn't be entered at all - while
 * the plugin itself never checked the scheme. This accepts those forms, upgrades a
 * bare domain / email address, and refuses scripting schemes such as javascript:.
 */
export const normalizeLinkUrl = (raw: string): { url: string } | { error: string } => {
  const value = raw.trim();
  if (!value) return { error: 'Enter an address.' };
  if (/\s/.test(value)) return { error: 'An address cannot contain spaces.' };

  // In-page, site-relative and relative links.
  if (/^(#|\/(?!\/)|\?|\.{1,2}\/)/.test(value)) return { url: value };

  // host:port (and localhost) look like a scheme to the check below.
  if (/^localhost(:\d+)?([/?#]|$)/i.test(value) || /^[^\s/:@]+:\d+([/?#]|$)/.test(value)) {
    return { url: `https://${value}` };
  }

  const scheme = value.match(/^([a-z][a-z0-9+.-]*):/i);
  if (scheme) {
    const protocol = `${scheme[1].toLowerCase()}:`;
    if (!ALLOWED_LINK_PROTOCOLS.has(protocol)) {
      return { error: 'Links must use http, https, mailto or tel.' };
    }
    if (protocol === 'http:' || protocol === 'https:' || protocol === 'ftp:') {
      try {
        if (!new URL(value).hostname) return { error: LINK_URL_HINT };
      } catch {
        return { error: LINK_URL_HINT };
      }
    }
    return { url: value };
  }

  // Protocol-relative //host/path
  if (value.startsWith('//')) return { url: `https:${value}` };

  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(value)) return { url: `mailto:${value}` };
  if (/^[^\s/]+\.[^\s/]+/.test(value)) return { url: `https://${value}` };

  return { error: LINK_URL_HINT };
};

const BLOCK_CONTENT_SELECTOR = 'p, div, ul, ol, li, table, blockquote, pre, h1, h2, h3, h4, h5, h6';

/** The text field is single-line, so multi-block selection text loses its line breaks there. */
const sameLinkText = (a: string, b: string): boolean =>
  a.replace(/[\r\n]+/g, '') === b.replace(/[\r\n]+/g, '');

/**
 * "Open in new window/tab" as attributes. A link that opens in the same tab needs no target at all (that is what a
 * link does); writing target="_self" on every link only added noise to the saved HTML.
 */
const applyLinkTarget = (link: HTMLAnchorElement, target: LinkData['target']): void => {
  if (target === '_blank') {
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
  } else {
    link.removeAttribute('target');
    link.removeAttribute('rel');
  }
};

const dispatchContentInput = (contentEl: HTMLElement | null): void => {
  contentEl?.dispatchEvent(new Event('input', { bubbles: true }));
};

/**
 * Find editor content element
 */
const findContentElement = (element: HTMLElement | null): HTMLElement | null => {
  if (!element) return null;
  
  let current: HTMLElement | null = element;
  while (current) {
    if (current.hasAttribute('contenteditable') && current.getAttribute('contenteditable') === 'true') {
      return current;
    }
    if (current.hasAttribute('data-editora-content')) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
};

/**
 * Insert or update link
 */
const handleInsertLink = (linkData: LinkData): void => {
  if (!selectionRange) {
    console.warn('No selection range stored');
    return;
  }

  const rangeNode = selectionRange.startContainer;
  const element = rangeNode.nodeType === Node.TEXT_NODE 
    ? rangeNode.parentElement 
    : rangeNode as HTMLElement;

  const contentEl = findContentElement(element);
  if (!contentEl) return;

  // Link edits are direct DOM changes the history plugin never sees.
  const beforeHTML = contentEl.innerHTML;

  if (isEditingLink && editingLinkElement) {
    // Edit existing link
    editingLinkElement.setAttribute('href', linkData.url);
    // Leave the content alone when only the URL/title changed, so formatting inside
    // the link (bold, italic, ...) isn't flattened to plain text.
    if (editingLinkElement.textContent !== linkData.text) {
      editingLinkElement.textContent = linkData.text;
    }
    applyLinkTarget(editingLinkElement, linkData.target);
    
    if (linkData.title) {
      editingLinkElement.title = linkData.title;
    } else {
      editingLinkElement.removeAttribute('title');
    }

    // Select the edited link
    const range = document.createRange();
    range.selectNodeContents(editingLinkElement);
    const selection = activeSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
  } else {
    // Create new link
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', linkData.url);
    linkElement.textContent = linkData.text;
    applyLinkTarget(linkElement, linkData.target);

    if (linkData.title) {
      linkElement.title = linkData.title;
    }

    const spansBlocks =
      !selectionRange.collapsed &&
      !!selectionRange.cloneContents().querySelector(BLOCK_CONTENT_SELECTOR);

    if (spansBlocks && sameLinkText(linkData.text, selectionText)) {
      // A selection across several blocks can't live in one <a> (it would nest block
      // elements, and replacing it with the dialog's single-line text flattened the
      // whole selection - headings and paragraphs included - into one plain-text link).
      // Let the browser link each block's text separately, then style those anchors.
      const existing = new Set(Array.from(contentEl.querySelectorAll('a')));
      const selection = activeSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(selectionRange);
      }
      contentEl.focus();
      document.execCommand('createLink', false, linkData.url);

      contentEl.querySelectorAll('a').forEach((created) => {
        if (existing.has(created)) return;
        applyLinkTarget(created, linkData.target);
        if (linkData.title) {
          created.setAttribute('title', linkData.title);
        }
      });

      recordDomHistory(contentEl, beforeHTML);
      dispatchContentInput(contentEl);
      selectionRange = null;
      selectionText = '';
      isEditingLink = false;
      editingLinkElement = null;
      return;
    }

    // Insert the link. When the text wasn't changed in the dialog, wrap the selected
    // content instead of replacing it with plain text, so bold/italic inside it
    // survives. (Multi-block selections are handled above.)
    const keepsSelectedContent =
      !selectionRange.collapsed &&
      linkData.text === selectionText &&
      !spansBlocks;
    if (keepsSelectedContent) {
      linkElement.textContent = '';
      linkElement.appendChild(selectionRange.extractContents());
    } else {
      selectionRange.deleteContents();
    }
    selectionRange.insertNode(linkElement);

    // Move cursor after the link
    selectionRange.setStartAfter(linkElement);
    selectionRange.setEndAfter(linkElement);
    const selection = activeSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(selectionRange);
    }
  }

  // Focus back to editor
  contentEl.focus();

  recordDomHistory(contentEl, beforeHTML);
  dispatchContentInput(contentEl);

  // Reset state
  selectionRange = null;
  selectionText = '';
  isEditingLink = false;
  editingLinkElement = null;
};

/**
 * Create and show link dialog
 */
const showLinkDialog = (initialData: Partial<LinkData> & { isEditing?: boolean }, source: Element | null): void => {
  document.querySelectorAll('.link-dialog-overlay').forEach((el) => el.remove());

  const editing = !!initialData.isEditing;
  const ui = createUiDialog({ source, title: editing ? 'Edit Link' : 'Insert Link', name: 'link-dialog', dialogClass: 'link-dialog', width: 460 });
  ui.body.innerHTML = `
    <div class="rte-ui-field">
      <label for="link-text">Text</label>
      <input id="link-text" class="rte-ui-input" type="text" autocomplete="off">
    </div>
    <div class="rte-ui-field">
      <label for="link-url">Address</label>
      <input id="link-url" class="rte-ui-input" type="text" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="https://example.com" aria-describedby="link-url-error">
      <p id="link-url-error" class="rte-ui-error-text" role="alert" hidden></p>
    </div>
    <div class="rte-ui-field">
      <label for="link-title">Tooltip (optional)</label>
      <input id="link-title" class="rte-ui-input" type="text" autocomplete="off">
    </div>
    <label class="rte-ui-check"><input id="link-target" type="checkbox"> Open in a new tab</label>`;
  ui.footer.innerHTML = `
    ${editing ? '<button type="button" class="rte-ui-button btn-remove" style="margin-right: auto;">Remove Link</button>' : ''}
    <button type="button" class="rte-ui-button btn-cancel">Cancel</button>
    <button type="submit" class="rte-ui-button primary btn-submit">${editing ? 'Update Link' : 'Insert Link'}</button>`;

  // Around the fields and the buttons, so that Enter in a field is the main button.
  const form = document.createElement('form');
  form.id = 'link-form';
  form.noValidate = true;
  form.style.display = 'contents';
  form.append(ui.body, ui.footer);
  ui.dialog.append(form);

  const textInput = form.querySelector('#link-text') as HTMLInputElement;
  const urlInput = form.querySelector('#link-url') as HTMLInputElement;
  const titleInput = form.querySelector('#link-title') as HTMLInputElement;
  const targetCheckbox = form.querySelector('#link-target') as HTMLInputElement;
  const cancelBtn = form.querySelector('.btn-cancel') as HTMLButtonElement;
  const removeBtn = form.querySelector('.btn-remove') as HTMLButtonElement | null;
  const urlError = form.querySelector('#link-url-error') as HTMLElement;
  const closeDialog = ui.close;
  targetCheckbox.checked = initialData.target === '_blank';

  // Link text/URL/title come from the document, so assign them as properties instead
  // of interpolating into the markup above (a quote in a title used to break out of
  // its attribute).
  textInput.value = initialData.text || '';
  urlInput.value = initialData.url || '';
  titleInput.value = initialData.title || '';

  urlInput.addEventListener('input', () => {
    urlError.hidden = true;
    urlInput.removeAttribute('aria-invalid');
  });

  cancelBtn.addEventListener('click', closeDialog);
  removeBtn?.addEventListener('click', () => {
    // Unwrap editingLinkElement directly rather than relying on document.execCommand('unlink')
    // against the live selection - focus has moved into the dialog's own inputs by now, so the
    // selection no longer reliably points at the link being edited.
    if (editingLinkElement) {
      const contentEl = findContentElement(editingLinkElement);
      const beforeHTML = contentEl ? contentEl.innerHTML : '';
      const parent = editingLinkElement.parentNode;
      if (parent) {
        while (editingLinkElement.firstChild) {
          parent.insertBefore(editingLinkElement.firstChild, editingLinkElement);
        }
        parent.removeChild(editingLinkElement);
      }
      if (contentEl) {
        recordDomHistory(contentEl, beforeHTML);
        dispatchContentInput(contentEl);
      }
    }
    selectionRange = null;
    selectionText = '';
    isEditingLink = false;
    editingLinkElement = null;
    closeDialog();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const normalized = normalizeLinkUrl(urlInput.value);
    if ('error' in normalized) {
      urlError.textContent = normalized.error;
      urlError.hidden = false;
      urlInput.setAttribute('aria-invalid', 'true');
      urlInput.focus();
      return;
    }

    const url = normalized.url;
    urlInput.value = url;
    handleInsertLink({
      text: textInput.value.trim() || url,
      url,
      target: targetCheckbox.checked ? '_blank' : '_self',
      title: titleInput.value.trim() || undefined
    });
    closeDialog();
  });

  ui.open();
  // With the text already there (taken from the selection, or an existing link's), the URL is what is left to
  // type: focusing the text field sent the URL into the text.
  (textInput.value.trim() ? urlInput : textInput).focus();
};

/**
 * Open link dialog
 */
export const openLinkDialog = (): boolean => {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return false;

  const range = selection.getRangeAt(0).cloneRange();
  selectionRange = range;

  const selectedText = selection.toString() || '';
  selectionText = selectedText;

  // Check if selection is within a link
  const startContainer = range.startContainer;
  const startElement = startContainer.nodeType === Node.TEXT_NODE
    ? startContainer.parentElement
    : startContainer as HTMLElement;

  const linkElement = startElement?.closest('a') as HTMLAnchorElement;

  if (linkElement) {
    // Edit mode
    isEditingLink = true;
    editingLinkElement = linkElement;
    showLinkDialog({
      text: linkElement.textContent || '',
      // The attribute, not the resolved .href - otherwise editing a relative or
      // in-page link silently rewrites it to an absolute URL.
      url: linkElement.getAttribute('href') || '',
      target: (linkElement.target as '_blank' | '_self') || '_self',
      title: linkElement.title || '',
      isEditing: true
    }, startElement);
  } else {
    // Insert mode
    isEditingLink = false;
    editingLinkElement = null;
    showLinkDialog({
      text: selectedText,
      url: '',
      target: '_self',
      isEditing: false
    }, startElement);
  }

  return true;
};

/**
 * Remove link from selection
 */
export const removeLink = (): boolean => {
  const selection = activeSelection();
  const anchorNode = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).startContainer : null;
  const anchorElement = anchorNode && anchorNode.nodeType === Node.TEXT_NODE ? anchorNode.parentElement : (anchorNode as HTMLElement | null);
  const contentEl = findContentElement(anchorElement);
  const beforeHTML = contentEl ? contentEl.innerHTML : '';

  document.execCommand('unlink', false);

  if (contentEl) {
    recordDomHistory(contentEl, beforeHTML);
    dispatchContentInput(contentEl);
  }
  return true;
};

/**
 * Register commands globally
 */
const registerCommand = (command: string, handler: (...args: any[]) => void): void => {
  if (typeof window !== 'undefined') {
    (window as any).registerEditorCommand?.(command, handler);
  }
};

/**
 * Initialize global command registration
 */
const initializeCommands = (): void => {
  registerCommand('openLinkDialog', openLinkDialog);
  registerCommand('removeLink', removeLink);
  registerCommand('createLink', (url?: string) => {
    if (!url) return;
    const normalized = normalizeLinkUrl(url);
    if ('error' in normalized) return;

    const selection = activeSelection();
    const anchorNode = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).startContainer : null;
    const anchorElement = anchorNode && anchorNode.nodeType === Node.TEXT_NODE ? anchorNode.parentElement : (anchorNode as HTMLElement | null);
    const contentEl = findContentElement(anchorElement);
    const beforeHTML = contentEl ? contentEl.innerHTML : '';

    document.execCommand('createLink', false, normalized.url);

    if (contentEl) {
      recordDomHistory(contentEl, beforeHTML);
      dispatchContentInput(contentEl);
    }
  });
};

// Initialize on load
if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeCommands);
  } else {
    initializeCommands();
  }
}

export const LinkPlugin = (): Plugin => ({
  name: 'link',

  marks: {
    link: {
      attrs: {
        href: {},
        title: { default: null },
        target: { default: null }
      },
      parseDOM: [
        {
          tag: 'a[href]',
          getAttrs: (dom: HTMLElement) => ({
            href: dom.getAttribute('href'),
            title: dom.getAttribute('title'),
            target: dom.getAttribute('target')
          })
        }
      ],
      toDOM: (mark: any) => [
        'a',
        {
          href: mark.attrs.href,
          title: mark.attrs.title,
          target: mark.attrs.target,
          rel: mark.attrs.target === '_blank' ? 'noopener noreferrer' : null
        },
        0
      ]
    }
  },

  toolbar: [
    {
      label: 'Link',
      command: 'openLinkDialog',
      type: 'button',
      icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M6.2 12.3a1 1 0 0 1 1.4 1.4l-2 2a2 2 0 1 0 2.6 2.8l4.8-4.8a1 1 0 0 0 0-1.4 1 1 0 1 1 1.4-1.3 2.9 2.9 0 0 1 0 4L9.6 20a3.9 3.9 0 0 1-5.5-5.5l2-2Zm11.6-.6a1 1 0 0 1-1.4-1.4l2-2a2 2 0 1 0-2.6-2.8L11 10.3a1 1 0 0 0 0 1.4A1 1 0 1 1 9.6 13a2.9 2.9 0 0 1 0-4L14.4 4a3.9 3.9 0 0 1 5.5 5.5l-2 2Z" fill-rule="nonzero"></path></svg>',
      shortcut: 'Mod-k'
    }
  ],

  commands: {
    openLinkDialog,
    removeLink
  },

  keymap: {
    'Mod-k': 'openLinkDialog'
  }
});
