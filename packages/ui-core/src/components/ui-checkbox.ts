import { ElementBase } from '../ElementBase';
import { FormControl, isRequired, addValidityApi, type FormValidityApi } from '../primitives/form-control';

const style = `
  :host {
    --ui-checkbox-size: 16px;
    --ui-checkbox-hit-area: 24px;
    /* Follows the theme's radius, but a 16px box with 8px corners is a circle and reads as a radio button. */
    --ui-checkbox-radius: clamp(0px, calc(var(--ui-radius, 6px) - 2px), 5px);
    /* An unchecked box is only its outline: 3:1 against the page (was about 1.9:1). */
    --ui-checkbox-border: 1px solid var(--ui-color-field-border, color-mix(in srgb, var(--ui-color-text, #0f172a) 52%, var(--ui-color-surface, #ffffff)));
    --ui-checkbox-background: var(--ui-bg, var(--color-panel-solid, var(--ui-color-surface, #ffffff)));
    --ui-checkbox-check-color: var(--ui-color-foreground-on-primary, #ffffff);
    --ui-checkbox-checked-background: var(--ui-primary, var(--ui-color-primary, #2563eb));
    --ui-checkbox-checked-border: 1px solid var(--ui-checkbox-checked-background);
    --ui-checkbox-indeterminate-bg: var(--ui-checkbox-checked-background);
    --ui-checkbox-indeterminate-border: 1px solid var(--ui-checkbox-checked-background);
    --ui-checkbox-invalid-border: 1px solid var(--ui-color-danger, #dc2626);
    --ui-checkbox-invalid-focus: 0 0 0 2px var(--ui-color-background, #ffffff), 0 0 0 4px var(--ui-color-danger, #dc2626);
    --ui-checkbox-focus: 0 0 0 2px var(--ui-color-background, #ffffff), 0 0 0 4px var(--ui-ring-color, var(--ui-color-focus-ring, #2563eb));
    --ui-checkbox-shadow: none;
    --ui-checkbox-shadow-checked: none;
    --ui-checkbox-disabled-bg: color-mix(in srgb, var(--ui-color-surface-alt, #f1f5f9) 88%, #ffffff 12%);
    --ui-checkbox-disabled-border: 1px solid var(--ui-color-line, var(--ui-color-border, #cbd5e1));
    --ui-checkbox-label-color: var(--ui-color-text, var(--ui-text, #0f172a));
    --ui-checkbox-muted: var(--ui-color-muted, #526175);
    --ui-checkbox-duration: 170ms;
    --ui-checkbox-easing: cubic-bezier(0.2, 0.8, 0.2, 1);

    display: inline-flex;
    vertical-align: middle;
    cursor: pointer;
    user-select: none;
    color-scheme: light dark;
  }

  :host([density="compact"]) {
    --ui-checkbox-size: 16px;
    --ui-checkbox-hit-area: 20px;
    --ui-checkbox-radius: 4px;
    --ui-checkbox-duration: 140ms;
  }

  :host([density="compact"]) .label {
    font-size: 12.5px;
    line-height: 1.35;
  }

  :host([density="comfortable"]) {
    --ui-checkbox-size: 20px;
    --ui-checkbox-hit-area: 28px;
    --ui-checkbox-radius: 5px;
  }

  :host([density="comfortable"]) .label {
    font-size: 14px;
  }

  :host([preset="admin"]) {
    --ui-checkbox-radius: 4px;
    --ui-checkbox-border: 1px solid color-mix(in srgb, var(--ui-color-border, #cbd5e1) 70%, #64748b 30%);
    --ui-checkbox-background: color-mix(in srgb, var(--ui-color-surface, #ffffff) 76%, var(--ui-color-surface-alt, #f8fafc) 24%);
    --ui-checkbox-checked-background: color-mix(in srgb, var(--ui-primary, var(--ui-color-primary, #2563eb)) 88%, #0f172a 12%);
    --ui-checkbox-checked-border: 1px solid color-mix(in srgb, var(--ui-primary, var(--ui-color-primary, #2563eb)) 72%, #0f172a 28%);
    --ui-checkbox-shadow: none;
    --ui-checkbox-shadow-checked: 0 0 0 1px color-mix(in srgb, var(--ui-primary, var(--ui-color-primary, #2563eb)) 28%, transparent);
  }

  :host([preset="admin"][density="compact"]) {
    --ui-checkbox-size: 15px;
    --ui-checkbox-hit-area: 18px;
    --ui-checkbox-radius: 3px;
    --ui-checkbox-duration: 120ms;
  }

  :host([preset="admin"][density="compact"]) .label {
    font-size: 12px;
    letter-spacing: 0;
  }

  :host([disabled]),
  :host([loading]) {
    cursor: not-allowed;
  }

  .row {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: var(--ui-checkbox-hit-area);
  }

  .control-wrap {
    width: var(--ui-checkbox-hit-area);
    min-width: var(--ui-checkbox-hit-area);
    height: var(--ui-checkbox-hit-area);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .control {
    width: var(--ui-checkbox-size);
    min-width: var(--ui-checkbox-size);
    height: var(--ui-checkbox-size);
    border-radius: var(--ui-checkbox-radius);
    border: var(--ui-checkbox-border);
    background: var(--ui-checkbox-background);
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    position: relative;
    overflow: hidden;
    box-shadow: var(--ui-checkbox-shadow);
    transition:
      border-color var(--ui-checkbox-duration) var(--ui-checkbox-easing),
      background-color var(--ui-checkbox-duration) var(--ui-checkbox-easing),
      box-shadow var(--ui-checkbox-duration) var(--ui-checkbox-easing),
      transform var(--ui-checkbox-duration) var(--ui-checkbox-easing);
  }

  .control::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: linear-gradient(180deg, color-mix(in srgb, #ffffff 30%, transparent), transparent 52%);
    opacity: 0.22;
    pointer-events: none;
    transition: opacity var(--ui-checkbox-duration) var(--ui-checkbox-easing);
  }

  .check,
  .dash {
    opacity: 0;
    transform: scale(0.86);
    transition:
      opacity var(--ui-checkbox-duration) var(--ui-checkbox-easing),
      transform var(--ui-checkbox-duration) var(--ui-checkbox-easing);
  }

  .check {
    position: absolute;
    inset: 0;
    margin: auto;
    width: calc(var(--ui-checkbox-size) - 4px);
    height: calc(var(--ui-checkbox-size) - 4px);
    color: var(--ui-checkbox-check-color);
    transform-origin: center;
  }

  .check-path {
    stroke-dasharray: 22;
    stroke-dashoffset: 22;
    transition: stroke-dashoffset 210ms var(--ui-checkbox-easing);
  }

  .dash {
    position: absolute;
    inset: 0;
    margin: auto;
    width: calc(var(--ui-checkbox-size) - 6px);
    height: 2.2px;
    border-radius: 99px;
    background: var(--ui-checkbox-check-color);
    transform-origin: center;
  }

  .spinner {
    position: absolute;
    width: calc(var(--ui-checkbox-size) - 5px);
    height: calc(var(--ui-checkbox-size) - 5px);
    border-radius: 999px;
    border: 2px solid color-mix(in srgb, currentColor 25%, transparent);
    border-top-color: currentColor;
    opacity: 0;
    animation: ui-checkbox-spin 700ms linear infinite;
    pointer-events: none;
  }

  :host([checked]:not([indeterminate])) .control {
    background: var(--ui-checkbox-checked-background);
    border: var(--ui-checkbox-checked-border);
    box-shadow: var(--ui-checkbox-shadow-checked);
  }

  :host([checked]:not([indeterminate])) .control::before {
    opacity: 0.32;
  }

  :host([checked]:not([indeterminate])) .check {
    opacity: 1;
    transform: scale(1);
  }

  :host([checked]:not([indeterminate])) .check-path {
    stroke-dashoffset: 0;
  }

  :host([indeterminate]) .control {
    background: var(--ui-checkbox-indeterminate-bg);
    border: var(--ui-checkbox-indeterminate-border);
    box-shadow: var(--ui-checkbox-shadow-checked);
  }

  :host([indeterminate]) .dash {
    opacity: 1;
    transform: scale(1);
  }

  /* The ring is drawn on .control; the browser's outline on the host doubled it. */
  :host(:focus-visible) {
    outline: none;
  }

  :host(:focus-visible) .control {
    box-shadow: var(--ui-checkbox-focus);
  }

  :host(:not([disabled]):not([loading]):not([checked]):not([indeterminate]):hover) .control {
    border-color: var(--ui-color-text-secondary, #64748b);
  }

  :host(:not([disabled]):not([loading])[checked]:hover) .control,
  :host(:not([disabled]):not([loading])[indeterminate]:hover) .control {
    background: color-mix(in srgb, var(--ui-checkbox-checked-background) 88%, var(--ui-color-text-strong, #0f172a));
  }

  :host(:not([disabled]):not([loading]):active) .control {
    transform: scale(0.96);
  }

  :host([invalid]) .control {
    border: var(--ui-checkbox-invalid-border);
  }

  :host([invalid]:focus-visible) .control {
    box-shadow: var(--ui-checkbox-invalid-focus);
  }

  :host([disabled]) .control,
  :host([loading]) .control {
    background: var(--ui-checkbox-disabled-bg);
    border: var(--ui-checkbox-disabled-border);
    box-shadow: none;
    transform: none;
  }

  :host([disabled]) .check,
  :host([disabled]) .dash,
  :host([loading]) .check,
  :host([loading]) .dash {
    opacity: 0.72 !important;
  }

  :host([loading]) .spinner {
    opacity: 1;
  }

  .label {
    color: var(--ui-checkbox-label-color);
    /* 13px/1.35 like the field labels (it was 14px, a size bigger than the form around it). */
    font-size: 13px;
    line-height: 1.35;
    letter-spacing: -0.005em;
  }

  .label:empty {
    display: none;
  }

  :host([disabled]) .label,
  :host([loading]) .label {
    color: color-mix(in srgb, var(--ui-checkbox-label-color) 55%, var(--ui-checkbox-muted) 45%);
  }

  :host([headless]) .control {
    display: none;
  }

  :host([headless]) .control-wrap {
    width: 0;
    min-width: 0;
    height: 0;
  }

  :host([headless]) .row {
    gap: 0;
  }

  :host([headless]) .label {
    color: inherit;
    font: inherit;
  }

  @keyframes ui-checkbox-spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .control,
    .check,
    .dash,
    .spinner {
      transition: none !important;
      animation: none !important;
    }
  }

  @media (prefers-contrast: more) {
    :host {
      --ui-checkbox-border: 2px solid currentColor;
      --ui-checkbox-checked-border: 2px solid currentColor;
      --ui-checkbox-indeterminate-border: 2px solid currentColor;
      --ui-checkbox-invalid-border: 2px solid currentColor;
      --ui-checkbox-disabled-border: 2px solid currentColor;
    }
  }

  @media (forced-colors: active) {
    /* Box-shadow rings are dropped in forced colours: keep a system outline. */
    :host(:focus-visible) {
      outline: 2px solid Highlight;
      outline-offset: 2px;
    }

    :host {
      --ui-checkbox-background: Canvas;
      --ui-checkbox-border: 1px solid CanvasText;
      --ui-checkbox-checked-background: Highlight;
      --ui-checkbox-checked-border: 1px solid Highlight;
      --ui-checkbox-indeterminate-bg: Highlight;
      --ui-checkbox-indeterminate-border: 1px solid Highlight;
      --ui-checkbox-invalid-border: 1px solid Highlight;
      --ui-checkbox-disabled-bg: Canvas;
      --ui-checkbox-disabled-border: 1px solid GrayText;
      --ui-checkbox-focus: 0 0 0 2px Highlight;
      --ui-checkbox-invalid-focus: 0 0 0 2px Highlight;
      --ui-checkbox-label-color: CanvasText;
    }
  }
`;

