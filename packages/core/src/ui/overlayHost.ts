// Where to put a dialog, panel or popup that an editor opens.
//
// They used to go straight into document.body. With the editor inside a modal that does not work: a native
// <dialog> opened with showModal() makes everything outside it inert (the popup shows behind it and cannot be
// clicked or focused), and modal libraries (Bootstrap, MUI, Headless UI, Radix and shadcn) pull the focus back
// into their container, so a field in the popup cannot be typed in. Inside a modal the popup now goes into the
// modal's container, in a layer that covers the viewport, so its fixed positions mean the same as in the body.
//
// A copy of packages/plugins/shared/overlayHost.ts, for core's own dialogs: keep the two the same.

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
    const root = element.getRootNode();
    const host = root instanceof ShadowRoot ? (root.host as HTMLElement) : null;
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

/**
 * Adds `element` where a popup opened from `anchor` belongs (see getOverlayHost) and returns it. A popup that is
 * made once and shown again calls this each time it opens: it moves only when the editor's modal changed.
 */
export function mountOverlay<T extends HTMLElement>(element: T, anchor?: Node | null): T {
  const host = getOverlayHost(anchor);
  // The layer lets clicks through to the modal; the popup itself takes them.
  if (host !== document.body && !element.style.pointerEvents) element.style.pointerEvents = 'auto';
  if (element.parentNode !== host) host.appendChild(element);
  return element;
}
