// Where to put a dialog, panel or popup that an editor opens.
//
// They used to go straight into document.body. With the editor inside a modal that does not work: a native
// <dialog> opened with showModal() makes everything outside it inert (the popup shows behind it and cannot be
// clicked or focused), and modal libraries (Bootstrap, MUI, Headless UI, Radix and shadcn) pull the focus back
// into their container, so a field in the popup cannot be typed in. Inside a modal the popup now goes into the
// modal's container, in a layer that covers the viewport, so its fixed positions mean the same as in the body.
//
// A copy of packages/plugins/shared/overlayHost.ts, for core's own dialogs: keep the two the same.

import { EDITORA_UI_ATTR, watchBlockedStyleAttributes } from './injectedStyles';

/** `instanceof ShadowRoot` throws where ShadowRoot is not defined (older jsdom, some test setups). */
const isShadowRoot = (node: unknown): node is ShadowRoot =>
  typeof ShadowRoot !== 'undefined' && node instanceof ShadowRoot;

const LAYER_ATTR = 'data-editora-overlay-layer';

function deepActiveElement(): Element | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active && active !== document.body ? active : null;
}

function isModalDialog(element: HTMLElement): boolean {
  if (element.tagName !== 'DIALOG' || !element.hasAttribute('open')) return false;
  try {
    return element.matches(':modal');
  } catch {
    return true; // A browser without :modal: treat an open dialog as modal, which is still a fine host.
  }
}

interface ModalPlace {
  /** The element the layer goes into. */
  parent: HTMLElement;
  /** The slot the layer takes, when `parent` is a custom element that shows its children in slots. */
  slot?: string | null;
}

/**
 * Where a popup goes for an editor at `node`: inside the modal it sits in, or null when it is in no modal. The walk
 * follows the composed tree, slots included, so a modal custom element (ui-drawer, ui-alert-dialog, a design
 * system's dialog) is found from the editor it holds in a slot. The popup then goes into that element's own
 * children, in the editor's slot, where the page's styles still reach it and its focus trap sees it as inside.
 */
function findModalPlace(node: Node | null | undefined): ModalPlace | null {
  let current: Node | null = node ?? null;
  let slotted: Element | null = null;
  let roleDialog: ModalPlace | null = null;
  const placeFor = (element: HTMLElement): ModalPlace => {
    const root = element.getRootNode?.();
    const host = isShadowRoot(root) ? (root.host as HTMLElement) : null;
    if (host && slotted && slotted.parentElement === host) return { parent: host, slot: slotted.getAttribute('slot') };
    return { parent: element };
  };
  while (current) {
    if (current instanceof HTMLElement) {
      if (isModalDialog(current) || current.getAttribute('aria-modal') === 'true') return placeFor(current);
      const role = current.getAttribute('role');
      if (!roleDialog && (role === 'dialog' || role === 'alertdialog')) roleDialog = placeFor(current);
    }
    const slot = current instanceof Element ? current.assignedSlot : null;
    if (slot) {
      slotted = current as Element;
      current = slot;
    } else {
      current = current.parentNode || ((current as ShadowRoot).host ?? null);
    }
  }
  // Radix and shadcn mark their content role="dialog" without aria-modal, and still trap the focus in it.
  return roleDialog;
}

/** The element popups go into for an editor at `node` when it sits in a modal, or null. */
export function findModalContainer(node: Node | null | undefined): HTMLElement | null {
  return findModalPlace(node)?.parent ?? null;
}