function isTruthyAttr(value: string | null): boolean {
  return value !== null && value.toLowerCase() !== 'false' && value !== '0';
}

function isInteractive(node: EventTarget): boolean {
  if (!(node instanceof HTMLElement)) return false;
  return Boolean(node.closest('a, button, input, select, textarea, [contenteditable="true"], [data-ui-checkbox-no-toggle]'));
}

export class UICheckbox extends ElementBase {
  // The validation members of a native input, added by addValidityApi below the class.
  declare readonly validity: FormValidityApi['validity'];
  declare readonly validationMessage: string;
  declare readonly willValidate: boolean;
  declare readonly labels: FormValidityApi['labels'];
  declare checkValidity: () => boolean;
  declare reportValidity: () => boolean;

  // Form-associated: part of a surrounding <form>'s FormData, reset and validation (see form-control.ts).
  static formAssociated = true;
  private _formControl: FormControl = new FormControl(this, {
    getValue: () => (this.checked ? this.getAttribute('value') ?? 'on' : null),
    getValidity: () => ({
      valueMissing: isRequired(this) && !this.checked,
      message: 'Please check this box if you want to proceed.'
    }),
    defaultAttribute: 'checked',
    onFormDisabled: () => this.requestRender()
  });

  private _uid = `ui-checkbox-${Math.random().toString(36).slice(2, 9)}`;

