import { ElementBase } from '../ElementBase';
import { requestNavigate } from '../primitives/navigate';
import './ui-icon';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'warning' | 'link';
/** Variant names other libraries use for a look that is a recipe here: `variant="outline"` = recipe outline. */
const VARIANT_RECIPES = new Set(['outline', 'soft', 'surface', 'classic']);
type ButtonSize = 'sm' | 'md' | 'lg';
type ButtonAnimation = 'scale' | 'pulse' | 'none';
type ButtonTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
type ButtonState = 'idle' | 'loading' | 'error' | 'success';
type ButtonType = 'button' | 'submit' | 'reset';
type ButtonRecipe = 'classic' | 'solid' | 'soft' | 'surface' | 'outline' | 'ghost';
type ButtonShape = 'none' | 'sm' | 'md' | 'lg' | 'full';
type ButtonScale = '1' | '2' | '3' | '4';

const style = `
  :host {
    --ui-btn-radius: var(--ui-control-radius, var(--ui-control-radius-2, var(--ui-radius, 6px)));
    --ui-btn-min-height: var(--ui-control-min-height, var(--base-button-height-md, var(--ui-control-height-2, 32px)));
    --ui-btn-padding-inline: var(--ui-control-padding-inline, var(--ui-control-padding-inline-2, 12px));
    --ui-btn-gap: var(--ui-control-gap, var(--ui-default-gap, 8px));
    --ui-btn-font-size: var(--ui-control-font-size, var(--ui-control-font-size-2, 14px));
    --ui-btn-font-weight: 500;
    --ui-btn-letter-spacing: var(--ui-default-letter-spacing, var(--letter-spacing-2, 0em));
    --ui-btn-duration: var(--ui-motion-base, 160ms);
    --ui-btn-easing: var(--ui-motion-easing, cubic-bezier(0.2, 0.8, 0.2, 1));

    --ui-btn-accent: var(--ui-color-primary, #2563eb);
    /* Theme accent text (AA); the mix is the fallback. */
    --ui-btn-accent-text: var(--ui-color-accent-text, color-mix(in srgb, var(--ui-btn-accent) 45%, var(--ui-color-text-strong, var(--ui-btn-text))));
    --ui-btn-accent-soft: color-mix(in srgb, var(--ui-btn-accent) 10%, var(--ui-color-surface, #ffffff));

    --ui-btn-surface: var(--ui-color-surface, #ffffff);
    --ui-btn-surface-alt: var(--ui-color-surface-alt, #f8fafc);
    --ui-btn-text: var(--ui-color-text, #0f172a);
    --ui-btn-muted: var(--ui-color-muted, #526175);
    --ui-btn-ring: var(--ui-color-focus-ring, #2563eb);

    display: inline-flex;
    vertical-align: middle;
    box-sizing: border-box;
    color-scheme: light dark;
    font-family: var(--ui-font-family, var(--default-font-family, system-ui, sans-serif));
  }

  :host([block]) {
    display: flex;
    inline-size: 100%;
  }

  :host([tone="neutral"]) {
    --ui-btn-accent: color-mix(in srgb, var(--ui-color-muted, #526175) 74%, var(--ui-color-text, #0f172a) 26%);
  }

  :host([tone="info"]) {
    --ui-btn-accent: var(--ui-color-primary, #2563eb);
  }

  :host([tone="success"]) {
    --ui-btn-accent: var(--ui-color-success, #15803d);
  }

  :host([tone="warning"]) {
    --ui-btn-accent: var(--ui-color-warning, #b45309);
  }

  :host([tone="danger"]) {
    --ui-btn-accent: var(--ui-color-danger, #dc2626);
  }

  :host([state="error"]) {
    --ui-btn-accent: var(--ui-color-danger, #dc2626);
  }

  :host([state="success"]) {
    --ui-btn-accent: var(--ui-color-success, #15803d);
  }

  :host([theme="dark"]) {
    --ui-btn-surface: color-mix(in srgb, var(--ui-color-surface, #0f172a) 88%, #020617 12%);
    --ui-btn-surface-alt: color-mix(in srgb, var(--ui-btn-surface) 86%, #111827 14%);
    --ui-btn-text: var(--ui-color-text, #e2e8f0);
    --ui-btn-muted: var(--ui-color-muted, #94a3b8);
  }

  :host([theme="brand"]) {
    --ui-btn-accent: color-mix(in srgb, var(--ui-color-primary, #2563eb) 78%, #0ea5e9 22%);
  }

  /* Other accents mix their own text. */
  :host([tone="neutral"]),
  :host([tone="success"]),
  :host([tone="warning"]),
  :host([tone="danger"]),
  :host([state="error"]),
  :host([state="success"]),
  :host([theme="brand"]) {
    --ui-btn-accent-text: color-mix(in srgb, var(--ui-btn-accent) 45%, var(--ui-color-text-strong, var(--ui-btn-text)));
  }

  /* Recipes restyle the coloured variants (primary, danger, success, warning); secondary and ghost stay neutral. */
  :host([data-appearance="classic"]) .btn--solid:not([disabled]) {
    background-image: linear-gradient(180deg, color-mix(in srgb, white 18%, transparent), color-mix(in srgb, black 10%, transparent));
    box-shadow:
      inset 0 1px 0 color-mix(in srgb, white 52%, transparent),
      inset 0 -1px 0 color-mix(in srgb, black 22%, transparent),
      0 1px 2px rgba(15, 23, 42, 0.12);
  }

  :host([data-appearance="soft"]) .btn--solid {
    background: color-mix(in srgb, var(--ui-btn-accent) 16%, var(--ui-btn-surface));
    color: var(--ui-btn-accent-text);
    border-color: transparent;
  }

  :host([data-appearance="soft"]) .btn--solid:hover:not([disabled]) {
    background: color-mix(in srgb, var(--ui-btn-accent) 24%, var(--ui-btn-surface));
  }

  :host([data-appearance="surface"]) .btn--solid {
    background: color-mix(in srgb, var(--ui-btn-accent) 7%, var(--ui-btn-surface));
    color: var(--ui-btn-accent-text);
    border-color: color-mix(in srgb, var(--ui-btn-accent) 40%, transparent);
  }

  :host([data-appearance="surface"]) .btn--solid:hover:not([disabled]) {
    background: color-mix(in srgb, var(--ui-btn-accent) 13%, var(--ui-btn-surface));
  }

  :host([data-appearance="outline"]) .btn--solid {
    background: transparent;
    color: var(--ui-btn-accent-text);
    border-color: color-mix(in srgb, var(--ui-btn-accent) 55%, transparent);
  }

  :host([data-appearance="outline"]) .btn--solid:hover:not([disabled]) {
    background: color-mix(in srgb, var(--ui-btn-accent) 10%, transparent);
  }

  :host([data-appearance="ghost"]) .btn--solid {
    background: transparent;
    color: var(--ui-btn-accent-text);
    border-color: transparent;
  }

  :host([data-appearance="ghost"]) .btn--solid:hover:not([disabled]) {
    background: color-mix(in srgb, var(--ui-btn-accent) 14%, transparent);
  }

  :host([shape="none"]) {
    --ui-btn-radius: 0px;
  }

  :host([shape="sm"]) {
    --ui-btn-radius: 4px;
  }

  :host([shape="md"]) {
    --ui-btn-radius: 8px;
  }

  :host([shape="lg"]) {
    --ui-btn-radius: 12px;
  }

  :host([shape="full"]) {
    --ui-btn-radius: 999px;
  }

    :host([scale="1"]) {
    --ui-btn-min-height: var(--base-button-height-sm, var(--ui-control-height-1, 24px));
    --ui-btn-padding-inline: var(--ui-control-padding-inline-1, 8px);
    --ui-btn-font-size: var(--ui-control-font-size-1, 12px);
    --ui-btn-radius: var(--ui-control-radius-1, var(--ui-radius, 6px));
    --ui-btn-gap: 6px;
  }

  :host([scale="2"]) {
    --ui-btn-min-height: var(--base-button-height-md, var(--ui-control-height-2, 32px));
    --ui-btn-padding-inline: var(--ui-control-padding-inline-2, 12px);
    --ui-btn-font-size: var(--ui-control-font-size-2, 14px);
    --ui-btn-radius: var(--ui-control-radius-2, var(--ui-radius, 6px));
    --ui-btn-gap: 8px;
  }

  :host([scale="3"]) {
    --ui-btn-min-height: var(--base-button-height-lg, var(--ui-control-height-3, 40px));
    --ui-btn-padding-inline: var(--ui-control-padding-inline-3, 16px);
    --ui-btn-font-size: var(--ui-control-font-size-3, 16px);
    --ui-btn-radius: var(--ui-control-radius-3, var(--ui-radius, 6px));
    --ui-btn-gap: 8px;
  }

  :host([scale="4"]) {
    --ui-btn-min-height: var(--ui-control-height-4, 48px);
    --ui-btn-padding-inline: var(--ui-control-padding-inline-4, 20px);
    --ui-btn-font-size: var(--ui-control-font-size-4, 18px);
    --ui-btn-radius: var(--ui-control-radius-4, var(--ui-radius, 6px));
    --ui-btn-gap: 10px;
  }

  a.btn {
    text-decoration: none;
  }

  a.btn[aria-disabled="true"] {
    opacity: 0.56;
    cursor: not-allowed;
    box-shadow: none;
    transform: none !important;
  }

  .btn {
    position: relative;
    isolation: isolate;
    box-sizing: border-box;
    inline-size: auto;
    min-block-size: var(--ui-btn-min-height);
    padding-inline: var(--ui-btn-padding-inline);
    border-radius: var(--ui-btn-radius);
    border: 1px solid transparent;
    margin: 0;
    appearance: none;
    -webkit-appearance: none;
    font: inherit;
    font-size: var(--ui-btn-font-size);
    font-weight: var(--ui-btn-font-weight);
    letter-spacing: var(--ui-btn-letter-spacing);
    line-height: var(--ui-default-line-height, 20px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-btn-gap);
    white-space: nowrap;
    cursor: pointer;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition:
      transform var(--ui-btn-duration) var(--ui-btn-easing),
      box-shadow var(--ui-btn-duration) var(--ui-btn-easing),
      background-color var(--ui-btn-duration) var(--ui-btn-easing),
      color var(--ui-btn-duration) var(--ui-btn-easing),
      border-color var(--ui-btn-duration) var(--ui-btn-easing),
      opacity var(--ui-btn-duration) var(--ui-btn-easing);
  }

  :host([block]) .btn {
    inline-size: 100%;
  }

  .btn:focus-visible {
    outline: var(--ui-ring-width, 2px) solid var(--ui-ring-color, var(--ui-btn-ring));
    outline-offset: var(--ui-ring-offset, 2px);
  }

  .btn::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: currentColor;
    opacity: 0;
    pointer-events: none;
    transition: opacity 140ms var(--ui-btn-easing);
  }

  .btn:active::after {
    opacity: 0.08;
  }

  /* Solid: a flat fill, no shadow. Hover goes slightly darker in light themes and lighter in dark ones. */
  .btn--solid {
    background: var(--ui-btn-fill, var(--ui-btn-accent));
    color: var(--ui-btn-on-accent, #ffffff);
    border-color: transparent;
    box-shadow: none;
  }

  .btn--solid:hover:not([disabled]) {
    background: color-mix(in srgb, var(--ui-btn-fill, var(--ui-btn-accent)) 88%, var(--ui-color-text-strong, #0f172a));
  }

  .btn--primary {
    /* The theme's text colour for a primary fill: the default theme's amber needs dark text. */
    --ui-btn-on-accent: var(--ui-color-foreground-on-primary, #ffffff);
  }

  /* Status fills are a shade deeper than the status colour so white text reads at 4.5:1 or better. */
  .btn--danger {
    --ui-btn-accent: var(--ui-color-danger, #dc2626);
    --ui-btn-fill: color-mix(in srgb, var(--ui-btn-accent) 80%, #000000);
    --ui-btn-on-accent: #ffffff;
    --ui-btn-accent-text: color-mix(in srgb, var(--ui-btn-accent) 45%, var(--ui-color-text-strong, var(--ui-btn-text)));
  }

  .btn--success {
    --ui-btn-accent: var(--ui-color-success, #15803d);
    --ui-btn-fill: color-mix(in srgb, var(--ui-btn-accent) 76%, #000000);
    --ui-btn-on-accent: #ffffff;
    --ui-btn-accent-text: color-mix(in srgb, var(--ui-btn-accent) 45%, var(--ui-color-text-strong, var(--ui-btn-text)));
  }

  /* The warning colour is often amber, which needs dark text. */
  .btn--warning {
    --ui-btn-accent: var(--ui-color-warning, #b45309);
    --ui-btn-on-accent: var(--ui-color-foreground-on-warning, #ffffff);
    --ui-btn-accent-text: color-mix(in srgb, var(--ui-btn-accent) 45%, var(--ui-color-text-strong, var(--ui-btn-text)));
  }

  /* Secondary: a neutral surface with a hairline border. */
  .btn--secondary {
    background: var(--ui-btn-surface);
    color: var(--ui-color-text-strong, var(--ui-btn-text));
    border-color: var(--ui-color-line, color-mix(in srgb, var(--ui-btn-muted) 40%, transparent));
    box-shadow: none;
  }

  .btn--secondary:hover:not([disabled]) {
    background: var(--ui-color-fill, var(--ui-btn-surface-alt));
    border-color: var(--ui-color-line-strong, var(--ui-color-line, var(--ui-btn-muted)));
  }

  .btn--ghost {
    background: transparent;
    color: var(--ui-btn-accent-text);
    border-color: transparent;
    box-shadow: none;
  }

  .btn--ghost:hover:not([disabled]) {
    background: color-mix(in srgb, var(--ui-btn-accent) 12%, transparent);
  }

  /* Link: looks like inline text link, keeps button semantics (or <a> with href). */
  .btn--link {
    background: transparent;
    color: var(--ui-btn-accent-text);
    border-color: transparent;
    box-shadow: none;
    padding-inline: 2px;
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, currentColor 40%, transparent);
    text-decoration-thickness: 1px;
    text-underline-offset: 0.2em;
  }

  .btn--link:hover:not([disabled]) {
    text-decoration-color: currentColor;
  }

  :host([size="sm"]) {
    --ui-btn-font-size: var(--ui-control-font-size-1, 12px);
    --ui-btn-min-height: var(--base-button-height-sm, var(--ui-control-height-1, 24px));
    --ui-btn-padding-inline: var(--ui-control-padding-inline-1, 8px);
    --ui-btn-radius: var(--ui-control-radius-1, var(--ui-radius, 6px));
    --ui-btn-gap: 6px;
  }

  :host([size="lg"]) {
    --ui-btn-font-size: var(--ui-control-font-size-3, 16px);
    --ui-btn-min-height: var(--base-button-height-lg, var(--ui-control-height-3, 40px));
    --ui-btn-padding-inline: var(--ui-control-padding-inline-3, 16px);
    --ui-btn-radius: var(--ui-control-radius-3, var(--ui-radius, 6px));
    --ui-btn-gap: 10px;
  }

  :host([state="loading"]) .btn,
  :host([loading]) .btn,
  :host([aria-busy="true"]) .btn {
    cursor: progress;
  }

  :host([state="error"]) .btn:not([disabled]) {
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--ui-color-danger, #dc2626) 50%, transparent);
  }

  :host([state="success"]) .btn:not([disabled]) {
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--ui-color-success, #15803d) 45%, transparent);
  }

  :host([data-animation]) .btn:not([disabled]):hover {
    transform: translateY(-1px);
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.15);
  }

  :host([data-animation]) .btn:not([disabled]):active {
    transform: translateY(0) scale(0.99);
  }

  :host([data-animation="scale"]) .btn:not([disabled]):hover {
    transform-origin: center;
    transform: translate3d(0, -2px, 0) scale(1.02);
    z-index: 1;
    backface-visibility: hidden;
  }

  :host([data-animation="pulse"]) .btn:not([disabled]):hover {
    animation: ui-btn-pulse 900ms ease-in-out infinite;
  }

  :host([data-animation="none"]) .btn:not([disabled]) {
    transition: none;
    animation: none;
  }

  :host([headless]) .btn {
    all: unset;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--ui-btn-gap);
    cursor: pointer;
    border-radius: inherit;
    color: inherit;
    font: inherit;
    line-height: inherit;
    padding: inherit;
    border: inherit;
    background: inherit;
  }

  :host([headless][block]) .btn {
    inline-size: 100%;
  }

  .slot {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  .slot--label {
    display: inline-flex;
    align-items: center;
    line-height: inherit;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .slot--prefix,
  .slot--suffix {
    line-height: 0;
  }

  .slot--prefix ::slotted(*),
  .slot--suffix ::slotted(*) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 0;
    vertical-align: middle;
  }

  .slot--label ::slotted(*) {
    line-height: inherit;
    vertical-align: middle;
  }

  .icon {
    width: 16px;
    min-width: 16px;
    height: 16px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 0;
    vertical-align: middle;
    pointer-events: none;
  }

  .spinner {
    width: 14px;
    min-width: 14px;
    height: 14px;
    border-radius: 999px;
    border: 2px solid color-mix(in srgb, currentColor 22%, transparent);
    border-top-color: currentColor;
    animation: ui-btn-spin 700ms linear infinite;
  }

  .sr-only {
    border: 0;
    clip: rect(0 0 0 0);
    height: 1px;
    margin: -1px;
    overflow: hidden;
    padding: 0;
    position: absolute;
    width: 1px;
    white-space: nowrap;
  }

  .btn[disabled] {
    opacity: 0.56;
    cursor: not-allowed;
    box-shadow: none;
    transform: none !important;
  }

  @keyframes ui-btn-spin {
    to {
      transform: rotate(360deg);
    }
  }

  @keyframes ui-btn-pulse {
    0% {
      transform: translateY(0);
    }
    50% {
      transform: translateY(-2px);
    }
    100% {
      transform: translateY(0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .btn,
    .btn::after,
    .spinner {
      animation: none !important;
      transition: none !important;
    }
  }

  @media (prefers-contrast: more) {
    .btn {
      border-width: 2px;
      border-color: currentColor;
      box-shadow: none !important;
    }
  }

  @media (forced-colors: active) {
    :host {
      --ui-btn-accent: Highlight;
      --ui-btn-surface: Canvas;
      --ui-btn-text: CanvasText;
      --ui-btn-ring: Highlight;
    }

    .btn {
      forced-color-adjust: auto;
      border-color: ButtonText;
      color: ButtonText;
      background: ButtonFace;
    }

    .btn--primary,
    .btn--danger,
    .btn--success,
    .btn--warning {
      background: Highlight;
      color: HighlightText;
    }
  }
`;