function layerIn({ parent: container, slot }: ModalPlace): HTMLElement {
  const slotName = slot ?? '';
  let layer = Array.from(container.children).find(
    (child) => child.hasAttribute(LAYER_ATTR) && (child.getAttribute('slot') ?? '') === slotName,
  ) as HTMLElement | undefined;
  const canPopover = typeof (HTMLElement.prototype as any).showPopover === 'function';
  if (!layer) {
    layer = document.createElement('div');
    layer.setAttribute(LAYER_ATTR, '');
    // A transform makes the layer the box its fixed-position children are placed in: placed over the viewport,
    // their coordinates are viewport coordinates again, even inside a container that is itself transformed.
    layer.style.cssText =
      'position:fixed;left:0;top:0;width:100vw;height:100vh;margin:0;padding:0;border:0;' +
      'transform:translate(0,0);pointer-events:none;z-index:2147483000;overflow:visible;' +
      'background:transparent;color:inherit;';
    // A modal panel can also clip what is inside it (a drawer is transformed and overflow: hidden). A popover
    // is shown in the top layer, above the modal and out of its clipping, while it stays in the modal's tree.
    if (canPopover) layer.setAttribute('popover', 'manual');
    if (slotName) layer.setAttribute('slot', slotName);
    container.appendChild(layer);
  }
  if (canPopover && layer.hasAttribute('popover')) {
    // Shown again each time, so it comes above anything opened in the top layer since, such as the modal.
    try {
      if (layer.matches(':popover-open')) (layer as any).hidePopover();
      (layer as any).showPopover();
      return layer;
    } catch {
      // A disconnected or otherwise unshowable layer: place it as below.
    }
  }
  // Inside a transformed container, left/top 0 is the container's corner: move the layer back to the viewport's.
  layer.style.left = '0px';
  layer.style.top = '0px';
  const box = layer.getBoundingClientRect();
  if (box.left || box.top) {
    layer.style.left = `${-box.left}px`;
    layer.style.top = `${-box.top}px`;
  }
  return layer;
}

/**
 * The element a popup opened from `anchor` (by default, what has the focus or the selection) should be added to:
 * document.body, or a layer inside the modal the editor is in.
 */
export function getOverlayHost(anchor?: Node | null): HTMLElement {
  if (typeof document === 'undefined') return undefined as unknown as HTMLElement;
  const from = anchor ?? deepActiveElement() ?? window.getSelection?.()?.anchorNode ?? null;
  const place = findModalPlace(from);
  return place ? layerIn(place) : document.body;
}

const ORPHAN_ATTR = 'data-editora-orphaned';
const EDITOR_ROOT_SELECTOR = 'editora-editor, [data-editora-editor]';

/** The editor `node` belongs to (its <editora-editor> or React root), across shadow roots and slots. */
function editorRootOf(node: Node | null): Element | null {
  let current: Node | null = node;
  let content: Element | null = null;
  while (current) {
    if (current instanceof Element) {
      if (current.matches(EDITOR_ROOT_SELECTOR)) return current;
      if (!content && current.getAttribute('contenteditable') === 'true') content = current;
    }
    current = (current instanceof Element && current.assignedSlot) || current.parentNode || ((current as ShadowRoot).host ?? null);
  }
  return content;
}

// Popups and the editor each was opened from. When the editor leaves the page (a React unmount, a removed
// <editora-editor>) an open popup used to stay: a full-screen dialog over the page, and its document listeners
// still running (some swallow every Escape on the page).
const owners = new Map<HTMLElement, Element>();
let observer: MutationObserver | null = null;
let sweepQueued = false;

function isShowing(element: HTMLElement): boolean {
  if (!element.isConnected || element.hidden) return false;
  const style = window.getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0;
}

function isDialogLike(element: HTMLElement): boolean {
  return (
    element.hasAttribute('data-rte-dialog') ||
    element.getAttribute('aria-modal') === 'true' ||
    /^(dialog|alertdialog)$/.test(element.getAttribute('role') ?? '') ||
    Boolean(element.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]'))
  );
}

function closeControlIn(element: HTMLElement): HTMLElement | null {
  const buttons = Array.from(element.querySelectorAll<HTMLElement>('button, [role="button"]'));
  return (
    buttons.find((button) => {
      if ((button as HTMLButtonElement).disabled || !isShowing(button)) return false;
      const label = `${button.getAttribute('aria-label') ?? ''} ${button.getAttribute('title') ?? ''} ${button.className}`.toLowerCase();
      const text = (button.textContent ?? '').trim().toLowerCase();
      return /\b(close|dismiss|cancel)\b/.test(label) || /^([\u00d7\u2715\u2716]|close|cancel)$/.test(text);
    }) ?? null
  );
}

/** Sends `event` to `target` and keeps it from going past `element`, so the page's own handlers do not act on it. */
function dispatchContained(element: HTMLElement, target: HTMLElement, event: Event): void {
  const boundary = element.parentNode;
  const contain = (passing: Event) => passing.stopPropagation();
  boundary?.addEventListener(event.type, contain);
  try {
    target.dispatchEvent(event);
  } finally {
    boundary?.removeEventListener(event.type, contain);
  }
}