  static get observedAttributes() {
    return ['checked', 'disabled', 'indeterminate', 'headless', 'loading', 'invalid', 'tabindex'];
  }

  constructor() {
    super();
    this._onClick = this._onClick.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
  }

  formResetCallback(): void {
    this._formControl.formResetCallback();
  }

  formDisabledCallback(disabled: boolean): void {
    this._formControl.formDisabledCallback(disabled);
  }

  /** The `<form>` this field belongs to, if any. */
  get form(): HTMLFormElement | null {
    return this._formControl.form;
  }

  connectedCallback() {
    super.connectedCallback();
    this._formControl.connect();
    this.addEventListener('click', this._onClick as EventListener);
    this.addEventListener('keydown', this._onKeyDown as EventListener);
    this._syncA11yState();
  }

  disconnectedCallback() {
    this._formControl.disconnect();
    this.removeEventListener('click', this._onClick as EventListener);
    this.removeEventListener('keydown', this._onKeyDown as EventListener);
    super.disconnectedCallback();
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null) {
    if (oldValue === newValue) return;
    if (name === 'tabindex') {
      this._syncA11yState();
      return;
    }
    this.requestRender();
  }

  get checked() {
    return isTruthyAttr(this.getAttribute('checked'));
  }

  set checked(value: boolean) {
    const next = Boolean(value);
    if (next === this.checked) return;
    if (next) this.setAttribute('checked', '');
    else this.removeAttribute('checked');
    // The form value now, not on the next microtask: `field.value = x; form.requestSubmit()` must send x.
    this._formControl.syncNow();
  }

