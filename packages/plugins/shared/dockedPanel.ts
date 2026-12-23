import { focusPanel } from './dialogHelpers';
import { createStyleElement } from './injectedStyles';
import { deepActiveElement } from './shadowSelection';
import { followTheme, UI_ICONS } from './uiKit';

/**
 * A panel that sits beside the text, for plugins that list things found in the document.
 *
 * Panels used to float over the editor's top right corner, on top of the toolbar and of the text they were about.
 * This one takes its own space: the toolbar and the text give up its width. An editor too narrow to share gets a
 * sheet at the bottom of the screen instead, and the text gets that much more room to scroll clear of it.
 *
 * One docked panel is open per editor; opening another closes the first.
 */

const STYLE_ID = 'rte-docked-panel-styles';
const EDITOR_SELECTOR = '[data-editora-editor], .rte-editor, .editora-editor, editora-editor';
/** Below this the text column beside a panel would be too narrow to read. */
const SIDE_MIN_WIDTH = 720;
const MIN_HEIGHT = 240;

const EDITOR_PARTS =
  ':is(.rte-toolbar-wrapper, .rte-toolbar:not(.rte-toolbar-wrapper .rte-toolbar), .editora-toolbar, .rte-content, .editora-content, .editora-statusbar:not(.editora-statusbar-container .editora-statusbar), .editora-statusbar-container)';

const CSS = `
  .rte-docked-panel, .rte-docked-panel * { box-sizing: border-box; }
  .rte-docked-panel [hidden] { display: none !important; }

  .rte-docked-panel {
    position: absolute;
    inset: 0 0 0 auto;
    width: 340px;
    background: var(--rte-ui-bg);
    color: var(--rte-ui-text);
    border-left: 1px solid var(--rte-ui-line);
    font: 13px/1.45 var(--rte-font-family-base, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif);
    text-align: left;
    /* Above the editor's sticky toolbar (z-index 100). */
    z-index: 111;
  }

  [data-rte-docked="side"] { min-height: 420px; }
  /* Same look as the editor's own overflow: hidden, but not a scroll container: inside one, sticky does nothing. */
  @supports (overflow: clip) {
    [data-rte-docked="side"] { overflow: clip !important; }
  }
  [data-rte-docked="side"] ${EDITOR_PARTS} { margin-right: 340px; }

  /* In a long document the panel is as tall as the text: what is in it stays on screen while the page scrolls, as
     tall as the part of the editor that shows (set from the script). */
  .rte-docked-inner {
    position: sticky;
    top: 0;
    display: flex;
    flex-direction: column;
    height: 100%;
    max-height: 100vh;
  }

  .rte-docked-panel[data-layout="sheet"] {
    position: fixed;
    inset: auto auto 0 0;
    width: 100%;
    height: min(60vh, 480px);
    border-left: 0;
    border-top: 1px solid var(--rte-ui-line-strong);
    border-radius: 16px 16px 0 0;
    box-shadow: 0 -12px 32px rgba(15, 23, 42, 0.22);
    padding-bottom: env(safe-area-inset-bottom, 0px);
    overflow: hidden;
    z-index: 1000;
  }
  [data-rte-docked="sheet"] { padding-bottom: min(60vh, 480px); }

  .rte-docked-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 12px 8px 16px;
  }
  .rte-docked-title { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.3; color: inherit; }
  .rte-docked-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--rte-ui-muted);
    cursor: pointer;
  }
  .rte-docked-close:hover { background: var(--rte-ui-hover); color: var(--rte-ui-text); }
  .rte-docked-body { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 16px 16px; overscroll-behavior: contain; }
  .rte-docked-footer {
    padding: 10px 16px;
    border-top: 1px solid var(--rte-ui-line);
    color: var(--rte-ui-muted);
    font-size: 12px;
  }
  .rte-docked-panel :is(button, input, textarea, select, [tabindex]):focus-visible {
    outline: 2px solid var(--rte-ui-accent-line, #2563eb);
    outline-offset: 1px;
  }

  .rte-docked-panel[data-layout="sheet"] .rte-docked-close { width: 40px; height: 40px; }
`;

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = createStyleElement();
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

export interface DockedPanel {
  /** The editor the panel belongs to. */
  readonly root: HTMLElement;
  readonly element: HTMLElement;
  readonly body: HTMLElement;
  readonly footer: HTMLElement;
  /** Closes the panel. When the focus is in it, it goes back to the text. */
  close(): void;
}

export interface DockedPanelOptions {
  /** The text being edited, or anything inside the editor. */
  content: HTMLElement;
  /** Added to the panel as a class, for the plugin's own styles. */
  className: string;
  title: string;
  onClose?: () => void;
}

const openPanels = new WeakMap<HTMLElement, DockedPanel>();
const sheets = new Set<DockedPanel>();

export function editorRootOf(node: HTMLElement): HTMLElement {
  return node.closest<HTMLElement>(EDITOR_SELECTOR) ?? node.parentElement ?? node;
}

