import { ElementBase } from '../ElementBase';
import { FormControl, isRequired, addValidityApi, type FormValidityApi } from '../primitives/form-control';
import {
  focusRovingItem,
  getRovingFocusBoundaryIndex,
  moveRovingFocusIndex,
  resolveRovingFocusIndex,
  syncRovingTabStops
} from '../primitives/roving-focus-group';

type RadioOrientation = 'vertical' | 'horizontal';
type RadioSize = 'sm' | 'md' | 'lg';
type RadioVariant = 'default' | 'card' | 'segmented';
type RadioTone = 'brand' | 'neutral' | 'success' | 'warning' | 'danger' | 'info';

type RadioOption = {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
};

const style = `
  :host {
    display: block;
    width: 100%;
    color-scheme: light dark;

    --ui-radio-gap: 8px;
    --ui-radio-pad-y: 6px;
    --ui-radio-pad-x: 8px;
    --ui-radio-radius: var(--ui-control-radius-2, var(--ui-radius, 6px));
    --ui-radio-dot-size: 10px;
    --ui-radio-control-size: 18px;

    --ui-radio-bg: transparent;
    --ui-radio-bg-hover: var(--ui-color-fill-hover, color-mix(in srgb, currentColor 6%, transparent));
    --ui-radio-bg-selected: transparent;
    --ui-radio-border: transparent;
    /* An unselected radio is only its outline: 3:1 against the page (was about 1.9:1). */
    --ui-radio-line: var(--ui-color-field-border, color-mix(in srgb, var(--ui-color-text, #0f172a) 52%, var(--ui-color-surface, #ffffff)));
    --ui-radio-border-selected: var(--ui-color-primary, #2563eb);
    --ui-radio-text: var(--ui-color-text, #0f172a);
    --ui-radio-muted: var(--ui-color-text-secondary, #526175);
    --ui-radio-shadow: none;
    --ui-radio-ring: var(--ui-ring-color, var(--ui-color-primary, #2563eb));
  }

  .root {
    display: grid;
    gap: var(--ui-radio-gap);
  }

  :host([orientation="horizontal"]) .root {
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    align-items: stretch;
  }

  /* Plain radios sit side by side at their own width and wrap when they run out of room. A
     160px column each (right for cards) put "Standard / Express / Pick up" one per line in a
     narrow form column, though they were asked to be horizontal. */
  :host([orientation="horizontal"]:not([variant="card"]):not([variant="segmented"])) .root {
    display: flex;
    flex-wrap: wrap;
    column-gap: calc(var(--ui-radio-gap) * 2);
  }

  :host([orientation="horizontal"]:not([variant="card"]):not([variant="segmented"])) .option {
    width: auto;
  }

  .option {
    all: unset;
    box-sizing: border-box;
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 10px;
    width: 100%;
    border-radius: var(--ui-radio-radius);
    border: 1px solid var(--ui-radio-border);
    background: var(--ui-radio-bg);
    box-shadow: var(--ui-radio-shadow);
    color: var(--ui-radio-text);
    padding: var(--ui-radio-pad-y) var(--ui-radio-pad-x);
    cursor: pointer;
    transition:
      border-color 140ms ease,
      background-color 140ms ease,
      box-shadow 180ms ease,
      transform 140ms ease;
  }

  .option:hover {
    background: var(--ui-radio-bg-hover);
  }

  .option:focus-visible {
    outline: var(--ui-ring-width, 2px) solid var(--ui-radio-ring);
    outline-offset: var(--ui-ring-offset, 1px);
  }

  .option[data-checked="true"] {
    background: var(--ui-radio-bg-selected);
  }

  :host([variant="card"]) .option[data-checked="true"],
  :host([variant="segmented"]) .option[data-checked="true"] {
    border-color: var(--ui-radio-border-selected);
  }

  .option[data-disabled="true"] {
    opacity: 0.56;
    cursor: not-allowed;
    transform: none !important;
  }

  .control {
    position: relative;
    inline-size: var(--ui-radio-control-size);
    block-size: var(--ui-radio-control-size);
    border-radius: 999px;
    border: 1px solid var(--ui-radio-line);
    background: var(--ui-color-surface, #ffffff);
    display: grid;
    place-items: center;
    transition: border-color 140ms ease, background-color 140ms ease;
  }

  .dot {
    inline-size: var(--ui-radio-dot-size);
    block-size: var(--ui-radio-dot-size);
    border-radius: 999px;
    background: var(--ui-radio-border-selected);
    transform: scale(0.25);
    opacity: 0;
    transition: transform 170ms cubic-bezier(0.22, 0.9, 0.24, 1), opacity 140ms ease;
  }

  .option[data-checked="true"] .dot {
    opacity: 1;
    transform: scale(1);
  }

  .option[data-checked="true"] .control {
    border-color: var(--ui-radio-border-selected);
  }

  .option:hover .control {
    border-color: var(--ui-radio-border-selected);
  }

  .text {
    display: grid;
    gap: 2px;
    min-width: 0;
  }

  .label {
    font: 500 14px/1.35 var(--ui-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", Roboto, Helvetica, Arial, sans-serif);
    letter-spacing: 0.01em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .description {
    font: 400 13px/1.35 var(--ui-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", Roboto, Helvetica, Arial, sans-serif);
    color: var(--ui-radio-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  :host([variant="card"]) .option {
    --ui-radio-bg: var(--color-panel-solid, var(--ui-color-surface, #ffffff));
    --ui-radio-border: var(--ui-color-line-subtle, var(--ui-radio-line));
    --ui-radio-bg-selected: color-mix(in srgb, var(--ui-color-primary, #2563eb) 8%, var(--ui-color-surface, #ffffff));
    --ui-radio-pad-y: 10px;
    --ui-radio-pad-x: 12px;
    border-radius: calc(var(--ui-radio-radius) + 2px);
  }

  :host([variant="segmented"]) .option:focus-visible {
    outline-offset: -2px;
  }

  :host([variant="segmented"]) .option {
    --ui-radio-bg-selected: color-mix(in srgb, var(--ui-color-primary, #2563eb) 10%, var(--ui-color-surface, #ffffff));
    --ui-radio-pad-y: 8px;
    --ui-radio-pad-x: 12px;
  }

  :host([variant="segmented"]) .root {
    --ui-radio-border: var(--ui-color-line-subtle, var(--ui-radio-line));
    gap: 0;
    border: 1px solid var(--ui-radio-border);
    border-radius: calc(var(--ui-radio-radius) + 2px);
    overflow: hidden;
  }

  :host([variant="segmented"]) .option {
    border-radius: 0;
    border: 0;
    box-shadow: none;
    border-inline-end: 1px solid var(--ui-radio-border);
  }

  :host([variant="segmented"][orientation="horizontal"]) .option:last-child,
  :host([variant="segmented"][orientation="vertical"]) .option:last-child {
    border-inline-end: 0;
  }

  :host([variant="segmented"][orientation="vertical"]) .option {
    border-inline-end: 0;
    border-bottom: 1px solid var(--ui-radio-border);
  }

  :host([variant="segmented"][orientation="vertical"]) .option:last-child {
    border-bottom: 0;
  }

  :host([size="sm"]) {
    --ui-radio-pad-y: 4px;
    --ui-radio-pad-x: 6px;
    --ui-radio-control-size: 16px;
    --ui-radio-dot-size: 8px;
    --ui-radio-gap: 6px;
  }

  :host([size="lg"]) {
    --ui-radio-pad-y: 8px;
    --ui-radio-pad-x: 10px;
    --ui-radio-control-size: 20px;
    --ui-radio-dot-size: 11px;
    --ui-radio-gap: 10px;
  }

  :host([tone="neutral"]) { --ui-radio-border-selected: #64748b; }
  :host([tone="success"]) { --ui-radio-border-selected: #16a34a; }
  :host([tone="warning"]) { --ui-radio-border-selected: #d97706; }
  :host([tone="danger"]) { --ui-radio-border-selected: #dc2626; }
  :host([tone="info"]) { --ui-radio-border-selected: #0ea5e9; }

  :host([disabled]) .option {
    cursor: not-allowed;
  }

  :host([headless]) .root {
    display: none !important;
  }

  @media (prefers-reduced-motion: reduce) {
    .option,
    .dot {
      transition: none !important;
    }
  }

  @media (prefers-contrast: more) {
    .option,
    .control {
      border-width: 2px;
      box-shadow: none;
    }
  }

  @media (forced-colors: active) {
    .option {
      forced-color-adjust: none;
      background: Canvas;
      border-color: CanvasText;
      color: CanvasText;
      box-shadow: none;
    }

    .option[data-checked="true"] {
      border-color: Highlight;
      background: HighlightText;
      color: Highlight;
    }

    .control {
      border-color: CanvasText;
      background: Canvas;
    }

    .dot {
      background: Highlight;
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

function normalizeOrientation(raw: string | null): RadioOrientation {
  return raw === 'horizontal' ? 'horizontal' : 'vertical';
}

function normalizeSize(raw: string | null): RadioSize {
  if (raw === 'sm' || raw === 'lg') return raw;
  return 'md';
}

function normalizeVariant(raw: string | null): RadioVariant {
  if (raw === 'card' || raw === 'segmented') return raw;
  return 'default';
}

function normalizeTone(raw: string | null): RadioTone {
  if (raw === 'neutral' || raw === 'success' || raw === 'warning' || raw === 'danger' || raw === 'info') return raw;
  return 'brand';
}

export class UIRadioGroup extends ElementBase {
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
    getValue: () => this.value || null,
    getValidity: () => ({
      valueMissing: isRequired(this) && !this.value,
      message: 'Please select one of these options.'
    }),
    defaultAttribute: 'value',
    onFormDisabled: () => {
      this._disabled = this.hasAttribute('disabled') || this._formControl.disabledByForm;
      this.requestRender();
    }
  });

  static get observedAttributes() {
    return [
      'value',
      'disabled',
      'required',
      'name',
      'orientation',
      'variant',
      'size',
      'tone',
      'options',
      'headless'
    ];
  }

  private _value = '';
  private _disabled = false;
  private _required = false;
  private _orientation: RadioOrientation = 'vertical';
  private _focusIndex = -1;
  private _options: RadioOption[] = [];
  private _observer: MutationObserver | null = null;

  private readonly _onClickBound = (event: Event) => this._onClick(event);
  private readonly _onKeydownBound = (event: Event) => this._onKeydown(event as KeyboardEvent);

  constructor() {
    super();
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
    this._syncFromAttributes();
    super.connectedCallback();
    this._formControl.connect();
    this.root.addEventListener('click', this._onClickBound);
    this.root.addEventListener('keydown', this._onKeydownBound);
    if (typeof MutationObserver !== 'undefined') {
      if (!this._observer) {
        this._observer = new MutationObserver(() => {
          if (this.hasAttribute('options')) return;
          this._syncFromAttributes();
          this.requestRender();
        });
      }
      this._observer.observe(this, { childList: true, subtree: true, characterData: true });
    }
  }

  override disconnectedCallback(): void {
    this._formControl.disconnect();
    this.root.removeEventListener('click', this._onClickBound);
    this.root.removeEventListener('keydown', this._onKeydownBound);
    this._observer?.disconnect();
    super.disconnectedCallback();
  }

  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue) return;
    this._syncFromAttributes();
    if (name === 'options') {
      this.requestRender();
    } else {
      this._syncInteractiveState();
    }
    if (name === 'value') {
      this.dispatchEvent(
        new CustomEvent('valuechange', {
          detail: { value: this._value },
          bubbles: true,
          composed: true
        })
      );
    }
  }

  get value(): string {
    return this._value;
  }

  set value(next: string) {
    const normalized = String(next || '');
    if (normalized === this._value) return;
    this.setAttribute('value', normalized);
    // The form value now, not on the next microtask: `field.value = x; form.requestSubmit()` must send x.
    this._formControl.syncNow();
  }

  get disabled(): boolean {
    return this._disabled;
  }

  set disabled(next: boolean) {
    if (next) this.setAttribute('disabled', '');
    else this.removeAttribute('disabled');
  }

  private _syncFromAttributes(): void {
    this._value = this.getAttribute('value') || '';
    this._disabled = this.hasAttribute('disabled') || !!this._formControl?.disabledByForm;
    this._required = this.hasAttribute('required');
    this._orientation = normalizeOrientation(this.getAttribute('orientation'));
    this._options = this._collectOptions();

    if (this._focusIndex < 0 || this._focusIndex >= this._options.length || this._options[this._focusIndex]?.disabled) {
      const selected = this._findSelectedIndex();
      this._focusIndex = selected >= 0 ? selected : this._findFirstEnabledIndex();
    }
  }

  private _collectOptions(): RadioOption[] {
    const attr = this.getAttribute('options');
    if (attr && attr.trim()) {
      try {
        const parsed = JSON.parse(attr);
        if (Array.isArray(parsed)) {
          const mapped = parsed
            .map((entry, index) => {
              if (typeof entry === 'string') {
                return { value: entry, label: entry, disabled: false } as RadioOption;
              }
              if (entry && typeof entry === 'object') {
                const value = String((entry as any).value ?? `option-${index + 1}`);
                const label = String((entry as any).label ?? value);
                const description =
                  (entry as any).description == null ? undefined : String((entry as any).description);
                const disabled = Boolean((entry as any).disabled);
                return { value, label, description, disabled } as RadioOption;
              }
              return null;
            })
            .filter(Boolean) as RadioOption[];
          if (mapped.length) return mapped;
        }
      } catch {
        // ignore invalid options JSON and fallback to slotted declarative options
      }
    }

    const nodes = Array.from(this.children).filter(
      // ui-radio children count too: the group draws them itself, and without this the natural
      // markup (ui-radio elements inside the group) rendered an empty group.
      (node) => node instanceof HTMLElement && (node.hasAttribute('data-radio') || node.localName === 'ui-radio')
    ) as HTMLElement[];

    return nodes.map((node, index) => {
      const rawValue = node.getAttribute('data-value') || node.getAttribute('value');
      const label = (node.getAttribute('data-label') || node.textContent || '').trim();
      const value = (rawValue || label || `option-${index + 1}`).trim();
      const description = (node.getAttribute('data-description') || '').trim() || undefined;
      const disabled =
        node.hasAttribute('data-disabled') ||
        node.getAttribute('aria-disabled') === 'true' ||
        (node.localName === 'ui-radio' && node.hasAttribute('disabled'));
      return { value, label: label || value, description, disabled };
    });
  }

  private _findSelectedIndex(): number {
    const idx = this._options.findIndex((item) => item.value === this._value && !item.disabled);
    if (idx >= 0) return idx;
    if (!this._value) return this._findFirstEnabledIndex();
    return -1;
  }

  private _findFirstEnabledIndex(): number {
    return this._options.findIndex((item) => !item.disabled);
  }

  private _selectIndex(index: number, reason: 'click' | 'keyboard'): void {
    if (this._disabled) return;
    const option = this._options[index];
    if (!option || option.disabled) return;

    const changed = this._value !== option.value;
    this._focusIndex = index;

    if (changed) {
      this._value = option.value;
      if (this.getAttribute('value') !== option.value) {
        this.setAttribute('value', option.value);
      } else {
        this.requestRender();
      }

      const detail = { value: option.value, option: { ...option }, reason, name: this.getAttribute('name') || undefined };
      this.dispatchEvent(new CustomEvent('input', { detail, bubbles: true, composed: true }));
      this.dispatchEvent(new CustomEvent('change', { detail, bubbles: true, composed: true }));
    } else {
      this.requestRender();
    }

    this._focusOption(index);
  }

  private _moveSelection(step: number): void {
    const next = moveRovingFocusIndex(this._options, this._focusIndex, step > 0 ? 1 : -1, {
      wrap: true,
      fallbackIndex: resolveRovingFocusIndex(this._options, {
        activeIndex: this._focusIndex,
        selectedIndex: this._findSelectedIndex(),
        getDisabled: (item) => Boolean(item.disabled)
      }),
      getDisabled: (item) => Boolean(item.disabled)
    });
    if (next >= 0) this._selectIndex(next, 'keyboard');
  }

  private _focusOption(index: number): void {
    const next = this.root.querySelector<HTMLElement>(`.option[data-index="${index}"]`);
    focusRovingItem(next);
  }

  private _syncInteractiveState(): void {
    const root = this.root.querySelector('.root') as HTMLElement | null;
    if (!root) return;

    this.setAttribute('role', 'radiogroup');
    this.setAttribute('aria-disabled', this._disabled ? 'true' : 'false');
    this.setAttribute('aria-required', this._required ? 'true' : 'false');
    this.setAttribute('aria-orientation', this._orientation);

    const selectedIndex = this._findSelectedIndex();
    const effectiveSelected = selectedIndex >= 0 ? selectedIndex : this._findFirstEnabledIndex();
    this._focusIndex = resolveRovingFocusIndex(this._options, {
      activeIndex: this._focusIndex,
      selectedIndex: effectiveSelected,
      getDisabled: (item) => Boolean(item.disabled)
    });

    const options = this.root.querySelectorAll<HTMLElement>('.option[data-index]');
    options.forEach((option) => {
      const index = Number(option.getAttribute('data-index'));
      if (Number.isNaN(index)) return;
      const item = this._options[index];
      if (!item) return;
      const checked = index === effectiveSelected;
      const disabled = this._disabled || Boolean(item.disabled);
      const tabIndex = index === this._focusIndex ? 0 : -1;

      option.setAttribute('data-value', item.value);
      option.setAttribute('data-checked', checked ? 'true' : 'false');
      option.setAttribute('data-disabled', disabled ? 'true' : 'false');
      option.setAttribute('aria-checked', checked ? 'true' : 'false');
      option.setAttribute('aria-disabled', disabled ? 'true' : 'false');
      option.setAttribute('tabindex', String(tabIndex));
    });
    const optionEls = Array.from(options);
    syncRovingTabStops(optionEls, optionEls[this._focusIndex] || null, { activeAttribute: null });
  }

  private _onClick(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const option = target.closest('.option') as HTMLElement | null;
    if (!option) return;
    const idx = Number(option.getAttribute('data-index'));
    if (Number.isNaN(idx)) return;
    this._selectIndex(idx, 'click');
  }

  private _onKeydown(event: KeyboardEvent): void {
    if (this._disabled) return;

    const key = event.key;
    const isHorizontal = this._orientation === 'horizontal';

    if ((key === 'ArrowRight' && isHorizontal) || key === 'ArrowDown') {
      event.preventDefault();
      this._moveSelection(1);
      return;
    }

    if ((key === 'ArrowLeft' && isHorizontal) || key === 'ArrowUp') {
      event.preventDefault();
      this._moveSelection(-1);
      return;
    }

    if (key === 'Home') {
      event.preventDefault();
      const first = getRovingFocusBoundaryIndex(this._options, 'first', (item) => Boolean(item.disabled));
      if (first >= 0) this._selectIndex(first, 'keyboard');
      return;
    }

    if (key === 'End') {
      event.preventDefault();
      const last = getRovingFocusBoundaryIndex(this._options, 'last', (item) => Boolean(item.disabled));
      if (last >= 0) this._selectIndex(last, 'keyboard');
      return;
    }

    if (key === ' ' || key === 'Enter') {
      event.preventDefault();
      const idx = this._focusIndex >= 0 ? this._focusIndex : this._findSelectedIndex();
      if (idx >= 0) this._selectIndex(idx, 'keyboard');
    }
  }

  // The host is not focusable itself, so focus() goes to the option Tab would reach (the checked one, else
  // the first), as code that moves focus to the first field with an error expects.
  override focus(options?: FocusOptions): void {
    const target = this.root.querySelector<HTMLElement>('.option[tabindex="0"]');
    if (target) target.focus(options);
    else super.focus(options);
  }

  protected render(): void {
    const size = normalizeSize(this.getAttribute('size'));
    const variant = normalizeVariant(this.getAttribute('variant'));
    const tone = normalizeTone(this.getAttribute('tone'));
    const orientation = normalizeOrientation(this.getAttribute('orientation'));

    this.setAttribute('role', 'radiogroup');
    this.setAttribute('aria-disabled', this._disabled ? 'true' : 'false');
    this.setAttribute('aria-required', this._required ? 'true' : 'false');
    this.setAttribute('aria-orientation', orientation);

    const selectedIndex = this._findSelectedIndex();
    const effectiveSelected = selectedIndex >= 0 ? selectedIndex : this._findFirstEnabledIndex();

    if (this._focusIndex < 0 || this._focusIndex >= this._options.length || this._options[this._focusIndex]?.disabled) {
      this._focusIndex = effectiveSelected;
    }

    this.setContent(`
      <style>${style}</style>
      <div class="root" part="root" data-size="${size}" data-variant="${variant}" data-tone="${tone}">
        ${this._options
          .map((item, index) => {
            const checked = index === effectiveSelected;
            const disabled = this._disabled || Boolean(item.disabled);
            const tabIndex = index === this._focusIndex ? 0 : -1;
            return `
              <button
                type="button"
                class="option"
                part="option"
                role="radio"
                data-index="${index}"
                data-value="${escapeHtml(item.value)}"
                data-checked="${checked ? 'true' : 'false'}"
                data-disabled="${disabled ? 'true' : 'false'}"
                aria-checked="${checked ? 'true' : 'false'}"
                aria-disabled="${disabled ? 'true' : 'false'}"
                tabindex="${tabIndex}"
              >
                <span class="control" part="control"><span class="dot" part="dot"></span></span>
                <span class="text" part="text">
                  <span class="label" part="label">${escapeHtml(item.label)}</span>
                  ${item.description ? `<span class="description" part="description">${escapeHtml(item.description)}</span>` : ''}
                </span>
              </button>
            `;
          })
          .join('')}
      </div>
    `);
  }

  protected override shouldRenderOnAttributeChange(
    name: string,
    _oldValue: string | null,
    _newValue: string | null
  ): boolean {
    return name === 'options';
  }
}

addValidityApi(UIRadioGroup, (element) => {
  const control = (element as unknown as { _formControl: FormControl })._formControl;
  return { internals: control.internals, flush: () => control.syncNow() };
});

if (typeof customElements !== 'undefined' && !customElements.get('ui-radio-group')) {
  customElements.define('ui-radio-group', UIRadioGroup);
}
