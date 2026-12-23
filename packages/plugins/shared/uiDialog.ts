import { initDialogOverlay } from './dialogHelpers';
import { mountOverlay } from './overlayHost';
import { themeUi, UI_ICONS } from './uiKit';

/**
 * The frame every plugin dialog shares: a title with a close button, a body that scrolls, a row of buttons. On a phone
 * it is a sheet at the bottom of the screen. Escape, the close button and a click outside all cancel it.
 */
export interface UiDialog {
  overlay: HTMLDivElement;
  dialog: HTMLDivElement;
  heading: HTMLHeadingElement;
  closeButton: HTMLButtonElement;
  body: HTMLDivElement;
  footer: HTMLDivElement;
  /** Puts the dialog on the page. */
  open(): void;
  close(): void;
}

export interface UiDialogOptions {
  /** The text the dialog was opened from: it takes that editor's colours. */
  source: Element | null;
  title: string;
  /** The classes `${name}-overlay` and `${name}-dialog`, for the plugin's own styles. */
  name: string;
  overlayClass?: string;
  dialogClass?: string;
  closeClass?: string;
  closeLabel?: string;
  width?: number;
  /** Escape, the close button, a click outside. Closes the dialog when left out. */
  onCancel?: () => void;
  /** Instead of `onCancel` for Escape. Returning false leaves the key to whatever has the focus. */
  onEscape?: (event: KeyboardEvent) => boolean | void;
  onClosed?: () => void;
}

let sequence = 0;

export function createUiDialog(options: UiDialogOptions): UiDialog {
  const overlay = document.createElement('div');
  initDialogOverlay(overlay);
  overlay.className = `rte-ui-overlay ${options.overlayClass ?? `${options.name}-overlay`}`;
  themeUi(overlay, options.source);

  const dialog = document.createElement('div');
  dialog.className = `rte-ui-dialog ${options.dialogClass ?? `${options.name}-dialog`}`;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  if (options.width) dialog.style.setProperty('--rte-ui-dialog-width', `${options.width}px`);

  const header = document.createElement('div');
  header.className = 'rte-ui-dialog-header';
  const heading = document.createElement('h2');
  heading.className = 'rte-ui-dialog-title';
  heading.id = `${options.name}-title-${++sequence}`;
  heading.textContent = options.title;
  dialog.setAttribute('aria-labelledby', heading.id);
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = `rte-ui-icon-button ${options.closeClass ?? `${options.name}-close`}`;
  closeButton.setAttribute('aria-label', options.closeLabel ?? 'Close');
  closeButton.innerHTML = UI_ICONS.close;
  header.append(heading, closeButton);

  const body = document.createElement('div');
  body.className = 'rte-ui-dialog-body';
  const footer = document.createElement('div');
  footer.className = 'rte-ui-dialog-footer';
  dialog.append(header, body, footer);
  overlay.append(dialog);

  const cancel = () => (options.onCancel ?? close)();
  const onKeydown = (event: KeyboardEvent) => {
    // Taken off the page by something else, such as the page it was on.
    if (!overlay.isConnected) return close();
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
    // Another dialog opened from this one is closed first.
    const open = document.querySelectorAll('.rte-ui-overlay');
    if (open[open.length - 1] !== overlay) return;
    if (options.onEscape) {
      if (options.onEscape(event) === false) return;
    } else {
      cancel();
    }
    event.preventDefault();
    event.stopPropagation();
  };
  let closed = false;
  function close(): void {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeydown, true);
    overlay.remove();
    options.onClosed?.();
  }

  closeButton.addEventListener('click', cancel);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) cancel();
  });

  return {
    overlay,
    dialog,
    heading,
    closeButton,
    body,
    footer,
    open() {
      document.addEventListener('keydown', onKeydown, true);
      mountOverlay(overlay);
    },
    close,
  };
}

/** The element a selection is in. */
export function elementOfRange(range: Range | null | undefined): Element | null {
  const node = range?.startContainer ?? null;
  return node instanceof Element ? node : node?.parentElement ?? null;
}