  get indeterminate() {
    return isTruthyAttr(this.getAttribute('indeterminate'));
  }

  set indeterminate(value: boolean) {
    const next = Boolean(value);
    if (next === this.indeterminate) return;
    if (next) this.setAttribute('indeterminate', '');
    else this.removeAttribute('indeterminate');
  }

  get disabled() {
    return isTruthyAttr(this.getAttribute('disabled')) || !!this._formControl?.disabledByForm;
  }

  set disabled(value: boolean) {
    const next = Boolean(value);
    if (next === this.disabled) return;
    if (next) this.setAttribute('disabled', '');
    else this.removeAttribute('disabled');
  }

  get loading() {
    return isTruthyAttr(this.getAttribute('loading'));
  }

  set loading(value: boolean) {
    const next = Boolean(value);
    if (next === this.loading) return;
    if (next) this.setAttribute('loading', '');
    else this.removeAttribute('loading');
  }

  get headless() {
    return this.hasAttribute('headless');
  }

  set headless(value: boolean) {
    if (value === this.headless) return;
    if (value) this.setAttribute('headless', '');
    else this.removeAttribute('headless');
  }

  get invalid() {
    return isTruthyAttr(this.getAttribute('invalid'));
  }

  set invalid(value: boolean) {
    const next = Boolean(value);
    if (next === this.invalid) return;
    if (next) this.setAttribute('invalid', '');
    else this.removeAttribute('invalid');
  }

