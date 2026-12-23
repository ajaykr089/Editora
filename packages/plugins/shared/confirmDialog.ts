import { escapeHtml } from './escapeHtml';
import { initDialogOverlay } from './dialogHelpers';
import { mountOverlay } from './overlayHost';
import { createStyleElement } from './injectedStyles';
import { themeUi } from './uiKit';

/**
 * An accessible stand-in for `confirm()` and `prompt()`.
 *
 * The browser's own versions freeze the page, cannot be styled or translated by the host, are announced
 * inconsistently, and are silenced in some embedded contexts (a sandboxed frame, a webview), where `confirm()` just
 * answers "no" and the action it guarded never happens. These are in-page dialogs: a named alert dialog or dialog,
 * focus on the safe choice, Tab kept inside, Escape or the backdrop to decline, and the focus returned to where it was.
 */

export interface ConfirmOptions {
  title?: string;
  confirmText?: string;
  cancelText?: string;
  /** The action destroys something: the confirm button is red, and Cancel has the focus. */
  danger?: boolean;
  /** An element in the editor the question is about, used to match its dark theme. */
  context?: Element | null;
}

export interface PromptOptions extends ConfirmOptions {
  /** What the field is for; the question itself is the label when this is left out. */
  label?: string;
  initialValue?: string;
  inputMode?: 'text' | 'numeric';
  placeholder?: string;
  /** Returns a message when the value is not acceptable, or null when it is. */
  validate?: (value: string) => string | null;
}

const STYLE_ID = 'rte-confirm-styles';
let sequence = 0;

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = createStyleElement();
  style.id = STYLE_ID;
  style.textContent = `
    .rte-ui-overlay.rte-confirm-overlay { z-index: 100002; }
    .rte-confirm-dialog { padding: 20px; }
    .rte-confirm-title { margin-bottom: 6px; }
    .rte-confirm-message { margin: 0 0 14px; font-size: 14px; }
    .rte-confirm-field { display: block; margin: 0 0 6px; font-weight: 500; }
    .rte-confirm-error { margin-top: 6px; }
    .rte-confirm-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 6px; }
    @media (max-width: 560px) { .rte-confirm-actions .rte-ui-button { flex: 1; } }
  `;
  document.head.appendChild(style);
}

interface Built {
  overlay: HTMLElement;
  confirmButton: HTMLButtonElement;
  cancelButton: HTMLButtonElement;
  input: HTMLInputElement | null;
  error: HTMLElement | null;
}

function build(message: string, options: ConfirmOptions, prompt: PromptOptions | null): Built {
  injectStyles();
  const id = `rte-confirm-${++sequence}`;
  const overlay = document.createElement('div');
  initDialogOverlay(overlay);
  overlay.className = 'rte-ui-overlay rte-confirm-overlay';
  const opener = options.context ?? (document.activeElement instanceof Element ? document.activeElement : null);
  themeUi(overlay, opener);

  const title = options.title ?? (prompt ? 'Enter a value' : 'Please confirm');
  const confirmText = options.confirmText ?? (prompt ? 'OK' : 'Confirm');
  const cancelText = options.cancelText ?? 'Cancel';
  const danger = options.danger === true;

  const dialog = document.createElement('div');
  dialog.className = 'rte-ui-dialog rte-confirm-dialog';
  dialog.style.setProperty('--rte-ui-dialog-width', '420px');
  // A question that needs an answer is an alert dialog; a form is a plain dialog.
  dialog.setAttribute('role', prompt ? 'dialog' : 'alertdialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', `${id}-title`);
  dialog.setAttribute('aria-describedby', `${id}-message`);
  // Cancel comes first: it is the choice that does no harm, and the one the focus starts on.
  dialog.innerHTML = `
    <h2 class="rte-ui-dialog-title rte-confirm-title" id="${id}-title">${escapeHtml(title)}</h2>
    <p class="rte-ui-summary rte-confirm-message" id="${id}-message">${escapeHtml(message)}</p>
    ${
      prompt
        ? `<label class="rte-confirm-field" for="${id}-input">${escapeHtml(prompt.label ?? message)}</label>
           <input class="rte-ui-input rte-confirm-input" id="${id}-input" type="text" inputmode="${prompt.inputMode ?? 'text'}"
             autocomplete="off" value="${escapeHtml(prompt.initialValue ?? '')}" placeholder="${escapeHtml(prompt.placeholder ?? '')}"
             aria-describedby="${id}-error">
           <p class="rte-ui-error-text rte-confirm-error" id="${id}-error" role="alert" hidden></p>`
        : ''
    }
    <div class="rte-confirm-actions">
      <button type="button" class="rte-ui-button rte-confirm-button" data-action="cancel">${escapeHtml(cancelText)}</button>
      <button type="button" class="rte-ui-button rte-confirm-button ${danger ? 'danger' : 'primary'}" data-action="confirm">${escapeHtml(confirmText)}</button>
    </div>
  `;
  overlay.appendChild(dialog);

  return {
    overlay,
    confirmButton: dialog.querySelector('[data-action="confirm"]') as HTMLButtonElement,
    cancelButton: dialog.querySelector('[data-action="cancel"]') as HTMLButtonElement,
    input: dialog.querySelector('input'),
    error: dialog.querySelector('.rte-confirm-error'),
  };
}

function show<T>(built: Built, decide: (confirmed: boolean) => T | undefined): Promise<T> {
  return new Promise<T>((resolve) => {
    const { overlay, confirmButton, cancelButton } = built;
    let settled = false;

    const finish = (confirmed: boolean) => {
      const value = decide(confirmed);
      // A value that fails validation leaves the dialog open (decide returns undefined).
      if (value === undefined) return;
      if (settled) return;
      settled = true;
      window.removeEventListener('keydown', onKey, true);
      overlay.remove();
      resolve(value);
    };

    // On window, in the capture phase: this runs before the document-level Escape handlers of a dialog this one may
    // have been opened over, which would otherwise close that dialog as well.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !overlay.isConnected) return;
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    };
    window.addEventListener('keydown', onKey, true);

    cancelButton.addEventListener('click', () => finish(false));
    confirmButton.addEventListener('click', () => finish(true));
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) finish(false);
    });
    built.input?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        finish(true);
      }
    });

    mountOverlay(overlay);
  });
}

/** Asks a yes/no question. Resolves true to go ahead, false on Cancel, Escape or a click outside. */
export function confirmAction(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  const built = build(message, options, null);
  return show<boolean>(built, (confirmed) => confirmed);
}

/** Asks for a value. Resolves with what was entered, or null on Cancel, Escape or a click outside. */
export function promptText(message: string, options: PromptOptions = {}): Promise<string | null> {
  const built = build(message, options, options);
  const { input, error } = built;

  const promise = show<string | null>(built, (confirmed) => {
    if (!confirmed) return null;
    const value = input?.value ?? '';
    const problem = options.validate ? options.validate(value) : null;
    if (problem) {
      if (error) {
        error.textContent = problem;
        error.hidden = false;
      }
      input?.setAttribute('aria-invalid', 'true');
      input?.focus();
      input?.select();
      return undefined;
    }
    return value;
  });

  // The field is where someone wants to start typing, not the Cancel button.
  window.setTimeout(() => {
    if (input?.isConnected) {
      input.focus();
      input.select();
    }
  }, 10);
  return promise;
}