/** What scrolls the editor when it is not the page itself: a dialog's body, an app's main pane. */
function scrollParentOf(root: HTMLElement): Element | null {
  for (let node = root.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    if (/auto|scroll/.test(window.getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

export function openDockedPanel({ content, className, title, onClose }: DockedPanelOptions): DockedPanel {
  ensureStyles();
  const root = editorRootOf(content);
  openPanels.get(root)?.close();
  // The comments panel sits in the same place, and may come from a package with its own copy of this file.
  root.querySelector<HTMLElement>('.rte-docked-close, .rte-comments-close')?.click();

  const element = document.createElement('aside');
  element.className = `rte-docked-panel ${className}`;
  element.setAttribute('role', 'complementary');
  element.setAttribute('aria-label', title);

  const inner = document.createElement('div');
  inner.className = 'rte-docked-inner';
  const header = document.createElement('div');
  header.className = 'rte-docked-header';
  const heading = document.createElement('h3');
  heading.className = 'rte-docked-title';
  heading.textContent = title;
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'rte-docked-close';
  closeButton.setAttribute('aria-label', `Close ${title}`);
  closeButton.title = 'Close';
  closeButton.innerHTML = UI_ICONS.close;
  header.append(heading, closeButton);
  const body = document.createElement('div');
  body.className = 'rte-docked-body';
  const footer = document.createElement('div');
  footer.className = 'rte-docked-footer';
  footer.hidden = true;
  inner.append(header, body, footer);
  element.append(inner);

  // The panel is placed against the editor's box; a host's CSS may have left the editor unpositioned.
  const positioned = window.getComputedStyle(root).position !== 'static';
  if (!positioned) root.style.position = 'relative';
  root.appendChild(element);
  const stopFollowing = followTheme(element, content);

  const scroller = scrollParentOf(root);
  const layOut = () => {
    if (!root.isConnected) {
      // The editor was removed with its panel open.
      panel.close();
      return;
    }
    const rect = root.getBoundingClientRect();
    // jsdom and hidden editors have no width: keep the default.
    const layout = rect.width > 0 && rect.width < SIDE_MIN_WIDTH ? 'sheet' : 'side';
    if (root.getAttribute('data-rte-docked') !== layout) root.setAttribute('data-rte-docked', layout);
    element.setAttribute('data-layout', layout);
    // Two editors' sheets would lie on top of each other at the bottom of the screen.
    if (layout === 'sheet') for (const other of [...sheets]) if (other !== panel) other.close();
    if (layout === 'sheet') sheets.add(panel);
    else sheets.delete(panel);
    element.style.left = layout === 'sheet' ? `${Math.max(0, rect.left)}px` : '';
    element.style.width = layout === 'sheet' ? `${Math.min(rect.width, window.innerWidth)}px` : '';
    const frame = scroller?.getBoundingClientRect();
    const top = Math.max(rect.top, 0, frame?.top ?? 0);
    const bottom = Math.min(rect.bottom, window.innerHeight, frame?.bottom ?? Infinity);
    inner.style.height = layout === 'side' && rect.height > 0 ? `${Math.min(rect.height, Math.max(MIN_HEIGHT, bottom - top))}px` : '';
  };
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(layOut) : null;
  window.addEventListener('resize', layOut);
  window.addEventListener('scroll', layOut, true);

  let closed = false;
  const panel: DockedPanel = {
    root,
    element,
    body,
    footer,
    close() {
      if (closed) return;
      closed = true;
      const hadFocus = element.contains(deepActiveElement());
      observer?.disconnect();
      stopFollowing();
      window.removeEventListener('resize', layOut);
      window.removeEventListener('scroll', layOut, true);
      element.remove();
      root.removeAttribute('data-rte-docked');
      if (!positioned) root.style.removeProperty('position');
      sheets.delete(panel);
      if (openPanels.get(root) === panel) openPanels.delete(root);
      onClose?.();
      if (hadFocus) content.focus({ preventScroll: true });
    },
  };
  openPanels.set(root, panel);
  layOut();
  observer?.observe(root);

  closeButton.addEventListener('click', () => {
    // Safari and Firefox on macOS do not focus a clicked button, so the panel may not have held the focus.
    panel.close();
    content.focus({ preventScroll: true });
  });
  // The editor's own shortcuts are not for text typed in a panel that sits inside the editor element.
  element.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      panel.close();
    }
    event.stopPropagation();
  });

  return panel;
}

/** Moves the focus into a panel once its contents are there. */
export function focusDockedPanel(panel: DockedPanel): void {
  focusPanel(panel.element);
}

/** Scrolls something in the text to where it can be seen: the middle of the screen, or of what a sheet leaves free. */
export function revealBesidePanel(panel: DockedPanel, target: Element): void {
  target.scrollIntoView?.({ block: 'center' });
  if (panel.element.getAttribute('data-layout') !== 'sheet') return;
  const free = panel.element.getBoundingClientRect().top;
  const wanted = () => {
    const box = target.getBoundingClientRect();
    return box.top - Math.max(48, (free - box.height) / 2);
  };
  // The page may scroll, or something in it that holds the editor: move whichever of them still can.
  for (let node: Element | null = target.parentElement; node; node = node.parentElement) {
    const distance = wanted();
    if (distance <= 1) return;
    if (node === document.scrollingElement || /auto|scroll/.test(window.getComputedStyle(node).overflowY)) node.scrollTop += distance;
  }
}
