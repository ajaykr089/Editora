import { ElementBase } from '../ElementBase';
import { FormControl, addValidityApi, type FormValidityApi } from '../primitives/form-control';

type SliderMark = { value: number; label?: string };

// Thumb rules name one engine's pseudo-element each: a selector list naming both is invalid in every
// browser, which drops the whole rule.
const style = `
  :host {
    --ui-slider-width: min(340px, 100%);
    --ui-slider-track-size: 4px;
    --ui-slider-track-radius: 999px;
    --ui-slider-thumb-size: 16px;
    --ui-slider-bg: transparent;
    --ui-slider-text: var(--ui-color-text, #0f172a);
    --ui-slider-muted: var(--ui-color-muted, #526175);
    /* The unfilled track shows the range: 3:1 against the page (was about 1.3:1). */
    --ui-slider-track: var(--ui-color-field-border, color-mix(in srgb, var(--ui-color-text, #0f172a) 52%, var(--ui-color-surface, #ffffff)));
    --ui-slider-fill: var(--ui-color-primary, #2563eb);
    --ui-slider-focus: var(--ui-color-focus-ring, #2563eb);
    --ui-slider-shadow:
      none;
    --ui-slider-thumb-shadow: 0 1px 3px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(0, 0, 0, 0.06);
    --ui-slider-thumb-ring: 0 0 0 2px var(--ui-color-background, #ffffff), 0 0 0 4px var(--ui-ring-color, var(--ui-slider-focus));
    --ui-slider-padding: 0px;
    --ui-slider-radius: 0px;
    --ui-slider-label-size: 13px;
    --ui-slider-value-size: 12px;
    --ui-slider-indicator-size: 10px;
    --ui-slider-indicator-duration: 1.6s;
    --ui-slider-indicator-glow: color-mix(in srgb, var(--ui-slider-fill) 24%, transparent);
    color-scheme: light dark;
    display: inline-grid;
    inline-size: var(--ui-slider-width);
    min-inline-size: min(220px, 100%);
    box-sizing: border-box;
    font-family: var(--ui-font-family, "Inter", "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  }

  .shell {
    min-inline-size: 0;
    display: grid;
    gap: 8px;
    color: var(--ui-slider-text);
    background: var(--ui-slider-bg);
    border: 0;
    border-radius: var(--ui-slider-radius);
    box-shadow: var(--ui-slider-shadow);
    padding: var(--ui-slider-padding);
  }

  .meta {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
  }

  .meta[hidden],
  .description[hidden],
  .label[hidden],
  .value[hidden],
  .marks[hidden] {
    display: none;
  }

  .label {
    font-size: var(--ui-slider-label-size);
    font-weight: 600;
    letter-spacing: 0.01em;
  }

  .description {
    margin: 0;
    font-size: 12px;
    line-height: 1.4;
    color: var(--ui-slider-muted);
  }

  .value {
    color: var(--ui-slider-muted);
    font-size: var(--ui-slider-value-size);
    line-height: 1.25;
    white-space: nowrap;
  }

  .control {
    min-inline-size: 0;
    display: grid;
    gap: 8px;
    align-items: center;
  }

  .track-wrap {
    position: relative;
    min-inline-size: 0;
    block-size: max(var(--ui-slider-thumb-size), 24px);
    display: grid;
    align-items: center;
  }

  .track {
    block-size: var(--ui-slider-track-size);
    border-radius: var(--ui-slider-track-radius);
    background: var(--ui-slider-track);
  }

  .range-fill {
    position: absolute;
    left: var(--ui-slider-start, 0%);
    right: calc(100% - var(--ui-slider-end, 0%));
    block-size: var(--ui-slider-track-size);
    border-radius: var(--ui-slider-track-radius);
    background: var(--ui-slider-fill);
    pointer-events: none;
  }

  .track-indicator {
    display: none;
    position: absolute;
    top: 50%;
    left: var(--ui-slider-end, 0%);
    inline-size: var(--ui-slider-indicator-size);
    block-size: var(--ui-slider-indicator-size);
    border-radius: 999px;
    background: color-mix(in srgb, var(--ui-slider-fill) 92%, #ffffff 8%);
    transform: translate(-50%, -50%);
    box-shadow:
      0 0 0 3px var(--ui-slider-indicator-glow),
      0 2px 10px color-mix(in srgb, var(--ui-slider-fill) 34%, transparent);
    pointer-events: none;
    z-index: 2;
  }

  .track-indicator.start {
    left: var(--ui-slider-start, 0%);
  }

  .track-indicator::after {
    content: "";
    position: absolute;
    inset: -5px;
    border-radius: inherit;
    border: 1px solid color-mix(in srgb, var(--ui-slider-fill) 54%, transparent);
    opacity: 0.4;
    animation: ui-slider-indicator-pulse var(--ui-slider-indicator-duration) ease-out infinite;
  }

  .inputs {
    position: absolute;
    inset: 0;
  }

  input[type="range"] {
    appearance: none;
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    margin: 0;
    background: transparent;
    pointer-events: auto;
    outline: none;
  }

  :host([range]) input[type="range"] {
    pointer-events: none;
  }

  :host([range]) .track-wrap {
    cursor: pointer;
    touch-action: pan-y;
  }

  :host([range][orientation="vertical"]) .track-wrap {
    touch-action: pan-x;
  }

  :host([range][disabled]) .track-wrap {
    cursor: default;
  }

  input[type="range"]::-webkit-slider-runnable-track {
    appearance: none;
    background: transparent;
    block-size: var(--ui-slider-track-size);
  }

  input[type="range"]::-moz-range-track {
    background: transparent;
    block-size: var(--ui-slider-track-size);
    border: none;
  }

  input[type="range"]::-webkit-slider-thumb {
    appearance: none;
    inline-size: var(--ui-slider-thumb-size);
    block-size: var(--ui-slider-thumb-size);
    border-radius: 50%;
    border: 0;
    background: #ffffff;
    box-shadow: var(--ui-slider-thumb-shadow);
    margin-top: calc((var(--ui-slider-track-size) - var(--ui-slider-thumb-size)) / 2);
    cursor: pointer;
    transition: transform 140ms ease, box-shadow 140ms ease, background-color 140ms ease;
  }

  input[type="range"]::-moz-range-thumb {
    inline-size: var(--ui-slider-thumb-size);
    block-size: var(--ui-slider-thumb-size);
    border-radius: 50%;
    border: 0;
    background: #ffffff;
    box-shadow: var(--ui-slider-thumb-shadow);
    cursor: pointer;
    transition: transform 140ms ease, box-shadow 140ms ease, background-color 140ms ease;
  }

  input[type="range"]:focus-visible::-webkit-slider-thumb {
    box-shadow: var(--ui-slider-thumb-shadow), var(--ui-slider-thumb-ring);
  }

  input[type="range"]:focus-visible::-moz-range-thumb {
    box-shadow: var(--ui-slider-thumb-shadow), var(--ui-slider-thumb-ring);
  }

  input[type="range"]:active::-webkit-slider-thumb {
    transform: scale(1.06);
  }

  input[type="range"]:active::-moz-range-thumb {
    transform: scale(1.06);
  }

  .marks {
    position: absolute;
    left: 0;
    right: 0;
    top: calc(100% + 6px);
    display: block;
    pointer-events: none;
  }

  .mark {
    position: absolute;
    transform: translateX(-50%);
    display: grid;
    justify-items: center;
    gap: 4px;
  }

  .mark::before {
    content: "";
    inline-size: 1px;
    block-size: 8px;
    background: color-mix(in srgb, var(--ui-slider-track) 84%, var(--ui-slider-text));
  }

  .mark-label {
    font-size: 10px;
    color: var(--ui-slider-muted);
    white-space: nowrap;
  }

  /* Tick + gap + label */
  .shell[data-has-marks="true"] .control {
    padding-bottom: 30px;
  }

  :host([disabled]) .shell {
    opacity: 0.62;
    box-shadow: none;
  }

  :host([disabled]) input[type="range"] {
    pointer-events: none;
  }

  :host([disabled]) .track-indicator::after {
    animation: none !important;
  }

  :host([size="sm"]) {
    --ui-slider-track-size: 4px;
    --ui-slider-thumb-size: 14px;
    --ui-slider-padding: 8px;
    --ui-slider-radius: 12px;
  }

  :host([size="lg"]) {
    --ui-slider-track-size: 8px;
    --ui-slider-thumb-size: 22px;
    --ui-slider-padding: 12px;
    --ui-slider-radius: 16px;
  }

  :host([variant="soft"]) {
    --ui-slider-bg: color-mix(in srgb, var(--ui-slider-fill) 10%, var(--ui-color-surface, #ffffff));
    --ui-slider-track: color-mix(in srgb, var(--ui-slider-fill) 20%, var(--ui-color-border, #cbd5e1));
  }

  :host([variant="glass"]) {
    --ui-slider-bg: color-mix(in srgb, var(--ui-color-surface, #ffffff) 74%, transparent);
    --ui-slider-shadow:
      0 0 0 1px color-mix(in srgb, var(--ui-color-border, #cbd5e1) 70%, transparent),
      0 1px 2px rgba(2, 6, 23, 0.06),
      0 12px 32px rgba(2, 6, 23, 0.1);
  }

  /* Surfaced variants need inset; sm/lg set their own. */
  :host([variant="soft"]:not([size="sm"]):not([size="lg"])),
  :host([variant="glass"]:not([size="sm"]):not([size="lg"])),
  :host([variant="contrast"]:not([size="sm"]):not([size="lg"])) {
    --ui-slider-padding: 12px 14px;
    --ui-slider-radius: 12px;
  }

  :host([variant="contrast"]) {
    --ui-slider-bg: #0f172a;
    --ui-slider-text: #e2e8f0;
    --ui-slider-muted: #93a4bd;
    --ui-slider-track: #334155;
    --ui-slider-fill: var(--ui-color-accent-on-dark, #93c5fd);
    --ui-slider-focus: var(--ui-color-accent-on-dark, #93c5fd);
    --ui-slider-thumb-shadow:
      0 0 0 1px color-mix(in srgb, var(--ui-color-accent-on-dark, #93c5fd) 36%, transparent),
      0 4px 14px rgba(2, 6, 23, 0.42);
    --ui-slider-shadow:
      0 14px 34px rgba(2, 6, 23, 0.46),
      0 30px 60px rgba(2, 6, 23, 0.42);
  }

  :host([variant="minimal"]) {
    --ui-slider-bg: transparent;
    --ui-slider-shadow: none;
  }

  :host([tone="success"]) {
    --ui-slider-fill: var(--ui-color-success, #15803d);
  }

  :host([tone="warning"]) {
    --ui-slider-fill: var(--ui-color-warning, #b45309);
  }

  :host([tone="danger"]) {
    --ui-slider-fill: var(--ui-color-danger, #dc2626);
  }

  :host([orientation="vertical"]) {
    --ui-slider-width: auto;
  }

  :host([orientation="vertical"]) .control {
    justify-items: center;
  }

  :host([orientation="vertical"]) .track-wrap {
    inline-size: max(var(--ui-slider-thumb-size), 26px);
    block-size: 200px;
    margin-inline: auto;
  }

  :host([orientation="vertical"]) .track {
    inline-size: var(--ui-slider-track-size);
    block-size: 100%;
    margin-inline: auto;
  }

  :host([orientation="vertical"]) .range-fill {
    left: 50%;
    transform: translateX(-50%);
    inline-size: var(--ui-slider-track-size);
    right: auto;
    top: calc(100% - var(--ui-slider-end, 0%));
    bottom: var(--ui-slider-start, 0%);
    block-size: auto;
    background: linear-gradient(
      180deg,
      color-mix(in srgb, var(--ui-slider-fill) 86%, #ffffff 14%),
      var(--ui-slider-fill)
    );
  }

  :host([orientation="vertical"]) .track-indicator {
    left: 50%;
    top: calc(100% - var(--ui-slider-end, 0%));
    transform: translate(-50%, -50%);
  }

  :host([orientation="vertical"]) .track-indicator.start {
    top: calc(100% - var(--ui-slider-start, 0%));
    left: 50%;
  }

  :host([orientation="vertical"]) .inputs {
    transform: rotate(-90deg);
    transform-origin: center;
    inset: auto;
    left: 50%;
    top: 50%;
    width: 200px;
    height: 26px;
    translate: -50% -50%;
  }

  :host([orientation="vertical"]) .marks {
    left: calc(100% + 8px);
    right: auto;
    top: 0;
    bottom: 0;
    width: 56px;
  }

  :host([orientation="vertical"]) .mark {
    transform: translateY(50%);
    left: 0 !important;
    right: 0;
    justify-items: start;
  }

  :host([orientation="vertical"]) .mark::before {
    inline-size: 8px;
    block-size: 1px;
  }

  :host([headless]) .shell {
    display: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .shell,
    .track-indicator::after {
      transition: none !important;
      animation: none !important;
    }

    input[type="range"]::-webkit-slider-thumb {
      transition: none !important;
    }

    input[type="range"]::-moz-range-thumb {
      transition: none !important;
    }
  }

  @keyframes ui-slider-indicator-pulse {
    0% {
      transform: scale(0.9);
      opacity: 0.45;
    }
    70% {
      transform: scale(1.25);
      opacity: 0;
    }
    100% {
      transform: scale(1.25);
      opacity: 0;
    }
  }

  @media (prefers-contrast: more) {
    .shell {
      border-width: 2px;
      box-shadow: none;
    }

    .track,
    .range-fill {
      block-size: max(var(--ui-slider-track-size), 8px);
    }
  }

  @media (forced-colors: active) {
    :host {
      --ui-slider-bg: Canvas;
      --ui-slider-text: CanvasText;
      --ui-slider-muted: CanvasText;
      --ui-slider-track: CanvasText;
      --ui-slider-fill: Highlight;
      --ui-slider-focus: Highlight;
      --ui-slider-shadow: none;
      --ui-slider-thumb-shadow: none;
    }

    .shell {
      border-color: CanvasText;
    }

    .track-indicator {
      background: Highlight;
      box-shadow: none;
    }

    .track-indicator::after {
      border-color: Highlight;
      animation: none !important;
    }

    input[type="range"]::-webkit-slider-thumb {
      background: Highlight;
      box-shadow: none;
    }

    input[type="range"]::-moz-range-thumb {
      background: Highlight;
      box-shadow: none;
    }
  }
`;

