import { DOMElement } from './domElement';

export abstract class ElementBase extends DOMElement {
  protected root: ShadowRoot;
  private _isRendering = false;
  private _renderRequested = false;
  private _renderScheduled = false;
  private _hasRendered = false;
  private _visibilityGuardApplied = false;
  private _lastRenderedContent: string | null = null;
  private _focusBeforeRender: FocusSnapshot | null = null;
  private _composing = false;
  private _renderDeferred = false;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    // Replacing an input while an IME composes text in it (Japanese, Chinese, Korean, dictation) cancels
    // the composition, and restoring focus cannot bring it back: wait until the composition ends.
    this.root.addEventListener('compositionstart', () => (this._composing = true));
    this.root.addEventListener('compositionend', () => {
      this._composing = false;
      if (this._renderDeferred) {
        this._renderDeferred = false;
        this._scheduleRender();
      }
    });
  }

  connectedCallback() {
    if (!this._hasRendered && !this._visibilityGuardApplied) {
      const inlineVisibility = this.style.getPropertyValue('visibility').trim();
      if (!inlineVisibility) {
        this.style.setProperty('visibility', 'hidden');
        this._visibilityGuardApplied = true;
      }
    }
    if (!this._hasRendered) {
      this._requestRender();
      return;
    }
    this._scheduleRender();
  }

  disconnectedCallback() {
    // ensure any component-level portal cleanup runs when element is detached
    try {
      // prefer calling component close() if available (releases traps/manager state)
      if (typeof (this as any).close === 'function') {
        try { (this as any).close(); } catch (e) {}
      }
      // call stored cleanup functions created by showPortalFor
      if (typeof (this as any)._cleanup === 'function') {
        try { (this as any)._cleanup(); } catch (e) {}
        (this as any)._cleanup = undefined;
      }
      // some components store menu cleanup under __menuCleanup
      if (typeof (this as any).__menuCleanup === 'function') {
        try { (this as any).__menuCleanup(); } catch (e) {}
        (this as any).__menuCleanup = null;
      }
      // remove any attached portal element
      const portalEl = (this as any)._portalEl as HTMLElement | undefined | null;
      if (portalEl && portalEl.parentElement) {
        try { portalEl.parentElement.removeChild(portalEl); } catch (e) {}
      }
    } catch (e) {
      // swallow errors to avoid throwing during DOM teardown
    }
  }

  attributeChangedCallback(name?: string, oldValue?: string | null, newValue?: string | null) {
    // default behavior: re-render on attribute changes
    if (oldValue === newValue) return;
    if (!this.isConnected) return;
    if (name && !this.shouldRenderOnAttributeChange(name, oldValue ?? null, newValue ?? null)) return;
    this._scheduleRender();
  }

  // Override in components to avoid full shadow rerenders for non-template attributes.
  protected shouldRenderOnAttributeChange(
    _name: string,
    _oldValue: string | null,
    _newValue: string | null
  ): boolean {
    return true;
  }

  protected setContent(html: string, options?: { force?: boolean }) {
    const force = !!options?.force;
    if (!force && this._lastRenderedContent === html) return;
    // Replacing the markup removes the control that has focus. Remember it, so focus can go to the
    // same control in the new markup once render() has finished (see _refocusAfterRender).
    this._focusBeforeRender ??= snapshotFocus(this.root);
    this.root.innerHTML = html;
    // A component that calls render() itself, not through requestRender(), still gets its focus back,
    // once the rest of its render has run.
    if (!this._isRendering && this._focusBeforeRender) queueMicrotask(() => this._refocusAfterRender());
    this._lastRenderedContent = html;
  }

  protected invalidateContentCache(): void {
    this._lastRenderedContent = null;
  }

  protected requestRender(): void {
    this._scheduleRender();
  }

  private _scheduleRender(): void {
    if (this._renderScheduled) return;
    this._renderScheduled = true;
    queueMicrotask(() => {
      // Already flushed by flushPendingRender().
      if (!this._renderScheduled) return;
      this._renderScheduled = false;
      this._requestRender();
    });
  }

  /**
   * Runs a render that is waiting for the next microtask, now. Framework wrappers set several
   * attributes right after the element connected and call this once they are all applied, so the
   * element is correct by the time the framework's commit returns (a test reading it synchronously
   * no longer sees the defaults, e.g. a one-page pager before `count` arrived).
   */
  flushPendingRender(): void {
    if (!this._renderScheduled || !this.isConnected) return;
    this._renderScheduled = false;
    this._requestRender();
  }

  private _requestRender(): void {
    if (this._isRendering) {
      this._renderRequested = true;
      return;
    }
    if (this._composing && this._hasRendered) {
      this._renderDeferred = true;
      return;
    }
    this._isRendering = true;
    try {
      this.render();
    } finally {
      this._isRendering = false;
      this._refocusAfterRender();
      if (!this._hasRendered) {
        this._hasRendered = true;
        if (this._visibilityGuardApplied) {
          this.style.removeProperty('visibility');
          this._visibilityGuardApplied = false;
        }
      }
    }
    if (this._renderRequested) {
      this._renderRequested = false;
      this._scheduleRender();
    }
  }

  /**
   * A label, error or other attribute that changes while someone is using the component re-renders it,
   * which replaced the focused input or button: focus fell back to the page, a keyboard user lost their
   * place, and a modal let focus escape. After the render, focus goes to the matching control, with the
   * caret where it was.
   */
  private _refocusAfterRender(): void {
    let snapshot = this._focusBeforeRender;
    this._focusBeforeRender = null;
    // Nothing was replaced, the render moved focus itself, or the user is somewhere else now: leave it.
    if (!snapshot || snapshot[0].isConnected) return;
    const active = this.root.activeElement;
    if ((active && active !== snapshot[0]) || !focusFellOut(this)) return;
    // The focused control may sit inside a component of this one: follow the same path in the new markup
    // (its components rendered as they connected).
    let next: any = matching(this.root, snapshot);
    while (next?.shadowRoot && snapshot[3]) {
      const inner = matching(next.shadowRoot, snapshot[3]);
      if (!inner) break;
      next = inner;
      snapshot = snapshot[3];
    }
    if (!next || next.disabled) return;
    const selection = snapshot[2];
    restoringFocus = true;
    try {
      next.focus({ preventScroll: true });
      if (selection) {
        const end = Math.min(selection[1], next.value.length);
        next.setSelectionRange(Math.min(selection[0], end), end, selection[2]);
      }
    } catch {
      // Some input types (number, email) have no selection API.
    } finally {
      restoringFocus = false;
    }
  }

  /**
   * Focuses the component. A component whose control is in its shadow root (`<ui-button>`) is not focusable
   * itself, and calling `focus()` on it did nothing: focus goes to its first control instead.
   */
  override focus(options?: FocusOptions): void {
    super.focus(options);
    if (typeof document === 'undefined' || document.activeElement === this || this.root.activeElement) return;
    if ((this.getRootNode() as Document | ShadowRoot).activeElement === this) return;
    const control = Array.from(this.root.querySelectorAll<HTMLElement>(HOST_FOCUS_SELECTOR)).find(
      (el) => !el.closest('[hidden], [inert], [aria-hidden="true"]')
    );
    control?.focus(options);
  }

  /**
   * True while focus is being put back on a control after a re-render (by this component or one around
   * it). A component that renders on focus (a hover preview, for example) can skip these: the user did
   * not move.
   */
  protected get isRestoringFocus(): boolean {
    return restoringFocus;
  }

  protected abstract render(): void;
}