  get density() {
    return this.getAttribute('density') || 'default';
  }

  set density(value: string) {
    const normalized = (value || '').trim().toLowerCase();
    if (!normalized || normalized === 'default') {
      this.removeAttribute('density');
      return;
    }
    this.setAttribute('density', normalized);
  }

  get preset() {
    return this.getAttribute('preset') || 'default';
  }

  set preset(value: string) {
    const normalized = (value || '').trim().toLowerCase();
    if (!normalized || normalized === 'default') {
      this.removeAttribute('preset');
      return;
    }
    this.setAttribute('preset', normalized);
  }

  private _syncA11yState() {
    const ariaChecked = this.indeterminate ? 'mixed' : this.checked ? 'true' : 'false';
    const disabled = this.disabled || this.loading;
    const tabIndex = disabled ? '-1' : this.getAttribute('tabindex') || '0';
    const labelId = `${this._uid}-label`;

    this.setAttribute('role', 'checkbox');
    this.setAttribute('aria-checked', ariaChecked);
    this.setAttribute('aria-disabled', disabled ? 'true' : 'false');
    this.setAttribute('aria-busy', this.loading ? 'true' : 'false');
    if (this.invalid) this.setAttribute('aria-invalid', 'true');
    else this.removeAttribute('aria-invalid');
    // The label lives in this element's shadow root, so an aria-labelledby pointing at it could never
    // resolve from the host (and overwrote any aria-labelledby the author set). The accessible name
    // comes from the element's content, which includes the label text.
    if (this.getAttribute('aria-labelledby') === labelId) this.removeAttribute('aria-labelledby');
    this.setAttribute('tabindex', tabIndex);
  }

  private _toggleFromUser() {
    if (this.disabled || this.loading) return;

    if (this.indeterminate) {
      this.indeterminate = false;
      this.checked = true;
    } else {
      this.checked = !this.checked;
    }

    const detail = { checked: this.checked, indeterminate: this.indeterminate };
    this.dispatchEvent(new CustomEvent('input', { detail, bubbles: true, composed: true }));
    this.dispatchEvent(new CustomEvent('change', { detail, bubbles: true, composed: true }));
  }

  private _onClick(event: MouseEvent) {
    if (this.disabled || this.loading) return;

    const path = event.composedPath();
    if (path.some((node) => isInteractive(node))) return;
    this._toggleFromUser();
  }

  private _onKeyDown(event: KeyboardEvent) {
    if (this.disabled || this.loading) return;
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    this._toggleFromUser();
  }

  protected render() {
    this._syncA11yState();

    this.setContent(`
      <style>${style}</style>
      <span class="row" part="root">
        <span class="control-wrap" part="hit-area" aria-hidden="true">
          <span class="control" part="control">
            <svg class="check" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <polyline class="check-path" points="2.8 8.6 6.7 12.1 13.1 4.9"></polyline>
            </svg>
            <span class="dash"></span>
            <span class="spinner"></span>
          </span>
        </span>
        <span class="label" id="${this._uid}-label" part="label"><slot></slot></span>
      </span>
    `);
  }
}

addValidityApi(UICheckbox, (element) => {
  const control = (element as unknown as { _formControl: FormControl })._formControl;
  return { internals: control.internals, flush: () => control.syncNow() };
});

if (typeof customElements !== 'undefined' && !customElements.get('ui-checkbox')) {
  customElements.define('ui-checkbox', UICheckbox);
}
