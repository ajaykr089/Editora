import { ElementBase } from '../ElementBase';
import { rememberFocus, focusReturnTarget } from '../primitives/focus-scope';
import OverlayManager from '../overlayManager';
import './ui-command';
import type { UICommand } from './ui-command';

const DEFAULT_LABEL = 'Command palette';

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const style = `
  :host {
    position: fixed;
    inset: 0;
    z-index: var(--ui-command-z, 1300);
    display: none;
    color-scheme: light dark;
    --ui-command-backdrop: rgba(2, 6, 23, 0.52);
  }

  :host([open]) {
    display: grid;
    place-items: start center;
    padding-top: min(16vh, 120px);
    box-sizing: border-box;
  }

  .overlay {
    position: absolute;
    inset: 0;
    background: var(--ui-command-backdrop);
    backdrop-filter: blur(4px) saturate(1.05);
  }

  .panel {
    position: relative;
    width: min(680px, calc(100vw - 24px));
    max-height: min(76vh, 720px);
    transform: translateY(8px) scale(0.985);
    opacity: 0;
    transition: transform 170ms ease, opacity 170ms ease;
  }

  :host([open]) .panel {
    transform: translateY(0) scale(1);
    opacity: 1;
  }

  .command {
    max-height: min(76vh, 720px);
    --ui-command-shadow: var(--shadow-6, 0 24px 60px rgba(2, 6, 23, 0.28));
  }

  :host([headless]) .overlay,
  :host([headless]) .panel {
    display: none !important;
  }

  @media (prefers-reduced-motion: reduce) {
    .panel {
      transition: none !important;
    }
  }

  @media (forced-colors: active) {
    :host {
      --ui-command-backdrop: rgba(0, 0, 0, 0.72);
    }
  }
`;

export class UICommandPalette extends ElementBase {
  static get observedAttributes() {
    return ['open', 'headless', 'placeholder', 'empty-text', 'query', 'label'];
  }

  private _command: UICommand | null = null;
  private _globalListenersBound = false;
  /** Whatever had focus when the palette opened, so closing can hand focus back to it. */
  private _returnFocus: HTMLElement | null = null;
  private _isOpen = false;

  constructor() {
    super();
    this._onClick = this._onClick.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onSelect = this._onSelect.bind(this);
  }

  connectedCallback() {
    super.connectedCallback();
    this.root.addEventListener('click', this._onClick as EventListener);
    this._syncOpenState();
  }

  disconnectedCallback() {
    this.root.removeEventListener('click', this._onClick as EventListener);
    this._command?.removeEventListener('select', this._onSelect as EventListener);
    this._unbindGlobalListeners();
    try {
      OverlayManager.unregister(this as unknown as HTMLElement);
      OverlayManager.releaseLock();
    } catch {}
    super.disconnectedCallback();
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null) {
    if (oldValue === newValue) return;
    if (name === 'open') {
      this._syncOpenState();
      this.dispatchEvent(new CustomEvent(newValue != null ? 'open' : 'close', { bubbles: true }));
      return;
    }
    if (name === 'label') {
      // The dialog's accessible name; no re-render, so the search keeps its text and focus.
      this.root.querySelector('.panel')?.setAttribute('aria-label', newValue || DEFAULT_LABEL);
      return;
    }
    if (name === 'placeholder' || name === 'empty-text') {
      if (this.isConnected) this.requestRender();
      return;
    }
    if (name === 'query') {
      const next = newValue || '';
      if (this._command && this._command.query !== next) this._command.query = next;
      return;
    }
    if (name === 'headless' && this.isConnected) {
      this.requestRender();
    }
  }

  openPalette() {
    this.setAttribute('open', '');
  }

  closePalette() {
    this.removeAttribute('open');
  }

  get query(): string {
    const attributeValue = this.getAttribute('query');
    if (typeof attributeValue === 'string') return attributeValue;
    return this._command?.query ?? '';
  }

  set query(next: string) {
    const normalized = next || '';
    if (normalized) this.setAttribute('query', normalized);
    else this.removeAttribute('query');
    if (this._command && this._command.query !== normalized) this._command.query = normalized;
  }

  focusSearch(): void {
    this._command?.focusSearch();
  }

  clearQuery(): void {
    this.query = '';
  }

  private _syncOpenState() {
    const wasOpen = this._isOpen;
    this._isOpen = this.hasAttribute('open');
    if (this._isOpen) {
      if (!wasOpen) this._rememberFocus();
      this._bindGlobalListeners();
      try {
        OverlayManager.register(this as unknown as HTMLElement);
        OverlayManager.acquireLock();
      } catch {}
      setTimeout(() => {
        this._command?.focusSearch();
      }, 0);
    } else {
      this._unbindGlobalListeners();
      this._command?.clearQuery();
      try {
        OverlayManager.unregister(this as unknown as HTMLElement);
        OverlayManager.releaseLock();
      } catch {}
      if (wasOpen) this._restoreFocus();
    }
  }

  private _rememberFocus() {
    if (typeof document === 'undefined') return;
    const active = document.activeElement;
    this._returnFocus = active && active !== document.body && active !== this ? rememberFocus() : null;
  }

  private _restoreFocus() {
    const target = focusReturnTarget(this._returnFocus);
    this._returnFocus = null;
    if (!target || !target.isConnected || typeof target.focus !== 'function') return;
    // Only when focus is still in the palette (or was dropped to <body> as it hid): if the page
    // already moved focus somewhere else on purpose before closing it, leave it there.
    const active = document.activeElement;
    if (active && active !== document.body && active !== this && !this.contains(active)) return;
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
  }

  protected render() {
    const placeholder = this.getAttribute('placeholder') || 'Search commands...';
    const emptyText = this.getAttribute('empty-text') || 'No commands found.';
    const label = this.getAttribute('label') || DEFAULT_LABEL;

    this.setContent(`
      <style>${style}</style>
      <div class="overlay" part="overlay"></div>
      <section class="panel" part="panel" role="dialog" aria-modal="true" aria-label="${escapeAttr(label)}">
        <ui-command class="command" part="command" placeholder="${escapeAttr(placeholder)}" empty-text="${escapeAttr(emptyText)}">
          <slot slot="command" name="command"></slot>
        </ui-command>
      </section>
    `);

    const nextCommand = this.root.querySelector('ui-command') as UICommand | null;
    if (this._command && this._command !== nextCommand) {
      this._command.removeEventListener('select', this._onSelect as EventListener);
    }
    this._command = nextCommand;
    this._command?.addEventListener('select', this._onSelect as EventListener);
    if (this._command && this._command.query !== this.query) {
      this._command.query = this.query;
    }
  }

  private _bindGlobalListeners() {
    if (this._globalListenersBound) return;
    document.addEventListener('keydown', this._onKeyDown as EventListener);
    this._globalListenersBound = true;
  }

  private _unbindGlobalListeners() {
    if (!this._globalListenersBound) return;
    document.removeEventListener('keydown', this._onKeyDown as EventListener);
    this._globalListenersBound = false;
  }

  private _onClick(event: Event) {
    const target = event.target as HTMLElement | null;
    if (target?.classList.contains('overlay')) {
      this.closePalette();
    }
  }

  private _onSelect(_event: Event) {
    this.closePalette();
  }

  private _onKeyDown(event: KeyboardEvent) {
    if (!this.hasAttribute('open')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closePalette();
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ui-command-palette': UICommandPalette;
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ui-command-palette')) {
  customElements.define('ui-command-palette', UICommandPalette);
}
