import { ElementBase } from '../ElementBase';
import { acquireBodyScrollLock, releaseBodyScrollLock } from '../scroll-lock';
import { createDismissableLayer, type DismissableLayerHandle } from '../primitives/dismissable-layer';
import { createFocusScope, getFocusable, type FocusScopeHandle } from '../primitives/focus-scope';
import { closeOverlay, liftToTopLayer } from '../primitives/overlay-motion';

const style = `
  :host {
    position: fixed;
    inset: 0;
    display: block;
    z-index: var(--ui-dialog-backdrop-z);
    pointer-events: none;
    isolation: isolate;
    color-scheme: light dark;
    --ui-dialog-backdrop: color-mix(in srgb, #020617 58%, transparent);
    --ui-dialog-backdrop-filter: none;
    --ui-dialog-bg: var(--color-panel-solid, var(--ui-color-surface-elevated, var(--ui-color-surface, #ffffff)));
    --ui-dialog-color: var(--ui-color-text, #0f172a);
    --ui-dialog-muted: var(--ui-color-muted, #526175);
    --ui-dialog-border-color: var(--ui-color-line-subtle, color-mix(in srgb, var(--ui-color-border, #cbd5e1) 70%, transparent));
    --ui-dialog-border: 1px solid var(--ui-dialog-border-color);
    --ui-dialog-shadow: var(--shadow-6, 0 24px 60px rgba(2, 6, 23, 0.28));
    --ui-dialog-radius: calc(var(--ui-radius, 6px) * 2);
    --ui-dialog-padding-x: 24px;
    --ui-dialog-padding-y: 20px;
    --ui-dialog-width: min(560px, calc(100vw - 24px));
    --ui-dialog-focus: var(--ui-color-focus-ring, #2563eb);
    --ui-dialog-danger: var(--ui-color-danger-text, var(--ui-color-danger, #dc2626));
    --ui-dialog-success: var(--ui-color-success, #15803d);
    --ui-dialog-z: 1201;
    --ui-dialog-backdrop-z: 1200;
    --ui-dialog-btn-bg: color-mix(in srgb, var(--ui-color-surface-elevated, #f8fafc) 88%, transparent);
    --ui-dialog-btn-border: color-mix(in srgb, var(--ui-color-border, #cbd5e1) 78%, transparent);
    --ui-dialog-btn-hover: color-mix(in srgb, var(--ui-color-surface-elevated, #f8fafc) 78%, var(--ui-color-border, #cbd5e1) 22%);
    --ui-dialog-submit-bg: var(--ui-color-primary, #2563eb);
    --ui-dialog-submit-color: var(--ui-color-foreground-on-primary, var(--ui-color-primary-contrast, #ffffff));
    --ui-dialog-duration: 170ms;
    --ui-dialog-easing: cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  :host([size='sm']),
  :host([size='1']) {
    --ui-dialog-width: min(420px, calc(100vw - 24px));
    --ui-dialog-padding-x: 20px;
    --ui-dialog-padding-y: 16px;
  }

  :host([size='lg']),
  :host([size='3']) {
    --ui-dialog-width: min(760px, calc(100vw - 24px));
    --ui-dialog-padding-x: 28px;
    --ui-dialog-padding-y: 24px;
  }

  :host([shape='flat']) {
    --ui-dialog-radius: 8px;
    --ui-dialog-shadow: 0 1px 2px rgba(15, 23, 42, 0.08), 0 12px 24px rgba(2, 6, 23, 0.14);
  }

  .overlay {
    position: fixed;
    inset: 0;
    z-index: var(--ui-dialog-backdrop-z);
    display: grid;
    place-items: center;
    padding: clamp(12px, 3vw, 28px);
    box-sizing: border-box;
    pointer-events: auto;
    background: var(--ui-dialog-backdrop);
    -webkit-backdrop-filter: var(--ui-dialog-backdrop-filter);
    backdrop-filter: var(--ui-dialog-backdrop-filter);
    /* The overlay goes to the top layer (popover); undo the popover user-agent box. */
    inline-size: 100%;
    block-size: 100%;
    max-inline-size: none;
    max-block-size: none;
    margin: 0;
    border: 0;
    overflow: visible;
    color: inherit;
  }

  .overlay[hidden] {
    display: none;
  }

  .panel {
    position: relative;
    z-index: var(--ui-dialog-z);
    width: var(--ui-dialog-width);
    max-height: min(86vh, 760px);
    overflow: auto;
    box-sizing: border-box;
    border-radius: var(--ui-dialog-radius);
    border: var(--ui-dialog-border);
    background: var(--ui-dialog-bg);
    color: var(--ui-dialog-color);
    box-shadow: var(--ui-dialog-shadow);
    padding: var(--ui-dialog-padding-y) var(--ui-dialog-padding-x);
    transition:
      border-color var(--ui-dialog-duration) var(--ui-dialog-easing),
      box-shadow var(--ui-dialog-duration) var(--ui-dialog-easing);
    backface-visibility: hidden;
  }

  /* Open and close are animations on data-state: a transition cannot run out of display: none. */
  .overlay[data-state='open']:not([data-instant]) {
    animation: ui-dialog-backdrop-in var(--ui-dialog-in-duration, 150ms) ease-out backwards;
  }

  .overlay[data-state='open']:not([data-instant]) .panel {
    animation: ui-dialog-panel-in var(--ui-dialog-in-duration, 150ms) var(--ui-motion-enter-easing, cubic-bezier(0.16, 1, 0.3, 1)) backwards;
  }

  .overlay[data-state='closed'] {
    animation: ui-dialog-backdrop-out var(--ui-dialog-out-duration, 100ms) ease-in both;
    pointer-events: none;
  }

  .overlay[data-state='closed'] .panel {
    animation: ui-dialog-panel-out var(--ui-dialog-out-duration, 100ms) var(--ui-motion-exit-easing, cubic-bezier(0.4, 0, 1, 1)) both;
  }

  @keyframes ui-dialog-backdrop-in { from { opacity: 0; } to { opacity: 1; } }
  @keyframes ui-dialog-backdrop-out { from { opacity: 1; } to { opacity: 0; } }
  @keyframes ui-dialog-panel-in {
    from { opacity: 0; transform: translate3d(0, 8px, 0) scale(0.96); }
    to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
  }
  @keyframes ui-dialog-panel-out {
    from { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
    to { opacity: 0; transform: translate3d(0, 8px, 0) scale(0.96); }
  }

  :host([state='error']) .panel {
    border-color: color-mix(in srgb, var(--ui-dialog-danger) 42%, var(--ui-dialog-border-color));
  }

  :host([state='success']) .panel {
    border-color: color-mix(in srgb, var(--ui-dialog-success) 46%, var(--ui-dialog-border-color));
  }

  .panel:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--ui-dialog-focus) 62%, transparent);
    outline-offset: 1px;
  }

  .header {
    display: grid;
    gap: 8px;
    margin-bottom: 16px;
    padding-inline-end: 44px;
    min-width: 0;
  }

  .title {
    margin: 0;
    font-size: 20px;
    line-height: 1.35;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: color-mix(in srgb, var(--ui-dialog-color) 96%, transparent);
  }

  .description {
    margin: 0;
    color: var(--ui-dialog-muted);
    font-size: 14px;
    line-height: 1.55;
  }

  .close {
    position: absolute;
    top: 14px;
    inset-inline-end: 14px;
    width: 32px;
    height: 32px;
    border: 1px solid color-mix(in srgb, var(--ui-dialog-btn-border) 88%, transparent);
    border-radius: 10px;
    background: color-mix(in srgb, var(--ui-dialog-btn-bg) 92%, transparent);
    color: inherit;
    cursor: pointer;
    display: inline-grid;
    place-items: center;
    line-height: 1;
    transition:
      background var(--ui-dialog-duration) var(--ui-dialog-easing),
      border-color var(--ui-dialog-duration) var(--ui-dialog-easing),
      transform 120ms ease;
  }

  .close:hover {
    background: var(--ui-dialog-btn-hover);
    border-color: color-mix(in srgb, var(--ui-dialog-btn-border) 72%, var(--ui-dialog-focus) 28%);
  }

  .close:active {
    transform: translateY(1px);
  }

  .close-icon {
    width: 16px;
    height: 16px;
    pointer-events: none;
  }

  .close:focus-visible,
  .btn:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--ui-dialog-focus) 64%, transparent);
    outline-offset: 1px;
  }

  .body {
    display: grid;
    gap: 12px;
    min-width: 0;
  }

  .footer {
    margin-top: 20px;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
  }

  .btn {
    border: 1px solid var(--ui-dialog-btn-border);
    background: var(--ui-dialog-btn-bg);
    color: inherit;
    border-radius: 10px;
    min-height: 38px;
    min-width: 88px;
    padding: 0 14px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition:
      background 120ms ease,
      border-color 120ms ease,
      color 120ms ease,
      transform 120ms ease;
  }

  .btn:hover {
    background: var(--ui-dialog-btn-hover);
  }

  .btn:active {
    transform: translateY(1px);
  }

  .btn-submit {
    border-color: color-mix(in srgb, var(--ui-dialog-submit-bg) 64%, var(--ui-dialog-btn-border));
    background: var(--ui-dialog-submit-bg);
    color: var(--ui-dialog-submit-color);
    box-shadow: 0 1px 2px color-mix(in srgb, var(--ui-dialog-submit-bg) 44%, transparent);
  }

  .btn-submit:hover {
    background: color-mix(in srgb, var(--ui-dialog-submit-bg) 88%, #000000 12%);
  }

  .btn:disabled,
  .close:disabled {
    cursor: not-allowed;
    opacity: 0.56;
    transform: none;
  }

  .loading {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    color: color-mix(in srgb, var(--ui-dialog-color) 76%, transparent);
    margin-inline-end: auto;
    min-height: 20px;
  }

  .spinner {
    width: 14px;
    height: 14px;
    border-radius: 999px;
    border: 2px solid color-mix(in srgb, var(--ui-dialog-color) 30%, transparent);
    border-top-color: color-mix(in srgb, var(--ui-dialog-color) 80%, transparent);
    animation: ui-dialog-spin 720ms linear infinite;
  }

  .error {
    min-height: 20px;
    margin-top: 12px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--ui-dialog-danger);
  }

  .error[data-empty='true'] {
    display: none;
  }

  :host([state='loading']) .btn,
  :host([state='loading']) .close {
    opacity: 0.72;
  }

  :host([headless]) .overlay,
  :host([headless]) .panel {
    display: none !important;
  }

  @media (max-width: 640px) {
    .overlay {
      align-items: end;
      padding: 12px;
    }

    .panel {
      width: min(100%, var(--ui-dialog-width));
      max-height: min(88vh, 760px);
      border-radius: 14px;
      padding: 16px;
    }

    .header {
      margin-bottom: 14px;
      padding-inline-end: 40px;
    }

    .title {
      font-size: 18px;
    }

    .footer {
      margin-top: 16px;
      padding-top: 12px;
    }

    .btn {
      flex: 1 1 auto;
      min-width: 0;
    }
  }

  @keyframes ui-dialog-spin {
    to { transform: rotate(360deg); }
  }

  @media (prefers-reduced-motion: reduce) {
    .overlay,
    .panel,
    .btn,
    .spinner {
      transition: none !important;
      animation: none !important;
    }
  }

  @media (prefers-contrast: more) {
    .panel {
      border-width: 2px;
      box-shadow: none;
    }

    .btn {
      border-width: 2px;
    }
  }

  @media (forced-colors: active) {
    :host {
      --ui-dialog-backdrop: rgba(0, 0, 0, 0.72);
      --ui-dialog-bg: Canvas;
      --ui-dialog-color: CanvasText;
      --ui-dialog-border-color: CanvasText;
      --ui-dialog-border: 1px solid CanvasText;
      --ui-dialog-shadow: none;
      --ui-dialog-muted: CanvasText;
      --ui-dialog-focus: Highlight;
      --ui-dialog-btn-bg: ButtonFace;
      --ui-dialog-btn-border: ButtonText;
      --ui-dialog-btn-hover: ButtonFace;
      --ui-dialog-submit-bg: Highlight;
      --ui-dialog-submit-color: HighlightText;
      --ui-dialog-danger: Mark;
    }

    .panel,
    .close,
    .btn {
      forced-color-adjust: none;
      box-shadow: none;
    }
  }
`;

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type UIDialogRole = 'dialog' | 'alertdialog';
type UIDialogState = 'idle' | 'loading' | 'error' | 'success';
type UIDialogAction = 'submit' | 'cancel' | 'dismiss';
type UIDialogDismissSource = 'overlay' | 'esc' | 'close-icon' | 'abort' | 'unmount' | 'replace' | 'programmatic';