function parseNumber(raw: string | null, fallback: number): number {
  // Number(null) and Number('') are 0, which made a missing max attribute mean max=0: a slider
  // without min/max clamped every value to 0.
  if (raw == null || raw.trim() === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseMarks(raw: string | null, min: number, max: number): SliderMark[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => {
        if (typeof entry === 'number') return { value: entry };
        if (entry && typeof entry === 'object' && Number.isFinite(Number((entry as any).value))) {
          return {
            value: Number((entry as any).value),
            label: (entry as any).label != null ? String((entry as any).label) : undefined
          };
        }
        return null;
      })
      .filter((entry): entry is SliderMark => !!entry)
      .map((entry) => ({ ...entry, value: clamp(entry.value, min, max) }));
  } catch {
    return [];
  }
}

function isTruthy(raw: string | null, fallback = false): boolean {
  if (raw == null) return fallback;
  const normalized = String(raw).toLowerCase();
  return normalized !== 'false' && normalized !== '0' && normalized !== 'off';
}

function formatValue(
  format: string,
  singleValue: number,
  start: number,
  end: number,
  min: number,
  max: number,
  isRange: boolean
): string {
  const span = Math.max(1, max - min);
  const percent = Math.round(((singleValue - min) / span) * 100);
  const startPercent = Math.round(((start - min) / span) * 100);
  const endPercent = Math.round(((end - min) / span) * 100);

  if (format === 'percent') {
    if (isRange) return `${startPercent}% – ${endPercent}%`;
    return `${percent}%`;
  }

  if (format === 'range') {
    if (isRange) return `${start} – ${end}`;
    return `${singleValue}`;
  }

  return `${singleValue}`;
}