function isTruthyAttr(value: string | null): boolean {
  return value !== null && value.toLowerCase() !== 'false' && value !== '0';
}

function toVariant(value: string | null): ButtonVariant {
  if (value === 'secondary' || value === 'ghost' || value === 'danger' || value === 'success' || value === 'warning' || value === 'link') {
    return value;
  }
  return 'primary';
}

function toSize(value: string | null): ButtonSize {
  if (value === 'sm' || value === 'lg') return value;
  return 'md';
}

function toAnimation(value: string | null): ButtonAnimation | null {
  if (value === 'scale' || value === 'pulse' || value === 'none') return value;
  return null;
}

function toTone(value: string | null): ButtonTone | null {
  if (value === 'neutral' || value === 'info' || value === 'success' || value === 'warning' || value === 'danger') {
    return value;
  }
  return null;
}

function toState(value: string | null): ButtonState {
  if (value === 'loading' || value === 'error' || value === 'success') return value;
  return 'idle';
}

function toButtonType(value: string | null): ButtonType {
  if (value === 'submit' || value === 'reset') return value;
  return 'button';
}

function toRecipe(value: string | null): ButtonRecipe | null {
  if (value === 'classic' || value === 'solid' || value === 'soft' || value === 'surface' || value === 'outline' || value === 'ghost') {
    return value;
  }
  return null;
}