export type UIDialogRequestCloseReason =
  | 'button'
  | 'overlay'
  | 'escape'
  | 'programmatic'
  | 'cancel'
  | 'submit';

export interface UIDialogTemplateOptions {
  id?: string;
  title?: string;
  description?: string;
  submitText?: string;
  cancelText?: string;
  loadingText?: string;
  errorMessage?: string;
  dismissible?: boolean;
  closeOnOverlay?: boolean;
  closeOnEsc?: boolean;
  lockWhileLoading?: boolean;
  role?: UIDialogRole;
  size?: 'sm' | 'md' | 'lg' | '1' | '2' | '3';
  initialFocus?: string;
  ariaLabel?: string;
  ariaLabelledby?: string;
  ariaDescribedby?: string;
  headless?: boolean;
  showCancel?: boolean;
  showClose?: boolean;
}

export type UIDialogOpenDetail = { id: string };
export type UIDialogSubmitDetail = {
  id: string;
  formData?: Record<string, string | string[]>;
};
export type UIDialogCancelDetail = { id: string };
export type UIDialogDismissDetail = {
  id: string;
  source: UIDialogDismissSource;
  reason?: string;
};
export type UIDialogCloseDetail = {
  id: string;
  action: UIDialogAction;
  source?: UIDialogDismissSource;
  reason?: string;
};