const HOST_FOCUS_SELECTOR =
  'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** The focused control, its place among controls of the same kind, its selection, and the focused control
 * inside its own shadow root when it is a component. */
let restoringFocus = false;

type FocusSnapshot = [element: Element, index: number, selection: [number, number, any] | null, inner: FocusSnapshot | null];

/** Controls are matched across renders by tag, id and part, then by their order among those; a control
 * whose tag changed (a button that became a link with href) by its part alone. */
const kindOf = (el: Element, tag = true) => (tag ? el.localName + '#' + el.id : '') + '|' + el.getAttribute('part');
const sameKind = (root: ShadowRoot, kind: string, tag = true) =>
  Array.from(root.querySelectorAll('*')).filter((el) => kindOf(el, tag) === kind);
const matching = (root: ShadowRoot, [el, index]: FocusSnapshot) =>
  sameKind(root, kindOf(el))[index] || (el.getAttribute('part') ? sameKind(root, kindOf(el, false), false)[0] : undefined);

/** True when focus is on nothing, the page, or this element or one of the hosts around it. */
function focusFellOut(host: HTMLElement): boolean {
  const doc = host.ownerDocument;
  let active: Element | null = doc.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  if (!active || active === doc.body || active === doc.documentElement) return true;
  for (let node: any = host; node; node = node.parentNode || node.host) if (node === active) return true;
  return false;
}

function snapshotFocus(root: ShadowRoot): FocusSnapshot | null {
  const element: any = root.activeElement;
  if (!element) return null;
  let selection: FocusSnapshot[2] = null;
  try {
    if (element.selectionStart != null) selection = [element.selectionStart, element.selectionEnd, element.selectionDirection];
  } catch {
    // Some input types (number, email) have no selection API.
  }
  return [element, sameKind(root, kindOf(element)).indexOf(element), selection, element.shadowRoot ? snapshotFocus(element.shadowRoot) : null];
}