function toShape(value: string | null): ButtonShape | null {
  if (value === 'none' || value === 'sm' || value === 'md' || value === 'lg' || value === 'full') return value;
  return null;
}

function toScale(value: string | null): ButtonScale | null {
  if (value === '1' || value === '2' || value === '3' || value === '4') return value;
  return null;
}

function toRadius(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed === 'full') return '999px';
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return `${trimmed}px`;
  return trimmed;
}

function readHostString(el: HTMLElement, name: string): string | null {
  const attr = el.getAttribute(name);
  if (attr != null) return attr;
  const prop = (el as unknown as Record<string, unknown>)[name];
  if (typeof prop === 'string' && prop.length > 0) return prop;
  return null;
}

function readHostBoolean(el: HTMLElement, name: string): boolean {
  const attr = el.getAttribute(name);
  if (attr != null) return isTruthyAttr(attr);
  const prop = (el as unknown as Record<string, unknown>)[name];
  if (typeof prop === 'boolean') return prop;
  if (typeof prop === 'string') return isTruthyAttr(prop);
  return false;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function hasNamedSlot(host: HTMLElement, slotName: string): boolean {
  return !!host.querySelector(`[slot="${slotName}"]`);
}

function runFormAction(host: HTMLElement, type: ButtonType) {
  if (type === 'button') return;

  const form = host.closest('form') as HTMLFormElement | null;
  if (!form) {
    // ui-form keeps its <form> in a shadow root, which closest() cannot see: use the element's own methods.
    const uiForm = host.closest('ui-form') as (HTMLElement & { requestSubmit?: () => unknown; reset?: () => void }) | null;
    if (type === 'reset') uiForm?.reset?.();
    else uiForm?.requestSubmit?.();
    return;
  }

  if (type === 'reset') {
    form.reset();
    return;
  }

  if (typeof form.requestSubmit === 'function') {
    form.requestSubmit();
    return;
  }

  const submitEvent = new Event('submit', { bubbles: true, cancelable: true });
  form.dispatchEvent(submitEvent);
}

const FORWARDED_STATE_ATTRS = ['aria-expanded', 'aria-haspopup', 'aria-pressed'];

export class UIButton extends ElementBase {
  static get observedAttributes() {
    return [
      'disabled',
      'variant',
      'size',
      'headless',
      'loading',
      'icon',
      'block',
      'animation',
      'theme',
      'tone',
      'state',
      'type',
      'recipe',
      'shape',
      'radius',
      'scale',
      'loading-label',
      'aria-label',
      'aria-expanded',
      'aria-haspopup',
      'aria-pressed',
      'href',
      'target',
      'rel',
      'download',
    ];
  }

  private _slots: HTMLSlotElement[] = [];
  private _contentObserver: MutationObserver | null = null;

  constructor() {
    super();
    this._onRootClick = this._onRootClick.bind(this);
    this._onSlotChange = this._onSlotChange.bind(this);
    this._onContentMutations = this._onContentMutations.bind(this);
  }

  connectedCallback() {
    super.connectedCallback();
    this.root.addEventListener('click', this._onRootClick as EventListener);
    this._contentObserver = new MutationObserver(this._onContentMutations);
    this._contentObserver.observe(this, { childList: true, subtree: false, characterData: true });
  }

  disconnectedCallback() {
    this.root.removeEventListener('click', this._onRootClick as EventListener);
    this._contentObserver?.disconnect();
    this._contentObserver = null;
    this._detachSlotListeners();
    super.disconnectedCallback();
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null) {
    if (oldValue === newValue) return;

    if (name === 'animation') {
      const animation = toAnimation(newValue);
      if (animation) this.setAttribute('data-animation', animation);
      else this.removeAttribute('data-animation');
    }

    // State a parent (menu, dropdown, toggle) puts on the host. It is copied straight onto the real
    // <button> rather than through the template, so toggling it never replaces the button (which
    // would drop focus from the trigger).
    if (FORWARDED_STATE_ATTRS.includes(name)) {
      this._syncForwardedState();
      return;
    }

    if (this.isConnected) this.requestRender();
  }

  private _syncForwardedState(): void {
    const button = this.root.querySelector('button[data-ui-button="true"]');
    if (!button) return;
    for (const name of FORWARDED_STATE_ATTRS) {
      const value = this.getAttribute(name);
      if (value == null || value === '') button.removeAttribute(name);
      else if (button.getAttribute(name) !== value) button.setAttribute(name, value);
    }
  }

  /**
   * `button.click()` from a script or a test acts like a click on a native button: it submits or
   * resets the form for type="submit" / "reset", and does nothing while disabled. It used to
   * dispatch a click on the host only, which the form action (listening inside) never saw.
   */
  click(): void {
    const inner = this.root.querySelector('[data-ui-button="true"]') as HTMLElement | null;
    if (!inner) {
      super.click();
      return;
    }
    if ((inner as HTMLButtonElement).disabled || inner.getAttribute('aria-disabled') === 'true') return;
    inner.click();
  }

  private _onRootClick(event: Event) {
    const target = event.target as HTMLElement | null;
    // A link button: same navigate contract as Sidebar and Breadcrumb links (an app router can
    // keep the page); a disabled link does nothing.
    const link = target?.closest('a[data-ui-button="true"]') as HTMLAnchorElement | null;
    if (link) {
      if (link.getAttribute('aria-disabled') === 'true') {
        event.preventDefault();
        return;
      }
      if (requestNavigate(this, { href: link.getAttribute('href') || '' }, event, link.getAttribute('target') || '')) {
        event.preventDefault();
      }
      return;
    }
    const button = target?.closest('button[data-ui-button="true"]') as HTMLButtonElement | null;
    if (!button || button.disabled) return;

    const buttonType = toButtonType(button.getAttribute('data-request-type'));
    queueMicrotask(() => {
      if ((event as MouseEvent).defaultPrevented) return;
      runFormAction(this, buttonType);
    });
  }

  private _attachSlotListeners() {
    this._detachSlotListeners();
    this._slots = Array.from(this.root.querySelectorAll('slot'));
    this._slots.forEach((slot) => slot.addEventListener('slotchange', this._onSlotChange as EventListener));
  }

  private _detachSlotListeners() {
    this._slots.forEach((slot) => slot.removeEventListener('slotchange', this._onSlotChange as EventListener));
    this._slots = [];
  }

  private _onSlotChange() {
    this.requestRender();
  }

  private _onContentMutations() {
    this.requestRender();
  }

  protected render() {
    const disabled = readHostBoolean(this, 'disabled');
    const legacyLoading = readHostBoolean(this, 'loading');
    const rawState = readHostString(this, 'state');
    const state = toState(rawState);
    const loading = legacyLoading || state === 'loading';
    const icon = readHostString(this, 'icon');
    const variant = toVariant(readHostString(this, 'variant'));
    const rawSize = readHostString(this, 'size');
    const size = toSize(rawSize);
    const animation = toAnimation(readHostString(this, 'animation'));
    const rawTheme = readHostString(this, 'theme');
    const theme = rawTheme === 'dark' || rawTheme === 'brand' ? rawTheme : null;
    const rawTone = readHostString(this, 'tone');
    const tone = toTone(rawTone);
    const block = readHostBoolean(this, 'block');
    const headless = readHostBoolean(this, 'headless');
    const buttonType = toButtonType(readHostString(this, 'type'));
    const recipe = toRecipe(readHostString(this, 'recipe'));
    const rawShape = readHostString(this, 'shape');
    const shape = toShape(rawShape);
    const rawRadius = readHostString(this, 'radius');
    const radius = toRadius(rawRadius);
    const scale = toScale(readHostString(this, 'scale'));
    const buttonLabel = readHostString(this, 'aria-label');
    const loadingLabel = readHostString(this, 'loading-label') || 'Loading';

    if (animation) this.setAttribute('data-animation', animation);
    else this.removeAttribute('data-animation');

    if (block) this.setAttribute('block', '');
    else this.removeAttribute('block');

    if (headless) this.setAttribute('headless', '');
    else this.removeAttribute('headless');

    if (rawTone != null) {
      if (tone) this.setAttribute('tone', tone);
      else this.removeAttribute('tone');
    }

    if (rawSize != null) {
      if (size === 'md') this.removeAttribute('size');
      else this.setAttribute('size', size);
    }

    if (rawTheme != null) {
      if (theme) this.setAttribute('theme', theme);
      else this.removeAttribute('theme');
    }

    if (rawState != null) {
      if (state === 'idle') this.removeAttribute('state');
      else this.setAttribute('state', state);
    }

    if (recipe) this.setAttribute('recipe', recipe);
    else this.removeAttribute('recipe');
    // The look: an explicit recipe, else a variant named after one (outline, soft, surface, classic).
    const rawVariant = readHostString(this, 'variant');
    const appearance = recipe || (rawVariant && VARIANT_RECIPES.has(rawVariant) ? rawVariant : null);
    if (appearance) this.setAttribute('data-appearance', appearance);
    else this.removeAttribute('data-appearance');

    if (rawShape != null) {
      if (shape) this.setAttribute('shape', shape);
      else this.removeAttribute('shape');
    }

    if (radius) {
      this.style.setProperty('--ui-btn-radius', radius);
    } else {
      this.style.removeProperty('--ui-btn-radius');
    }

    if (scale) this.setAttribute('scale', scale);
    else this.removeAttribute('scale');

    const buttonDisabled = disabled || loading;
    if (buttonDisabled) this.setAttribute('aria-disabled', 'true');
    else this.removeAttribute('aria-disabled');

    if (loading) this.setAttribute('aria-busy', 'true');
    else this.removeAttribute('aria-busy');

    const hasPrefix = hasNamedSlot(this, 'prefix');
    const hasSuffix = hasNamedSlot(this, 'suffix');
    const iconMarkup = !loading && icon
      ? `<ui-icon class="icon" name="${escapeAttr(icon)}" decorative aria-hidden="true"></ui-icon>`
      : '';
    const spinnerMarkup = loading ? `<span class="spinner" aria-hidden="true" part="spinner"></span>` : '';

    const prefixMarkup = spinnerMarkup || iconMarkup || hasPrefix
      ? `<span class="slot slot--prefix" part="prefix">${spinnerMarkup}${iconMarkup}${loading ? '' : '<slot name="prefix"></slot>'}</span>`
      : '';

    const suffixMarkup = hasSuffix
      ? `<span class="slot slot--suffix" part="suffix"><slot name="suffix"></slot></span>`
      : '';

    // href makes it a link that looks like a button: a real <a>, so it opens in a new tab,
    // shows its address and is announced as a link. A disabled link keeps no href.
    const href = readHostString(this, 'href');
    const isLink = !!href;
    const linkAttrs = isLink
      ? [
          buttonDisabled ? 'aria-disabled="true" role="link"' : `href="${escapeAttr(href || '')}"`,
          readHostString(this, 'target') ? `target="${escapeAttr(readHostString(this, 'target') || '')}"` : '',
          readHostString(this, 'rel') ? `rel="${escapeAttr(readHostString(this, 'rel') || '')}"` : readHostString(this, 'target') === '_blank' ? 'rel="noopener noreferrer"' : '',
          this.hasAttribute('download') ? `download="${escapeAttr(this.getAttribute('download') || '')}"` : '',
        ].filter(Boolean).join(' ')
      : '';
    const tag = isLink ? 'a' : 'button';

    this.setContent(`
      <style>${style}</style>
      <${tag}
        class="btn btn--${variant}${variant === 'secondary' || variant === 'ghost' || variant === 'link' ? '' : ' btn--solid'}"
        part="button"
        ${isLink ? linkAttrs : 'type="button"'}
        data-ui-button="true"
        data-request-type="${buttonType}"
        aria-busy="${loading ? 'true' : 'false'}"
        ${buttonLabel ? `aria-label="${escapeAttr(buttonLabel)}"` : ''}
        ${buttonDisabled && !isLink ? 'disabled' : ''}
      >
        ${prefixMarkup}
        <span class="slot slot--label" part="label"><slot></slot></span>
        ${suffixMarkup}
        ${loading ? `<span class="sr-only">${escapeAttr(loadingLabel)}</span>` : ''}
      </${tag}>
    `);

    this._syncForwardedState();
    this._attachSlotListeners();
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ui-button')) {
  customElements.define('ui-button', UIButton);
}