const SLIDER_LIVE_ATTRS = new Set([
  'value',
  'value-start',
  'value-end',
  'min',
  'max',
  'step',
  'disabled',
  'headless',
  'orientation',
  'size',
  'variant',
  'tone',
  'show-value',
  'format',
  'name',
  'name-start',
  'name-end'
]);

export class UISlider extends ElementBase {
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
    getValue: () => (this._rangeMode ? [String(this._valueStart), String(this._valueEnd)] : String(this.value)),
    defaultAttribute: 'value',
    observe: ['value-start', 'value-end', 'range', 'min', 'max', 'step']
  });

  static get observedAttributes() {
    return [
      'value',
      'value-start',
      'value-end',
      'min',
      'max',
      'step',
      'disabled',
      'headless',
      'range',
      'orientation',
      'size',
      'variant',
      'tone',
      'show-value',
      'format',
      'label',
      'description',
      'marks',
      'name',
      'name-start',
      'name-end'
    ];
  }

  private _startInput: HTMLInputElement | null = null;
  private _endInput: HTMLInputElement | null = null;
  private _valueEl: HTMLElement | null = null;
  private _trackWrap: HTMLElement | null = null;
  private _rangeMode = false;
  private _value = 0;
  private _valueStart = 0;
  private _valueEnd = 0;
  // Pointer gesture on the range track ('' handle = both handles share a value, the first move picks).
  private _drag: { id: number; handle: string; moved: boolean } | null = null;

  constructor() {
    super();
    this._onInput = this._onInput.bind(this);
    this._onChange = this._onChange.bind(this);
    this._onPointer = this._onPointer.bind(this);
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
    this.root.addEventListener('input', this._onInput as EventListener, true);
    this.root.addEventListener('change', this._onChange as EventListener, true);
  }

  override disconnectedCallback(): void {
    this._formControl.disconnect();
    this.root.removeEventListener('input', this._onInput as EventListener, true);
    this.root.removeEventListener('change', this._onChange as EventListener, true);
    super.disconnectedCallback();
  }

  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue) return;
    if (SLIDER_LIVE_ATTRS.has(name) && this._trackWrap) {
      this._syncFromAttributes();
      this._syncDom();
      return;
    }

    // A new label or hint is put in place: re-rendering replaced the thumbs, so a focused slider lost focus.
    if ((name === 'label' || name === 'description') && this._trackWrap) {
      this._syncText();
      return;
    }

    if (this.isConnected) this.requestRender();
  }

  get value(): number {
    return this._rangeMode ? this._valueEnd : this._value;
  }

  set value(next: number) {
    const normalized = Number(next);
    if (!Number.isFinite(normalized)) return;
    this.setAttribute('value', String(normalized));
    // The form value now, not on the next microtask: `field.value = x; form.requestSubmit()` must send x.
    this._formControl.syncNow();
  }

  get valueStart(): number {
    return this._valueStart;
  }

  set valueStart(next: number) {
    const normalized = Number(next);
    if (!Number.isFinite(normalized)) return;
    this.setAttribute('value-start', String(normalized));
    this._formControl.syncNow();
  }

  get valueEnd(): number {
    return this._valueEnd;
  }

  set valueEnd(next: number) {
    const normalized = Number(next);
    if (!Number.isFinite(normalized)) return;
    this.setAttribute('value-end', String(normalized));
    this._formControl.syncNow();
  }

  private _syncFromAttributes(): void {
    const min = parseNumber(this.getAttribute('min'), 0);
    const max = Math.max(min, parseNumber(this.getAttribute('max'), 100));
    const step = Math.max(0.0001, parseNumber(this.getAttribute('step'), 1));
    this._rangeMode = this.hasAttribute('range');

    const attrValue = parseNumber(this.getAttribute('value'), this._value || min);
    const attrStart = parseNumber(this.getAttribute('value-start'), this._valueStart || min);
    const attrEnd = parseNumber(this.getAttribute('value-end'), this._valueEnd || attrValue || min);

    if (!this._rangeMode) {
      this._value = clamp(attrValue, min, max);
      this._valueStart = min;
      this._valueEnd = this._value;
      return;
    }

    const start = clamp(Math.min(attrStart, attrEnd), min, max);
    const end = clamp(Math.max(attrStart, attrEnd), min, max);

    this._valueStart = this._snap(start);
    this._valueEnd = this._snap(end);
    this._value = this._valueEnd;
  }

  private _detail() {
    const min = parseNumber(this.getAttribute('min'), 0);
    const max = Math.max(min, parseNumber(this.getAttribute('max'), 100));
    const step = Math.max(0.0001, parseNumber(this.getAttribute('step'), 1));
    const span = Math.max(1, max - min);
    const percent = ((this._value - min) / span) * 100;
    const percentStart = ((this._valueStart - min) / span) * 100;
    const percentEnd = ((this._valueEnd - min) / span) * 100;

    return {
      value: this._rangeMode ? this._valueEnd : this._value,
      valueStart: this._valueStart,
      valueEnd: this._valueEnd,
      range: this._rangeMode,
      min,
      max,
      step,
      percent,
      percentStart,
      percentEnd
    };
  }

  private _emit(name: string): void {
    this.dispatchEvent(
      new CustomEvent(name, {
        detail: this._detail(),
        bubbles: true,
        composed: true
      })
    );
  }

  private _syncDom(): void {
    const min = parseNumber(this.getAttribute('min'), 0);
    const max = Math.max(min, parseNumber(this.getAttribute('max'), 100));
    const step = Math.max(0.0001, parseNumber(this.getAttribute('step'), 1));
    const disabled = isTruthy(this.getAttribute('disabled')) || this.hasAttribute('disabled');
    const format = this.getAttribute('format') || (this._rangeMode ? 'range' : 'percent');
    const showValue = isTruthy(this.getAttribute('show-value'), true);

    const span = Math.max(1, max - min);
    const startPercent = ((this._valueStart - min) / span) * 100;
    const endPercent = ((this._valueEnd - min) / span) * 100;

    if (this._startInput) {
      this._startInput.min = String(min);
      this._startInput.max = String(max);
      this._startInput.step = String(step);
      this._startInput.value = String(this._rangeMode ? this._valueStart : this._value);
      this._startInput.disabled = disabled;
      this._startInput.name = this._rangeMode
        ? (this.getAttribute('name-start') || this.getAttribute('name') || '')
        : (this.getAttribute('name') || '');
      this._startInput.setAttribute('aria-valuemin', String(min));
      this._startInput.setAttribute('aria-valuemax', String(max));
      this._startInput.setAttribute('aria-valuenow', String(this._rangeMode ? this._valueStart : this._value));
    }

    if (this._endInput) {
      this._endInput.min = String(min);
      this._endInput.max = String(max);
      this._endInput.step = String(step);
      this._endInput.value = String(this._valueEnd);
      this._endInput.disabled = disabled;
      this._endInput.name = this.getAttribute('name-end') || this.getAttribute('name') || '';
      this._endInput.setAttribute('aria-valuemin', String(min));
      this._endInput.setAttribute('aria-valuemax', String(max));
      this._endInput.setAttribute('aria-valuenow', String(this._valueEnd));
    }

    if (this._trackWrap) {
      this._trackWrap.style.setProperty('--ui-slider-start', `${this._rangeMode ? startPercent : 0}%`);
      this._trackWrap.style.setProperty('--ui-slider-end', `${endPercent}%`);
    }

    if (this._valueEl) {
      this._valueEl.textContent = formatValue(format, this._value, this._valueStart, this._valueEnd, min, max, this._rangeMode);
      if (showValue) this._valueEl.removeAttribute('hidden');
      else this._valueEl.setAttribute('hidden', '');
    }

    this.setAttribute('aria-valuemin', String(min));
    this.setAttribute('aria-valuemax', String(max));
    this.setAttribute('aria-valuenow', String(this.value));
    this.setAttribute('aria-orientation', this.getAttribute('orientation') === 'vertical' ? 'vertical' : 'horizontal');
    this.setAttribute('aria-disabled', disabled ? 'true' : 'false');
  }

  private _updateFromInput(target: HTMLInputElement): void {
    const min = parseNumber(this.getAttribute('min'), 0);
    const max = Math.max(min, parseNumber(this.getAttribute('max'), 100));
    const step = Math.max(0.0001, parseNumber(this.getAttribute('step'), 1));

    if (!this._rangeMode) {
      this._value = clamp(parseNumber(target.value, this._value), min, max);
      this._valueStart = min;
      this._valueEnd = this._value;
      this.setAttribute('value', String(this._value));
      return;
    }

    const raw = clamp(parseNumber(target.value, target.classList.contains('start') ? this._valueStart : this._valueEnd), min, max);

    if (target.classList.contains('start')) {
      this._valueStart = Math.min(raw, this._valueEnd);
    } else {
      this._valueEnd = Math.max(raw, this._valueStart);
    }

    this._valueStart = this._snap(this._valueStart);
    this._valueEnd = this._snap(this._valueEnd);
    this._value = this._valueEnd;

    this.setAttribute('value-start', String(this._valueStart));
    this.setAttribute('value-end', String(this._valueEnd));
    this.setAttribute('value', String(this._valueEnd));
  }

  private _onInput(event: Event): void {
    if (isTruthy(this.getAttribute('disabled')) || this.hasAttribute('disabled')) return;
    const target = event.target as HTMLInputElement | null;
    if (!target || target.type !== 'range') return;

    this._updateFromInput(target);
    this._syncDom();
    this._emit('input');
    this._emit('valuechange');
  }

  private _onChange(event: Event): void {
    if (isTruthy(this.getAttribute('disabled')) || this.hasAttribute('disabled')) return;
    const target = event.target as HTMLInputElement | null;
    if (!target || target.type !== 'range') return;

    this._updateFromInput(target);
    this._syncDom();
    this._emit('change');
  }

  /** The value under the pointer, along the native thumb's travel (half a thumb in from each end). */
  private _valueAt(event: PointerEvent): number {
    const min = parseNumber(this.getAttribute('min'), 0);
    const max = Math.max(min, parseNumber(this.getAttribute('max'), 100));
    const input = this._startInput as HTMLInputElement;
    const rect = input.getBoundingClientRect();
    const vertical = this.getAttribute('orientation') === 'vertical';
    const length = vertical ? rect.height : rect.width;
    const probe = document.createElement('i');
    probe.style.cssText = 'position:absolute;inline-size:var(--ui-slider-thumb-size)';
    this._trackWrap?.appendChild(probe);
    const thumb = Math.min(probe.getBoundingClientRect().width, length);
    probe.remove();
    let fraction = ((vertical ? rect.bottom - event.clientY : event.clientX - rect.left) - thumb / 2) / (length - thumb || 1);
    if (!vertical && getComputedStyle(input).direction === 'rtl') fraction = 1 - fraction;
    return min + clamp(fraction, 0, 1) * (max - min);
  }

  /** Snaps to the step counted from min, like the native input. */
  private _snap(raw: number): number {
    const min = parseNumber(this.getAttribute('min'), 0);
    const max = Math.max(min, parseNumber(this.getAttribute('max'), 100));
    const step = Math.max(0.0001, parseNumber(this.getAttribute('step'), 1));
    const snapped = min + Math.round((clamp(raw, min, max) - min) / step) * step;
    return clamp(Number(snapped.toFixed((String(step).split('.')[1] || '').length)), min, max);
  }

  /**
   * In range mode the two inputs overlap and take no pointers (the top one used to take every
   * press, so the start handle moved the end one): the track moves the nearer handle instead, never
   * past the other one. When both share a value the first move picks one. The handle gets focus.
   */
  private _onPointer(event: PointerEvent): void {
    const drag = this._drag;
    if (event.type !== 'pointerdown') {
      if (!drag || event.pointerId !== drag.id) return;
      if (event.type !== 'pointermove') {
        this._drag = null;
        if (drag.moved) this._emit('change');
        return;
      }
    } else if (!this._rangeMode || this.hasAttribute('disabled') || !this._startInput || event.button > 0) {
      return;
    }

    const raw = this._valueAt(event);
    const value = this._snap(raw);
    const start = this._valueStart;
    const end = this._valueEnd;
    let handle = drag ? drag.handle : value < start ? 'start' : value > end ? 'end' : start === end ? '' : value - start <= end - value ? 'start' : 'end';
    if (event.type === 'pointerdown') {
      event.preventDefault();
      this._trackWrap?.setPointerCapture?.(event.pointerId);
      this._drag = { id: event.pointerId, handle, moved: false };
    }
    if (!handle) {
      if (event.type === 'pointerdown' || value === start) {
        this._endInput?.focus({ preventScroll: true });
        return;
      }
      handle = value < start ? 'start' : 'end';
      this._drag!.handle = handle;
    }
    (handle === 'start' ? this._startInput : this._endInput)?.focus({ preventScroll: true });

    if (handle === 'start') this._valueStart = Math.min(value, end);
    else this._valueEnd = Math.max(value, start);
    if (this._valueStart === start && this._valueEnd === end) return;
    this._value = this._valueEnd;
    this._drag!.moved = true;
    this.setAttribute('value-start', String(this._valueStart));
    this.setAttribute('value-end', String(this._valueEnd));
    this.setAttribute('value', String(this._valueEnd));
    this._syncDom();
    this._emit('input');
    this._emit('valuechange');
  }

  private _renderMarks(min: number, max: number): string {
    const marks = parseMarks(this.getAttribute('marks'), min, max);
    if (!marks.length) return '<div class="marks" part="marks" hidden></div>';

    const span = Math.max(1, max - min);
    const orientation = this.getAttribute('orientation') === 'vertical' ? 'vertical' : 'horizontal';

    const html = marks
      .map((mark) => {
        const percent = ((mark.value - min) / span) * 100;
        const posStyle = orientation === 'vertical' ? `style="bottom:${percent}%"` : `style="left:${percent}%"`;
        const markLabel = mark.label != null ? escapeHtml(mark.label) : String(mark.value);
        return `
          <span class="mark" ${posStyle}>
            <span class="mark-label">${markLabel}</span>
          </span>
        `;
      })
      .join('');

    return `<div class="marks" part="marks">${html}</div>`;
  }

  // The host is not focusable itself, so focus() goes to its (first) thumb, as code that
  // moves focus to the first field with an error expects.
  override focus(options?: FocusOptions): void {
    const target = this._startInput;
    if (target) target.focus(options);
    else super.focus(options);
  }

  protected override render(): void {
    this._syncFromAttributes();

    const min = parseNumber(this.getAttribute('min'), 0);
    const max = Math.max(min, parseNumber(this.getAttribute('max'), 100));
    const label = this.getAttribute('label') || '';
    const description = this.getAttribute('description') || '';
    const hasMeta = !!label || !!description;
    const marks = this._renderMarks(min, max);
    const hasMarks = parseMarks(this.getAttribute('marks'), min, max).length > 0;
    const safeLabel = escapeHtml(label);
    const safeDescription = escapeHtml(description);
    const startAriaLabel = safeLabel ? `${safeLabel} start` : 'Slider value';
    const endAriaLabel = safeLabel ? `${safeLabel} end` : 'Slider end value';

    this.setContent(`
      <style>${style}</style>
      <div class="shell" part="shell" role="group" data-has-marks="${hasMarks}">
        <div class="meta" part="meta" ${hasMeta ? '' : 'hidden'}>
          <span class="label" part="label" ${label ? '' : 'hidden'}>${safeLabel}</span>
          <span class="value" part="value"></span>
        </div>
        <p class="description" part="description" ${description ? '' : 'hidden'}>${safeDescription}</p>
        <div class="control" part="control">
          <div class="track-wrap" part="track-wrap">
            <div class="track" part="track"></div>
            <div class="range-fill" part="range"></div>
            <span class="track-indicator start" part="indicator-start" ${this._rangeMode ? '' : 'hidden'}></span>
            <span class="track-indicator end" part="indicator-end"></span>
            <div class="inputs" part="inputs">
              <input class="start" type="range" aria-label="${startAriaLabel}" />
              ${this._rangeMode ? `<input class="end" type="range" aria-label="${endAriaLabel}" />` : ''}
            </div>
            ${marks}
          </div>
        </div>
      </div>
    `);

    this._startInput = this.root.querySelector('input.start') as HTMLInputElement | null;
    this._endInput = this.root.querySelector('input.end') as HTMLInputElement | null;
    this._valueEl = this.root.querySelector('.value') as HTMLElement | null;
    this._trackWrap = this.root.querySelector('.track-wrap') as HTMLElement | null;
    // A re-render replaces the track, so a gesture in progress ends with it.
    this._drag = null;
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
      this._trackWrap?.addEventListener(type, this._onPointer as EventListener);
    }

    this._syncDom();
  }

  private _syncText(): void {
    const label = this.getAttribute('label') || '';
    const description = this.getAttribute('description') || '';
    const labelEl = this.root.querySelector<HTMLElement>('.label');
    const descriptionEl = this.root.querySelector<HTMLElement>('.description');
    const meta = this.root.querySelector<HTMLElement>('.meta');
    if (labelEl) {
      labelEl.textContent = label;
      labelEl.hidden = !label;
    }
    if (descriptionEl) {
      descriptionEl.textContent = description;
      descriptionEl.hidden = !description;
    }
    if (meta) meta.hidden = !label && !description;
    this._startInput?.setAttribute('aria-label', label ? `${label} start` : 'Slider value');
    this._endInput?.setAttribute('aria-label', label ? `${label} end` : 'Slider end value');
  }

  protected override shouldRenderOnAttributeChange(
    name: string,
    _oldValue: string | null,
    _newValue: string | null
  ): boolean {
    return !SLIDER_LIVE_ATTRS.has(name);
  }
}

addValidityApi(UISlider, (element) => {
  const control = (element as unknown as { _formControl: FormControl })._formControl;
  return { internals: control.internals, flush: () => control.syncNow() };
});

if (typeof customElements !== 'undefined' && !customElements.get('ui-slider')) {
  customElements.define('ui-slider', UISlider);
}
