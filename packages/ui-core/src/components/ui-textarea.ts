import { ElementBase } from '../ElementBase';
import { fieldVariantCss } from '../primitives/field-variants';
import { numberAttribute } from '../primitives/number-attribute';
import { FormControl, addValidityApi, type FormValidityApi } from '../primitives/form-control';
import { syncControlName, syncControlDescription } from '../primitives/control-name';

const CLEAR_ICON = `
  <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
    <path d="m6 6 8 8M14 6l-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  </svg>
`;

const style = `
  :host {
    --ui-textarea-bg: var(--base-input-bg, var(--color-panel-solid, var(--ui-color-surface, #ffffff)));
    --ui-textarea-text: var(--ui-color-text, #0f172a);
    --ui-textarea-muted: var(--ui-color-muted, #526175);
    --ui-textarea-border: var(--ui-color-field-border, color-mix(in srgb, var(--ui-color-text, #0f172a) 52%, var(--ui-color-surface, #ffffff)));
    --ui-textarea-focus: var(--ui-color-focus-ring, #2563eb);
    --ui-textarea-accent: var(--ui-color-primary, #2563eb);
    --ui-textarea-danger: var(--ui-color-danger-text, var(--ui-color-danger, #dc2626));
    --ui-textarea-success: var(--ui-color-success-text, var(--ui-color-success, #15803d));
    --ui-textarea-radius: var(--ui-control-radius-2, var(--ui-radius, 6px));
    --ui-textarea-padding-x: calc(var(--ui-control-padding-inline-2, 12px) - 1px);
    --ui-textarea-padding-y: 6px;
    --ui-textarea-font-size: var(--ui-control-font-size-2, 14px);
    --ui-textarea-min-height: 110px;
    --ui-textarea-shadow: none;

    color-scheme: light dark;
    display: inline-grid;
    ${/* --ui-width, like Select and the date pickers, so a form can make every field the same width. */ ''}
    inline-size: min(100%, var(--ui-width, 520px));
    min-inline-size: 0;
    font-family: var(--ui-font-family, "Inter", "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  }

  .shell {
    min-inline-size: 0;
    display: grid;
    gap: 7px;
    color: var(--ui-textarea-text);
  }

  .meta {
    min-inline-size: 0;
    display: grid;
    gap: 3px;
  }

  .meta[hidden] {
    display: none;
  }

  .label {
    font-size: 13px;
    font-weight: 600;
    line-height: 1.35;
    color: var(--ui-textarea-text);
  }

  ${/* description-position="below": the hint goes under the field (DOM order, and so what a
     screen reader reads, stays label, description, field). */ ''}
  :host([description-position="below"]) .meta:not([hidden]) {
    display: contents;
  }

  :host([description-position="below"]) .label {
    order: 0;
  }

  :host([description-position="below"]) .field {
    order: 1;
  }

  :host([description-position="below"]) .description {
    order: 2;
  }

  :host([description-position="below"]) .footer {
    order: 3;
  }

  .description {
    font-size: 12px;
    line-height: 1.3;
    color: var(--ui-textarea-muted);
  }

  .field {
    min-inline-size: 0;
    position: relative;
    border: 1px solid var(--ui-textarea-border);
    border-radius: var(--ui-textarea-radius);
    background: var(--ui-textarea-bg);
    box-shadow: var(--ui-textarea-shadow);
    transition:
      border-color 160ms ease,
      box-shadow 160ms ease,
      background-color 160ms ease;
  }

  .field:focus-within {
    border-color: var(--ui-ring-color, var(--ui-textarea-focus));
    outline: var(--ui-ring-width, 2px) solid var(--ui-ring-color, var(--ui-textarea-focus));
    outline-offset: -1px;
    box-shadow: var(--ui-textarea-shadow);
  }

  .field:hover:not(:focus-within) {
    border-color: var(--ui-color-field-border-hover, var(--ui-textarea-border));
  }

  textarea {
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: var(--ui-textarea-min-height);
    border: 0;
    background: transparent;
    color: var(--ui-textarea-text);
    resize: vertical;
    outline: none;
    font: 500 var(--ui-textarea-font-size)/1.45 var(--ui-font-family, "Inter", "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    padding: var(--ui-textarea-padding-y) var(--ui-textarea-padding-x);
    border-radius: inherit;
  }

  textarea::placeholder {
    color: var(--ui-color-placeholder, color-mix(in srgb, var(--ui-textarea-muted) 90%, transparent));
  }

  textarea[readonly] {
    cursor: default;
  }

  textarea[disabled] {
    cursor: not-allowed;
  }

  .clear-btn {
    position: absolute;
    inset-inline-end: 8px;
    inset-block-start: 8px;
    inline-size: 26px;
    block-size: 26px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ui-textarea-muted);
    cursor: pointer;
    display: inline-grid;
    place-items: center;
    transition: background-color 140ms ease, color 140ms ease;
  }

  .clear-btn svg {
    inline-size: 14px;
    block-size: 14px;
    pointer-events: none;
  }

  .clear-btn:hover {
    background: color-mix(in srgb, var(--ui-textarea-text) 10%, transparent);
    color: var(--ui-textarea-text);
  }

  .clear-btn:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--ui-textarea-focus) 74%, transparent);
    outline-offset: 1px;
  }

  .clear-btn[hidden] {
    display: none;
  }

  .footer {
    min-inline-size: 0;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
    font-size: 12px;
  }

  .error {
    color: var(--ui-textarea-danger);
    line-height: 1.35;
  }

  .error:empty {
    display: none;
  }

  .count {
    color: var(--ui-textarea-muted);
    white-space: nowrap;
  }

  .count[hidden] {
    display: none;
  }

  :host([size="sm"]),
  :host([size="1"]) {
    --ui-textarea-padding-x: calc(var(--ui-control-padding-inline-1, 8px) - 1px);
    --ui-textarea-padding-y: 4px;
    --ui-textarea-min-height: 84px;
    --ui-textarea-font-size: var(--ui-control-font-size-1, 12px);
    --ui-textarea-radius: var(--ui-control-radius-1, var(--ui-radius, 6px));
  }

  :host([size="lg"]),
  :host([size="3"]) {
    --ui-textarea-padding-x: calc(var(--ui-control-padding-inline-3, 16px) - 1px);
    --ui-textarea-padding-y: 8px;
    --ui-textarea-min-height: 140px;
    --ui-textarea-font-size: var(--ui-control-font-size-3, 16px);
    --ui-textarea-radius: var(--ui-control-radius-3, var(--ui-radius, 6px));
  }

  :host([density="compact"]) {
    --ui-textarea-padding-y: 7px;
  }

  :host([density="comfortable"]) {
    --ui-textarea-padding-y: 13px;
  }

  :host([variant="surface"]) {
    --ui-textarea-bg: color-mix(in srgb, var(--ui-color-surface-alt, #f8fafc) 82%, var(--ui-color-surface, #ffffff));
  }

  :host([variant="ghost"]) .field {
    box-shadow: none;
    background: transparent;
  }

  :host([variant="contrast"]) {
    --ui-textarea-bg: #0f172a;
    --ui-textarea-text: #e2e8f0;
    --ui-textarea-muted: #93a4bd;
    --ui-textarea-border: #334155;
    --ui-textarea-accent: var(--ui-color-accent-on-dark, #93c5fd);
    --ui-textarea-focus: var(--ui-color-accent-on-dark, #93c5fd);
    --ui-textarea-shadow:
      0 12px 32px rgba(2, 6, 23, 0.46),
      0 24px 56px rgba(2, 6, 23, 0.42);
  }

  :host([tone="success"]) {
    --ui-textarea-accent: var(--ui-color-success, #15803d);
  }

  :host([tone="warning"]) {
    --ui-textarea-accent: var(--ui-color-warning, #b45309);
  }

  :host([tone="danger"]) {
    --ui-textarea-accent: var(--ui-color-danger, #dc2626);
  }

  :host([validation="error"]) .field {
    border-color: color-mix(in srgb, var(--ui-textarea-danger) 74%, transparent);
    box-shadow: 0 0 0 1px var(--ui-textarea-danger);
  }

  :host([validation="success"]) .field {
    border-color: color-mix(in srgb, var(--ui-textarea-success) 66%, transparent);
  }

  :host([radius="none"]) {
    --ui-textarea-radius: 0;
  }

  :host([radius="large"]) {
    --ui-textarea-radius: 16px;
  }

  :host([radius="full"]) {
    --ui-textarea-radius: 24px;
  }

  ${fieldVariantCss({
    box: '.field',
    line: (color) => `--ui-textarea-border: ${color};`,
    text: 'var(--ui-textarea-text)',
    accent: 'var(--ui-textarea-accent)',
    danger: 'var(--ui-textarea-danger)',
    focus: 'var(--ui-textarea-focus)',
    invalidHost: ['[validation="error"]'],
    padding: '--ui-textarea-padding-x',
    pillRadius: '24px'
  })}

  ${/* Disabled fades like ui-input; the grey fill now marks read-only only. */ ''}
  :host([disabled]) .field {
    opacity: 0.64;
  }

  :host([readonly]) .field {
    background: color-mix(in srgb, var(--ui-textarea-bg) 78%, #94a3b8 22%);
  }

  :host([headless]) .meta,
  :host([headless]) .footer {
    display: none;
  }

  :host([headless]) .field {
    border: 0;
    box-shadow: none;
    background: transparent;
  }

  @media (prefers-reduced-motion: reduce) {
    .field,
    .clear-btn {
      transition: none !important;
    }
  }

  @media (prefers-contrast: more) {
    .field {
      border-width: 2px;
      box-shadow: none;
    }
  }

  @media (forced-colors: active) {
    :host {
      --ui-textarea-bg: Canvas;
      --ui-textarea-text: CanvasText;
      --ui-textarea-muted: CanvasText;
      --ui-textarea-border: CanvasText;
      --ui-textarea-focus: Highlight;
      --ui-textarea-accent: Highlight;
      --ui-textarea-danger: Highlight;
      --ui-textarea-success: Highlight;
      --ui-textarea-shadow: none;
    }

    .clear-btn {
      color: CanvasText;
    }
  }
`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const parseNumber = numberAttribute;