/**
 * Closes a popup whose editor is gone the way a person would, so its plugin tidies up (its document listeners
 * included): with its close or Cancel button, else with Escape.
 */
function dismissOrphan(element: HTMLElement): void {
  const close = closeControlIn(element);
  if (close) {
    dispatchContained(element, close, new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
  }
  if (isShowing(element)) {
    const target = (element.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null) ?? element;
    dispatchContained(
      element,
      target,
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true, composed: true }),
    );
  }
  window.setTimeout(() => {
    if (!isShowing(element)) return;
    if (isDialogLike(element)) {
      element.remove();
    } else {
      // A popup a plugin reuses (a toolbar, a suggestion list) is hidden, not removed: it is shown again when
      // the plugin next opens it for another editor.
      element.setAttribute(ORPHAN_ATTR, '');
      element.style.display = 'none';
    }
  }, 0);
}

function sweep(): void {
  sweepQueued = false;
  for (const [element, owner] of Array.from(owners)) {
    if (!element.isConnected) {
      owners.delete(element);
      continue;
    }
    if (owner.isConnected) continue;
    owners.delete(element);
    if (isShowing(element)) dismissOrphan(element);
  }
  if (owners.size === 0 && observer) {
    observer.disconnect();
    observer = null;
  }
}

function track(element: HTMLElement, owner: Element | null): void {
  if (!owner || typeof MutationObserver === 'undefined') return;
  owners.set(element, owner);
  if (!observer) {
    observer = new MutationObserver(() => {
      if (sweepQueued) return;
      sweepQueued = true;
      queueMicrotask(sweep);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
}

/**
 * Adds `element` where a popup opened from `anchor` belongs (see getOverlayHost) and returns it. A popup that is
 * made once and shown again calls this each time it opens: it moves only when the editor's modal changed. The
 * popup is closed if the editor it was opened from is taken off the page while it is open.
 */
export function mountOverlay<T extends HTMLElement>(element: T, anchor?: Node | null): T {
  if (typeof document === 'undefined') return element;
  // A stand-in element without the DOM's attribute methods (the minimal fake DOMs some plugin tests use) goes on
  // <body>, as every popup did before.
  if (typeof (element as HTMLElement).hasAttribute !== 'function') {
    if (element.parentNode !== document.body) document.body.appendChild(element);
    return element;
  }
  const from = anchor ?? deepActiveElement() ?? window.getSelection?.()?.anchorNode ?? null;
  const host = getOverlayHost(from);
  // The layer lets clicks through to the modal; the popup itself takes them.
  if (host !== document.body && !element.style.pointerEvents) element.style.pointerEvents = 'auto';
  if (element.hasAttribute(ORPHAN_ATTR)) {
    element.removeAttribute(ORPHAN_ATTR);
    element.style.display = '';
  }
  element.setAttribute(EDITORA_UI_ATTR, '');
  if (element.parentNode !== host) host.appendChild(element);
  // Under a strict style policy its style attributes are applied again (see watchBlockedStyleAttributes).
  watchBlockedStyleAttributes();
  const owner = editorRootOf(from);
  if (owner) track(element, owner);
  matchEditorFont(element, owner, host);
  return element;
}

/**
 * A popup is mounted outside the editor (on <body>, or in a modal's layer), so one without a font of its own took
 * the host page's: side panels, the mention list and the slash menu showed in whatever the page uses (Times on an
 * unstyled page) next to an editor in its own font. Such a popup gets the editor's font; one that sets a font
 * keeps it.
 */
function matchEditorFont(element: HTMLElement, owner: Element | null, host: HTMLElement): void {
  if (!owner || element.style.fontFamily || typeof getComputedStyle !== 'function') return;
  const content =
    owner.getAttribute('contenteditable') === 'true'
      ? owner
      : owner.querySelector('.rte-content, [contenteditable="true"]') ?? owner;
  const editorFont = getComputedStyle(content).fontFamily;
  const hostFont = getComputedStyle(host).fontFamily;
  if (!editorFont || editorFont === hostFont) return;
  // The same as where it was mounted means inherited from there: the popup sets no font of its own.
  const ownFont = getComputedStyle(element).fontFamily;
  if (ownFont && ownFont !== hostFont) return;
  element.style.fontFamily = editorFont;
}