function toBool(raw: string | null, fallback: boolean): boolean {
  if (raw == null) return fallback;
  const normalized = raw.trim().toLowerCase();
  return normalized !== 'false' && normalized !== '0' && normalized !== 'off';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function scheduleDeferredFrame(callback: () => void): number {
  return window.setTimeout(callback, 16) as unknown as number;
}

function cancelDeferredFrame(handle: number): void {
  if (!handle) return;
  window.clearTimeout(handle);
}

export class UIDialog extends ElementBase {
  static get observedAttributes() {
    return [
      'open',
      'headless',
      'title',
      'description',
      'closable',
      'dismissible',
      'close-on-overlay',
      'close-on-backdrop',
      'close-on-esc',
      'lock-while-loading',
      'size',
      'state',
      'role',
      'dialog-role',
      'initial-focus',
      'submit-text',
      'cancel-text',
      'loading-text',
      'error-message',
      'aria-label',
      'aria-labelledby',
      'aria-describedby'
    ];
  }

  private static _openStack: UIDialog[] = [];

  private _isActive = false;
  private _uid = Math.random().toString(36).slice(2, 10);
  private _dialogId = this._uid;
  private _lastFocused: HTMLElement | null = null;
  private _terminalEmitted = false;
  private _closeMeta: { action: UIDialogAction; source?: UIDialogDismissSource; reason?: string } | null = null;
  private _runtimeError = '';
  private _config: UIDialogTemplateOptions = {};
  private _dismissableLayer: DismissableLayerHandle | null = null;
  private _focusScope: FocusScopeHandle | null = null;
  private _disconnectCleanupFrame = 0;
  private _restoreFocusFrame = 0;

  constructor() {
    super();
    this._onClick = this._onClick.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onFocusIn = this._onFocusIn.bind(this);
    this._onSubmit = this._onSubmit.bind(this);
  }

  connectedCallback() {
    if (this._disconnectCleanupFrame) {
      cancelDeferredFrame(this._disconnectCleanupFrame);
      this._disconnectCleanupFrame = 0;
    }
    super.connectedCallback();
    this.root.addEventListener('click', this._onClick as EventListener);
    this.root.addEventListener('keydown', this._onKeyDown as EventListener);
    this.addEventListener('submit', this._onSubmit as EventListener);
    this._syncFromAttributes();
    this._syncOpenState();
  }

  disconnectedCallback() {
    this.root.removeEventListener('click', this._onClick as EventListener);
    this.root.removeEventListener('keydown', this._onKeyDown as EventListener);
    this.removeEventListener('submit', this._onSubmit as EventListener);
    if (this._disconnectCleanupFrame) {
      cancelDeferredFrame(this._disconnectCleanupFrame);
    }
    if (this._restoreFocusFrame) {
      cancelDeferredFrame(this._restoreFocusFrame);
      this._restoreFocusFrame = 0;
    }
    // Delay disconnect cleanup so transient React StrictMode remounts do not
    // emit a real close/hide cycle and visibly flicker controlled dialogs.
    this._disconnectCleanupFrame = scheduleDeferredFrame(() => {
      this._disconnectCleanupFrame = 0;
      if (this.isConnected) return;
      if (this._isActive && !this._terminalEmitted) {
        this.close('dismiss', 'unmount');
      } else {
        this._destroyRuntimeControllers();
        this._deactivate();
      }
      super.disconnectedCallback();
    });
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null) {
    if (oldValue === newValue) return;
    if (name === 'open') {
      this._syncOpenState();
      return;
    }
    if (name === 'state' && newValue !== 'error') {
      this._runtimeError = '';
    }
    this._syncFromAttributes();
    if (this.isConnected) this.requestRender();
  }

  get open() {
    return this.hasAttribute('open');
  }

  set open(value: boolean) {
    if (value) this.setAttribute('open', '');
    else this.close('dismiss', 'programmatic');
  }

  get dismissible() {
    return toBool(this.getAttribute('dismissible') ?? this.getAttribute('closable'), true);
  }

  set dismissible(value: boolean) {
    this.setAttribute('dismissible', String(value));
    this.setAttribute('closable', String(value));
  }

  get closeOnOverlay() {
    return toBool(this.getAttribute('close-on-overlay') ?? this.getAttribute('close-on-backdrop'), true);
  }

  set closeOnOverlay(value: boolean) {
    this.setAttribute('close-on-overlay', String(value));
    this.setAttribute('close-on-backdrop', String(value));
  }

  get closeOnEsc() {
    return toBool(this.getAttribute('close-on-esc'), true);
  }

  set closeOnEsc(value: boolean) {
    this.setAttribute('close-on-esc', String(value));
  }

  get lockWhileLoading() {
    return toBool(this.getAttribute('lock-while-loading'), true);
  }

  set lockWhileLoading(value: boolean) {
    this.setAttribute('lock-while-loading', String(value));
  }

  get state(): UIDialogState {
    const raw = this.getAttribute('state');
    if (raw === 'loading' || raw === 'error' || raw === 'success') return raw;
    return 'idle';
  }

  set state(value: UIDialogState) {
    if (value === 'idle') {
      this.removeAttribute('state');
      return;
    }
    this.setAttribute('state', value);
  }

  get dialogId() {
    return this._dialogId;
  }

  set dialogId(value: string) {
    this._dialogId = value || this._uid;
    this.requestRender();
  }

  get config(): UIDialogTemplateOptions {
    return this._config;
  }

  set config(value: UIDialogTemplateOptions) {
    this._config = value || {};
    if (this._config.id) this._dialogId = this._config.id;
    if (this._config.dismissible != null) this.dismissible = Boolean(this._config.dismissible);
    if (this._config.closeOnOverlay != null) this.closeOnOverlay = Boolean(this._config.closeOnOverlay);
    if (this._config.closeOnEsc != null) this.closeOnEsc = Boolean(this._config.closeOnEsc);
    if (this._config.lockWhileLoading != null) this.lockWhileLoading = Boolean(this._config.lockWhileLoading);
    if (this._config.size) this.setAttribute('size', this._config.size);
    if (this._config.role) this.setAttribute('dialog-role', this._config.role);
    if (this._config.initialFocus) this.setAttribute('initial-focus', this._config.initialFocus);
    if (this._config.ariaLabel) this.setAttribute('aria-label', this._config.ariaLabel);
    if (this._config.ariaLabelledby) this.setAttribute('aria-labelledby', this._config.ariaLabelledby);
    if (this._config.ariaDescribedby) this.setAttribute('aria-describedby', this._config.ariaDescribedby);
    if (this._config.errorMessage) this._runtimeError = this._config.errorMessage;
    this.requestRender();
  }

  openDialog() {
    this.setAttribute('open', '');
  }

  closeDialog(reason: UIDialogRequestCloseReason = 'programmatic') {
    if (!this.hasAttribute('open')) return;
    const closeEvent = new CustomEvent('request-close', {
      detail: { reason },
      bubbles: true,
      cancelable: true,
      composed: true
    });
    this.dispatchEvent(closeEvent);

    const uiRequestClose = new CustomEvent('ui-request-close', {
      detail: { id: this.dialogId || this._uid, reason },
      bubbles: true,
      cancelable: true,
      composed: true
    });
    this.dispatchEvent(uiRequestClose);

    if (closeEvent.defaultPrevented || uiRequestClose.defaultPrevented) return;

    if (reason === 'submit') {
      this.close('submit');
      return;
    }

    if (reason === 'cancel') {
      this.close('cancel');
      return;
    }

    if (reason === 'overlay') {
      this.close('dismiss', 'overlay');
      return;
    }

    if (reason === 'escape') {
      this.close('dismiss', 'esc');
      return;
    }

    if (reason === 'button') {
      this.close('dismiss', 'close-icon');
      return;
    }

    this.close('dismiss', 'programmatic');
  }

  close(action: UIDialogAction = 'dismiss', source?: UIDialogDismissSource, reason?: string) {
    if (this._terminalEmitted) return;
    this._closeMeta = { action, source, reason };
    if (this.hasAttribute('open')) {
      this.removeAttribute('open');
    }
    this._syncOpenState();
  }

  setError(message: string) {
    this._runtimeError = message;
    this.state = message ? 'error' : 'idle';
    this.requestRender();
  }

  clearError() {
    this._runtimeError = '';
    if (this.state === 'error') this.state = 'idle';
    this.requestRender();
  }

  private _syncFromAttributes() {
    if (!this.hasAttribute('dismissible') && this.hasAttribute('closable')) {
      this.setAttribute('dismissible', this.getAttribute('closable') || 'true');
    }
    if (!this.hasAttribute('closable') && this.hasAttribute('dismissible')) {
      this.setAttribute('closable', this.getAttribute('dismissible') || 'true');
    }
    if (!this.hasAttribute('close-on-overlay') && this.hasAttribute('close-on-backdrop')) {
      this.setAttribute('close-on-overlay', this.getAttribute('close-on-backdrop') || 'true');
    }
    if (!this.hasAttribute('close-on-backdrop') && this.hasAttribute('close-on-overlay')) {
      this.setAttribute('close-on-backdrop', this.getAttribute('close-on-overlay') || 'true');
    }
    // No role on the host: the panel inside the shadow root is the dialog (it carries aria-modal and
    // the title/description references). Adding role="dialog" here as well put two dialogs in the
    // accessibility tree. `dialog-role` (or a legacy `role` on the host) picks the panel's role.
  }

  private _panelRole(): 'dialog' | 'alertdialog' {
    const raw = (this.getAttribute('dialog-role') || this.getAttribute('role') || '').trim();
    return raw === 'alertdialog' ? 'alertdialog' : 'dialog';
  }

  private _syncOpenState() {
    const shouldBeOpen = this.hasAttribute('open');
    if (shouldBeOpen && !this._isActive) {
      this._activate();
    } else if (!shouldBeOpen && this._isActive) {
      this._deactivate();
    }
    this._syncOpenUi();
  }

  private _activate() {
    this._isActive = true;
    this._terminalEmitted = false;
    this._closeMeta = null;

    if (!UIDialog._openStack.includes(this)) {
      UIDialog._openStack.push(this);
    }

    this._lastFocused = (document.activeElement as HTMLElement) || null;
    acquireBodyScrollLock();

    const id = this.dialogId || this._uid;
    this._dispatchWithLegacy<UIDialogOpenDetail>('ui-open', 'open', { id });
    this.dispatchEvent(new CustomEvent('show', { bubbles: true, composed: true }));
    this._syncOpenUi();
    this._syncRuntimeControllers();
  }

  private _deactivate() {
    if (!this._isActive) return;
    this._isActive = false;
    this._destroyRuntimeControllers();

    const index = UIDialog._openStack.lastIndexOf(this);
    if (index >= 0) UIDialog._openStack.splice(index, 1);

    releaseBodyScrollLock();

    if (!this._terminalEmitted) {
      const meta = this._closeMeta || { action: 'dismiss' as UIDialogAction, source: 'abort' as UIDialogDismissSource };
      const id = this.dialogId || this._uid;

      if (meta.action === 'cancel') {
        this._dispatchWithLegacy<UIDialogCancelDetail>('ui-cancel', 'cancel', { id });
      } else {
        this._dispatchWithLegacy<UIDialogDismissDetail>('ui-dismiss', 'dismiss', {
          id,
          source: meta.source || 'abort',
          reason: meta.reason
        });
      }

      this._dispatchWithLegacy<UIDialogCloseDetail>('ui-close', 'close', {
        id,
        action: meta.action,
        source: meta.source,
        reason: meta.reason
      });

      this.dispatchEvent(new CustomEvent('hide', { bubbles: true, composed: true }));
      this._terminalEmitted = true;
      this._closeMeta = null;
    }

    const returnFocus = this._lastFocused;
    this._lastFocused = null;
    if (returnFocus && this._canRestoreFocus(returnFocus)) {
      if (this._restoreFocusFrame) cancelDeferredFrame(this._restoreFocusFrame);
      this._restoreFocusFrame = scheduleDeferredFrame(() => {
        this._restoreFocusFrame = 0;
        try {
          if (this._canRestoreFocus(returnFocus)) returnFocus.focus();
        } catch {
          // noop
        }
      });
    }
    this._syncOpenUi();
  }

  private _dispatchWithLegacy<T>(name: string, legacyName: string, detail: T, cancelable = false): CustomEvent<T> {
    const event = new CustomEvent<T>(name, {
      detail,
      bubbles: true,
      composed: true,
      cancelable
    });
    this.dispatchEvent(event);

    const legacy = new CustomEvent<T>(legacyName, {
      detail,
      bubbles: true,
      composed: true,
      cancelable
    });
    this.dispatchEvent(legacy);

    return event;
  }

  private _isTopMost() {
    if (!this._isActive) return false;
    const stack = UIDialog._openStack;
    return stack.length > 0 && stack[stack.length - 1] === this;
  }

  private _queryPanel(): HTMLElement | null {
    return this.root.querySelector('.panel') as HTMLElement | null;
  }

  private _canRestoreFocus(node: HTMLElement): boolean {
    if (!node || !node.isConnected) return false;
    if ((node as HTMLButtonElement).disabled) return false;
    if (node.getAttribute('aria-hidden') === 'true') return false;
    if (!isBrowser()) return true;
    const style = window.getComputedStyle(node);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  private _collectFocusable(panel: HTMLElement): HTMLElement[] {
    // Flat-tree order, including the slotted content (so `autofocus` on a field in the dialog works).
    return getFocusable(panel).filter((node) => {
      const disabled = (node as HTMLButtonElement).disabled;
      if (disabled) return false;
      if (node.getAttribute('aria-hidden') === 'true') return false;
      const computed = isBrowser() ? window.getComputedStyle(node) : null;
      if (computed && (computed.display === 'none' || computed.visibility === 'hidden')) return false;
      return true;
    });
  }

  private _focusInitial() {
    if (!this.open) return;
    const panel = this._queryPanel();
    if (!panel) return;

    const selector = this.getAttribute('initial-focus') || this._config.initialFocus || '';
    if (selector) {
      const explicit = panel.querySelector<HTMLElement>(selector);
      if (explicit && typeof explicit.focus === 'function') {
        explicit.focus();
        return;
      }
    }

    const focusable = this._collectFocusable(panel);
    const auto = focusable.find((node) => node.hasAttribute('autofocus'));
    const target = auto || focusable[0] || panel;
    if (!target.hasAttribute('tabindex') && target === panel) target.setAttribute('tabindex', '-1');

    try {
      target.focus();
    } catch {
      // noop
    }
  }

  private _onFocusIn(event: FocusEvent) {
    if (!this.open || !this._isTopMost()) return;
  }

  private _handleTab(event: KeyboardEvent) {
    if (event.key !== 'Tab') return;
  }

  private _destroyRuntimeControllers() {
    this._dismissableLayer?.destroy();
    this._dismissableLayer = null;
    this._focusScope?.destroy();
    this._focusScope = null;
  }

  private _presented = false;
  private _finishClose: (() => void) | null = null;

  private _syncOpenUi() {
    const overlay = this.root.querySelector('.overlay') as HTMLElement | null;
    const panel = this._queryPanel();
    const open = this.open;
    if (!overlay || !panel) return;

    overlay.setAttribute('aria-hidden', open ? 'false' : 'true');
    panel.setAttribute('aria-hidden', open ? 'false' : 'true');
    overlay.setAttribute('data-open', String(open));

    if (open) {
      // Reopened while the exit still plays: finish it, then show again.
      this._finishClose?.();
      this._finishClose = null;
      overlay.hidden = false;
      overlay.setAttribute('data-state', 'open');
      // A render while open creates a fresh overlay marked data-instant, so it does not replay the enter.
      if (!this._presented) overlay.removeAttribute('data-instant');
      this._presented = true;
      // A headless dialog brings its own layout (no built-in styles), so it keeps its place instead of the top layer.
      if (!this.hasAttribute('headless')) liftToTopLayer(overlay, { resetBox: false });
      return;
    }

    if (this._presented && !overlay.hidden) {
      this._presented = false;
      overlay.removeAttribute('data-instant');
      this._finishClose = closeOverlay(overlay, () => {
        this._finishClose = null;
        overlay.hidden = true;
        try {
          if (overlay.matches(':popover-open')) (overlay as HTMLElement & { hidePopover(): void }).hidePopover();
        } catch {
          // not in the top layer
        }
      });
      return;
    }

    // An exit that is already playing finishes by itself (a second sync must not cut it short).
    if (this._finishClose) return;
    this._presented = false;
    overlay.setAttribute('data-state', 'closed');
    overlay.hidden = true;
  }

  private _syncRuntimeControllers(autoFocus: 'first' | 'none' = 'first') {
    this._destroyRuntimeControllers();
    if (!this.open || !this._isTopMost()) return;
    const panel = this._queryPanel();
    if (!panel) return;

    this._dismissableLayer = createDismissableLayer({
      node: panel,
      closeOnEscape: this.closeOnEsc,
      closeOnPointerOutside: this.closeOnOverlay,
      closeOnFocusOutside: false,
      onBeforeDismiss: (dismissReason, originalEvent) => {
        if (this._isInteractionLocked()) return false;
        if (dismissReason === 'escape-key') {
          this.closeDialog('escape');
          return false;
        }
        if (dismissReason === 'outside-pointer') {
          this.closeDialog('overlay');
          return false;
        }
        return false;
      }
    });

    this._focusScope = createFocusScope({
      node: panel,
      trapped: true,
      loop: true,
      restoreFocus: false,
      autoFocus,
      initialFocus: () => {
        const selector = this.getAttribute('initial-focus') || this._config.initialFocus || '';
        return selector ? panel.querySelector<HTMLElement>(selector) : null;
      }
    });
  }

  private _collectFormData(form?: HTMLFormElement | null): Record<string, string | string[]> | undefined {
    const panel = this._queryPanel();
    const resolvedForm = form || (this.querySelector('form') as HTMLFormElement | null) || panel?.querySelector('form') || null;
    if (!(resolvedForm instanceof HTMLFormElement) || typeof FormData === 'undefined') return undefined;

    const entries = new FormData(resolvedForm);
    const record: Record<string, string | string[]> = {};

    for (const [key, raw] of entries.entries()) {
      const value = String(raw);
      if (record[key] == null) {
        record[key] = value;
        continue;
      }

      const previous = record[key];
      if (Array.isArray(previous)) {
        previous.push(value);
      } else {
        record[key] = [previous, value];
      }
    }

    return Object.keys(record).length ? record : undefined;
  }

  private _resolveSubmitForm(target?: HTMLElement | null): HTMLFormElement | null {
    if (target) {
      const explicit = target.closest('form');
      if (explicit instanceof HTMLFormElement && this.contains(explicit)) return explicit;
    }
    const lightDomForm = this.querySelector('form');
    if (lightDomForm instanceof HTMLFormElement) return lightDomForm;
    const shadowForm = this._queryPanel()?.querySelector('form');
    return shadowForm instanceof HTMLFormElement ? shadowForm : null;
  }

  private _isInteractionLocked() {
    return this.state === 'loading' && this.lockWhileLoading;
  }

  private _requestDismiss(source: UIDialogDismissSource, reason?: string) {
    if (this._isInteractionLocked()) return;
    if (source === 'overlay') {
      this.closeDialog('overlay');
      return;
    }
    if (source === 'esc') {
      this.closeDialog('escape');
      return;
    }
    if (source === 'close-icon') {
      this.closeDialog('button');
      return;
    }
    this.close('dismiss', source, reason);
  }

  private _handleSubmit(form?: HTMLFormElement | null) {
    if (this._isInteractionLocked()) return;
    const targetForm = form ?? this._resolveSubmitForm();
    if (targetForm && typeof targetForm.reportValidity === 'function' && !targetForm.reportValidity()) {
      return;
    }

    const detail: UIDialogSubmitDetail = {
      id: this.dialogId || this._uid,
      formData: this._collectFormData(targetForm)
    };
    const submitEvent = this._dispatchWithLegacy<UIDialogSubmitDetail>('ui-submit', 'submit', detail, true);
    if (submitEvent.defaultPrevented) return;

    this.closeDialog('submit');
  }

  private _handleCancel() {
    if (this._isInteractionLocked()) return;
    this.closeDialog('cancel');
  }

  private _onClick(event: Event) {
    if (!this.open || !this._isTopMost()) return;
    const target = event.target as HTMLElement | null;
    if (!target) return;

    if (!target.closest('.panel') && target.closest('.overlay') && this.closeOnOverlay) {
      this._requestDismiss('overlay');
      return;
    }

    if (target.closest('.close')) {
      this._requestDismiss('close-icon');
      return;
    }

    if (target.closest('.btn-submit')) {
      this._handleSubmit();
      return;
    }

    if (target.closest('.btn-cancel')) {
      this._handleCancel();
    }
  }

  private _onSubmit(event: Event) {
    if (!this.open || !this._isTopMost()) return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target === this) return;
    if (!this.contains(target)) return;

    event.preventDefault();
    event.stopPropagation();
    this._handleSubmit(target as HTMLFormElement);
  }

  private _onKeyDown(event: KeyboardEvent) {
    if (!this.open || !this._isTopMost()) return;

    if (event.key === 'Escape') {
      if (!this.closeOnEsc) return;
      event.preventDefault();
      event.stopPropagation();
      this._requestDismiss('esc');
      return;
    }
  }

  protected render() {
    const title = this._config.title ?? this.getAttribute('title') ?? '';
    const description = this._config.description ?? this.getAttribute('description') ?? '';
    const submitText = this._config.submitText ?? this.getAttribute('submit-text') ?? 'Submit';
    const cancelText = this._config.cancelText ?? this.getAttribute('cancel-text') ?? 'Cancel';
    const loadingText = this._config.loadingText ?? this.getAttribute('loading-text') ?? 'Working...';

    const titleText = title.trim();
    const descriptionText = description.trim();
    const hasTitleSlot = Boolean(this.querySelector('[slot="title"]'));
    const hasDescriptionSlot = Boolean(this.querySelector('[slot="description"]'));
    const hasTitle = Boolean(titleText || hasTitleSlot);
    const hasDescription = Boolean(descriptionText || hasDescriptionSlot);
    const hasContentSlot = Boolean(this.querySelector('[slot="content"]'));
    const hasFooterSlot = Boolean(this.querySelector('[slot="footer"]'));

    const showCancel = this._config.showCancel ?? true;
    const showClose = this._config.showClose ?? this.dismissible;

    const error = this._runtimeError || this._config.errorMessage || this.getAttribute('error-message') || '';
    const isLoading = this.state === 'loading';

    const titleId = `ui-dialog-title-${this._uid}`;
    const descId = `ui-dialog-description-${this._uid}`;
    const errorId = `ui-dialog-error-${this._uid}`;

    const ariaLabel = this.getAttribute('aria-label') || '';
    const explicitLabelledBy = this.getAttribute('aria-labelledby') || '';
    const explicitDescribedBy = this.getAttribute('aria-describedby') || '';

    const labelledBy = explicitLabelledBy || (hasTitle ? titleId : '');
    const fallbackAriaLabel = ariaLabel || (!labelledBy ? 'Dialog' : '');

    const describedByIds: string[] = [];
    if (explicitDescribedBy) {
      describedByIds.push(explicitDescribedBy);
    } else {
      if (hasDescription) describedByIds.push(descId);
      if (error) describedByIds.push(errorId);
    }

    const headerTemplate =
      hasTitle || hasDescription
        ? `
          <header class="header" part="header">
            ${hasTitle
              ? `<h2 id="${titleId}" class="title" part="title"><slot name="title">${escapeHtml(titleText)}</slot></h2>`
              : ''}
            ${hasDescription
              ? `<p id="${descId}" class="description" part="description"><slot name="description">${escapeHtml(descriptionText)}</slot></p>`
              : ''}
          </header>
        `
        : '';

    // A re-render of an open dialog (a new error message, button text or title) keeps focus on the control
    // that had it, instead of the trap moving it back to the first control.
    const hadFocus = this._hasFocusWithin();
    this._destroyRuntimeControllers();
    this.setContent(`
      ${this.hasAttribute('headless') ? '' : `<style>${style}</style>`}
      <div class="overlay" part="overlay" data-open="${String(this.open)}" data-state="${this.open ? 'open' : 'closed'}" ${this.open ? 'data-instant' : 'hidden'} aria-hidden="${this.open ? 'false' : 'true'}">
        <section
          class="panel"
          part="panel"
          role="${escapeHtml(this._panelRole())}"
          aria-modal="true"
          ${fallbackAriaLabel ? `aria-label="${escapeHtml(fallbackAriaLabel)}"` : ''}
          ${labelledBy ? `aria-labelledby="${escapeHtml(labelledBy)}"` : ''}
          ${describedByIds.length ? `aria-describedby="${escapeHtml(describedByIds.join(' '))}"` : ''}
          aria-hidden="${this.open ? 'false' : 'true'}"
          tabindex="-1"
        >
          ${showClose
            ? `<button class="close" part="close" aria-label="Close dialog" type="button" ${isLoading ? 'disabled' : ''}>
                 <svg class="close-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
                   <path d="M3.5 3.5L12.5 12.5"></path>
                   <path d="M12.5 3.5L3.5 12.5"></path>
                 </svg>
               </button>`
            : ''}
          ${headerTemplate}
          <div class="body" part="body">
            ${hasContentSlot ? '<slot name="content"></slot>' : '<slot></slot>'}
          </div>

          <div class="error" id="${errorId}" part="error" aria-live="polite" data-empty="${String(!error)}">${escapeHtml(error)}</div>

          <footer class="footer" part="footer">
            ${isLoading
              ? `<span class="loading" part="loading"><span class="spinner" aria-hidden="true"></span><span>${escapeHtml(loadingText)}</span></span>`
              : '<span aria-hidden="true"></span>'}

            ${hasFooterSlot
              ? '<slot name="footer"></slot>'
              : `${showCancel ? `<button class="btn btn-cancel" part="cancel" type="button" ${isLoading ? 'disabled' : ''}>${escapeHtml(cancelText)}</button>` : ''}
                 <button class="btn btn-submit" part="submit" type="button" ${isLoading ? 'disabled' : ''}>${escapeHtml(submitText)}</button>`}
          </footer>
        </section>
      </div>
    `);
    this._syncOpenUi();
    if (this.open) this._syncRuntimeControllers(hadFocus ? 'none' : 'first');
    else this._destroyRuntimeControllers();
  }

  private _hasFocusWithin(): boolean {
    if (typeof document === 'undefined') return false;
    // A control in the dialog's shadow root, or one of the dialog's own children (a field in a slotted form).
    if (this.root.activeElement) return true;
    const active = document.activeElement;
    return Boolean(active && active !== this && this.contains(active));
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ui-dialog')) {
  customElements.define('ui-dialog', UIDialog);
}