// The native minLength/maxLength setters throw on negatives and wrap anything above 2^31 - 1
// into one, so only values the control can really hold are forwarded.
const MAX_TEXT_LENGTH = 2147483647;

function parseLength(raw: string | null): number | null {
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > MAX_TEXT_LENGTH) return null;
  return Math.trunc(value);
}

export class UITextarea extends ElementBase {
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
    getValue: () => this.value,
    getValidity: () => ({ control: this._textarea }),
    defaultAttribute: 'value',
    onFormDisabled: (disabled) => {
      if (this._textarea) this._textarea.disabled = disabled || this.hasAttribute('disabled');
    }
  });

  static get observedAttributes() {
    return [
      'value',
      'placeholder',
      'disabled',
      'clearable',
      'size',
      'validation',
      'debounce',
      'maxlength',
      'minlength',
      'rows',
      'readonly',
      'autofocus',
      'resize',
      'name',
      'required',
      'variant',
      'color',
      'radius',
      'shape',
      'label',
      'aria-label',
      'aria-description',
      'aria-describedby',
      'description',
      'autosize',
      'max-rows',
      'show-count',
      'counter',
      'density',
      'tone',
      'headless',
      'data-error'
    ];
  }

  private _uid = `ui-textarea-${Math.random().toString(36).slice(2, 9)}`;
  private _textarea: HTMLTextAreaElement | null = null;
  private _clearBtn: HTMLButtonElement | null = null;
  private _countEl: HTMLElement | null = null;
  private _debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private _formUnregister: (() => void) | null = null;

  constructor() {
    super();
    this._onInput = this._onInput.bind(this);
    this._onChange = this._onChange.bind(this);
    this._onClear = this._onClear.bind(this);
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

  override connectedCallback(): void {
    super.connectedCallback();
    this._formControl.connect();
    this._tryRegisterWithForm();
  }

  override disconnectedCallback(): void {
    this._formControl.disconnect();
    this._detachListeners();

    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer);
      this._debounceTimer = null;
    }

    if (this._formUnregister) {
      this._formUnregister();
      this._formUnregister = null;
    }

    super.disconnectedCallback();
  }

  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue) return;

    if (name === 'name') {
      this._tryRegisterWithForm();
    }

    if (name === 'value' && this._textarea) {
      const next = newValue || '';
      if (this._textarea.value !== next) {
        this._textarea.value = next;
      }
      this._syncDynamicUi();
      this._applyAutosize();
      return;
    }

    // A label, hint or error that changes (an error shown or cleared as the user types) is updated in
    // place: re-rendering replaced the <textarea>, so the field lost focus mid-edit.
    if (name === 'label' || name === 'description' || name === 'data-error') {
      const slot = this.root.querySelector(`slot[name="${name === 'data-error' ? 'error' : name}"]`);
      if (slot) {
        slot.textContent = newValue || '';
        // The label and hint row is rendered hidden when there was neither, so show it once one arrives.
        const meta = this.root.querySelector<HTMLElement>('.meta');
        if (meta) {
          meta.hidden = !(
            this.getAttribute('label') ||
            this.getAttribute('description') ||
            this.querySelector('[slot="label"]') ||
            this.querySelector('[slot="description"]')
          );
        }
        this._syncControlAttrs();
        return;
      }
    }

    const liveAttrs = new Set([
      'placeholder',
      'disabled',
      'maxlength',
      'minlength',
      'rows',
      'readonly',
      'required',
      'resize',
      'name',
      'validation',
      'show-count',
      'counter',
      'clearable',
      'autosize',
      'max-rows',
      'variant',
      'size',
      'density',
      'tone',
      'headless',
      'color',
      'radius',
      'shape',
      'autofocus',
      'aria-label',
      'aria-description',
      'aria-describedby'
    ]);

    if (liveAttrs.has(name)) {
      this._syncControlAttrs();
      this._syncDynamicUi();
      this._applyAutosize();

      if (name === 'autofocus' && this.hasAttribute('autofocus')) {
        queueMicrotask(() => {
          this._textarea?.focus();
        });
      }
      return;
    }

    if (this.isConnected) this.requestRender();
  }

  get value(): string {
    return this.getAttribute('value') || '';
  }

  set value(next: string) {
    this.setAttribute('value', next || '');
    // The form value now, not on the next microtask: `field.value = x; form.requestSubmit()` must send x.
    this._formControl.syncNow();
  }

  private _tryRegisterWithForm(): void {
    try {
      const form = this.closest?.('ui-form') as any;
      const name = this.getAttribute('name');

      if (!form || typeof form.registerField !== 'function' || !name) return;

      this._formUnregister = form.registerField(name, {
        name,
        getValue: () => this.value,
        setValue: (next: string) => {
          this.value = next;
        },
        validate: async () => {
          if (!this._textarea) return { valid: true };
          const valid = this._textarea.checkValidity();
          return { valid, message: this._textarea.validationMessage || undefined };
        },
        setError: (message?: string) => {
          if (message) {
            this.setAttribute('validation', 'error');
            this.setAttribute('data-error', message);
          } else {
            this.removeAttribute('validation');
            this.removeAttribute('data-error');
          }
        }
      });
    } catch {
      // no-op
    }
  }

  private _detachListeners(): void {
    if (this._textarea) {
      this._textarea.removeEventListener('input', this._onInput);
      this._textarea.removeEventListener('change', this._onChange);
    }

    if (this._clearBtn) {
      this._clearBtn.removeEventListener('click', this._onClear);
    }

    this._clearBtn = null;
  }

  private _syncControlAttrs(): void {
    if (!this._textarea) return;

    const placeholder = this.getAttribute('placeholder') || '';
    const maxLength = parseLength(this.getAttribute('maxlength'));
    const minLength = parseLength(this.getAttribute('minlength'));
    const rows = parseNumber(this.getAttribute('rows'), 4);
    const disabled = this.hasAttribute('disabled');
    const readOnly = this.hasAttribute('readonly');
    const required = this.hasAttribute('required');
    const name = this.getAttribute('name') || '';
    const resize = this.getAttribute('resize') || 'vertical';
    const validation = this.getAttribute('validation');
    const color = this.getAttribute('color');
    const radius = this.getAttribute('radius');

    this._textarea.placeholder = placeholder;
    this._textarea.disabled = disabled || this._formControl.disabledByForm;
    this._textarea.readOnly = readOnly;
    this._textarea.required = required;
    this._textarea.rows = Math.max(1, rows);
    this._textarea.name = name;
    this._textarea.style.resize = resize;

    if (maxLength !== null) {
      this._textarea.maxLength = maxLength;
    } else {
      this._textarea.removeAttribute('maxlength');
    }

    if (minLength !== null) {
      this._textarea.minLength = minLength;
    } else {
      this._textarea.removeAttribute('minlength');
    }

    if (validation === 'error') {
      this._textarea.setAttribute('aria-invalid', 'true');
    } else {
      this._textarea.removeAttribute('aria-invalid');
    }

    if (color) this.style.setProperty('--ui-textarea-accent', color);
    else this.style.removeProperty('--ui-textarea-accent');

    if (radius && radius !== 'none' && radius !== 'large' && radius !== 'full') {
      this.style.setProperty('--ui-textarea-radius', radius);
    } else {
      this.style.removeProperty('--ui-textarea-radius');
    }

    const describedBy: string[] = [];
    const hasDescription = !!(this.getAttribute('description') || this.querySelector('[slot="description"]'));
    const hasError = !!(this.getAttribute('data-error') || this.querySelector('[slot="error"]'));

    if (hasDescription) describedBy.push(`${this._uid}-description`);
    if (hasError) describedBy.push(`${this._uid}-error`);
    if (this._showsCount() || parseLength(this.getAttribute('maxlength')) !== null) describedBy.push(`${this._uid}-count`);

    const hasLabel = !!(this.getAttribute('label') || this.querySelector('[slot="label"]'));
    syncControlName(this._textarea, this, hasLabel ? `${this._uid}-label` : null);

    syncControlDescription(this._textarea, this, this._uid, describedBy);
  }

  private _syncDynamicUi(): void {
    const value = this._textarea?.value || this.getAttribute('value') || '';
    const maxLength = parseLength(this.getAttribute('maxlength'));
    const clearable = this.hasAttribute('clearable');

    if (this._clearBtn) {
      if (clearable && value && !this.hasAttribute('disabled') && !this.hasAttribute('readonly')) {
        this._clearBtn.removeAttribute('hidden');
      } else {
        this._clearBtn.setAttribute('hidden', '');
      }
    }

    if (this._countEl) {
      const shouldShow = this._showsCount() || maxLength !== null;
      if (!shouldShow) {
        this._countEl.setAttribute('hidden', '');
      } else {
        this._countEl.removeAttribute('hidden');
        if (maxLength !== null) {
          this._countEl.textContent = `${value.length} / ${maxLength}`;
        } else {
          this._countEl.textContent = `${value.length}`;
        }
      }
    }
  }

  private _applyAutosize(): void {
    if (!this._textarea) return;
    if (!this.hasAttribute('autosize')) {
      this._textarea.style.height = '';
      this._textarea.style.overflowY = '';
      return;
    }

    this._textarea.style.height = 'auto';
    const nextHeight = this._textarea.scrollHeight;

    const maxRows = parseNumber(this.getAttribute('max-rows'), 0);
    if (maxRows > 0) {
      const computed = getComputedStyle(this._textarea);
      const lineHeight = parseFloat(computed.lineHeight || '20') || 20;
      const borderTop = parseFloat(computed.borderTopWidth || '0') || 0;
      const borderBottom = parseFloat(computed.borderBottomWidth || '0') || 0;
      const paddingTop = parseFloat(computed.paddingTop || '0') || 0;
      const paddingBottom = parseFloat(computed.paddingBottom || '0') || 0;
      const maxHeight = (lineHeight * maxRows) + borderTop + borderBottom + paddingTop + paddingBottom;

      this._textarea.style.height = `${Math.min(nextHeight, maxHeight)}px`;
      this._textarea.style.overflowY = nextHeight > maxHeight ? 'auto' : 'hidden';
      return;
    }

    this._textarea.style.height = `${nextHeight}px`;
    this._textarea.style.overflowY = 'hidden';
  }

  private _emit(name: string, value: string): void {
    this.dispatchEvent(
      new CustomEvent(name, {
        detail: {
          value,
          length: value.length,
          name: this.getAttribute('name') || ''
        },
        bubbles: true,
        composed: true
      })
    );
  }

  private _onInput(event: Event): void {
    const next = (event.target as HTMLTextAreaElement).value;
    if (this.getAttribute('value') !== next) {
      this.setAttribute('value', next);
    }

    this._syncDynamicUi();
    this._applyAutosize();
    this._emit('input', next);

    const debounce = parseNumber(this.getAttribute('debounce'), 0);
    if (debounce > 0) {
      if (this._debounceTimer) clearTimeout(this._debounceTimer);
      this._debounceTimer = setTimeout(() => {
        this._emit('debounced-input', next);
        this._debounceTimer = null;
      }, debounce);
    } else {
      this._emit('debounced-input', next);
    }
  }

  private _onChange(event: Event): void {
    const next = (event.target as HTMLTextAreaElement).value;
    this._emit('change', next);
  }

  private _onClear(event: Event): void {
    event.preventDefault();
    if (this.hasAttribute('disabled') || this.hasAttribute('readonly')) return;

    this.value = '';
    if (this._textarea) {
      this._textarea.value = '';
      this._textarea.focus();
    }

    this._syncDynamicUi();
    this._applyAutosize();
    this._emit('input', '');
    this._emit('change', '');
    this.dispatchEvent(new CustomEvent('clear', { bubbles: true, composed: true }));
  }

  /** `counter` (as on ui-input) or `show-count` shows the character count. */
  private _showsCount(): boolean {
    return this.hasAttribute('show-count') || this.hasAttribute('counter');
  }

  // The host is not focusable itself, so focus() goes to its textarea, as code that
  // moves focus to the first field with an error expects.
  override focus(options?: FocusOptions): void {
    const target = this._textarea;
    if (target) target.focus(options);
    else super.focus(options);
  }

  protected override render(): void {
    const value = this.getAttribute('value') || '';
    const label = this.getAttribute('label') || '';
    const description = this.getAttribute('description') || '';
    const errorText = this.getAttribute('data-error') || '';
    const hasMeta = !!(label || description || this.querySelector('[slot="label"]') || this.querySelector('[slot="description"]'));

    const clearable = this.hasAttribute('clearable');
    const clearVisible = clearable && !!value && !this.hasAttribute('disabled') && !this.hasAttribute('readonly');

    this.setContent(`
      <style>${style}</style>
      <div class="shell" part="shell">
        <div class="meta" part="meta" ${hasMeta ? '' : 'hidden'}>
          <label id="${this._uid}-label" class="label" part="label"><slot name="label">${escapeHtml(label)}</slot></label>
          <div id="${this._uid}-description" class="description" part="description"><slot name="description">${escapeHtml(description)}</slot></div>
        </div>

        <div class="field" part="field">
          <textarea part="textarea"></textarea>
          <button type="button" part="clear" class="clear-btn" aria-label="Clear text" ${clearVisible ? '' : 'hidden'}>${CLEAR_ICON}</button>
        </div>

        <div class="footer" part="footer">
          <div id="${this._uid}-error" class="error" part="error"><slot name="error">${escapeHtml(errorText)}</slot></div>
          <div id="${this._uid}-count" class="count" part="count" hidden></div>
        </div>
      </div>
    `);

    this._detachListeners();

    this._textarea = this.root.querySelector('textarea') as HTMLTextAreaElement | null;
    this._clearBtn = this.root.querySelector('.clear-btn') as HTMLButtonElement | null;
    this._countEl = this.root.querySelector('.count') as HTMLElement | null;

    if (!this._textarea) return;

    this._textarea.value = value;
    this._syncControlAttrs();
    this._syncDynamicUi();
    this._applyAutosize();

    this._textarea.addEventListener('input', this._onInput);
    this._textarea.addEventListener('change', this._onChange);
    this._clearBtn?.addEventListener('click', this._onClear);

    if (this.hasAttribute('autofocus')) {
      queueMicrotask(() => {
        this._textarea?.focus();
      });
    }
  }

  protected override shouldRenderOnAttributeChange(
    name: string,
    _oldValue: string | null,
    _newValue: string | null
  ): boolean {
    return name === 'label' || name === 'description' || name === 'data-error';
  }
}

addValidityApi(UITextarea, (element) => {
  const control = (element as unknown as { _formControl: FormControl })._formControl;
  return { internals: control.internals, flush: () => control.syncNow() };
});

if (typeof customElements !== 'undefined' && !customElements.get('ui-textarea')) {
  customElements.define('ui-textarea', UITextarea);
}
