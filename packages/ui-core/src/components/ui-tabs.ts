import { ElementBase } from '../ElementBase';
import { navigateTo } from '../primitives/navigate';
import {
  focusRovingItem,
  getRovingFocusBoundaryIndex,
  moveRovingFocusIndex,
  resolveRovingFocusIndex,
  syncRovingTabStops
} from '../primitives/roving-focus-group';

type TabModel = {
  index: number;
  value: string;
  label: string;
  icon: string;
  disabled: boolean;
  tabId: string;
  panelId: string;
  /** A route tab: selecting it navigates (shared navigate contract). */
  href: string;
};

const style = `
  :host {
    --ui-tabs-nav-bg: var(--ui-color-surface, #ffffff);
    --ui-tabs-panel-bg: var(--ui-color-surface, #ffffff);
    --ui-tabs-border: var(--ui-color-border, #cbd5e1);
    --ui-tabs-text: var(--ui-color-text, #0f172a);
    --ui-tabs-muted: var(--ui-color-muted, #526175);
    --ui-tabs-accent: var(--ui-tabs-active-bg, var(--ui-color-primary, #2563eb));
    /* The accent as text: readable on the surface, unlike the accent fill itself (light amber, for one). */
    --ui-tabs-accent-text: var(--ui-color-accent-text, var(--ui-tabs-accent));
    /* Hover and selected text. Theme accent text (AA); the mix is the fallback. */
    --ui-tabs-accent-ink: var(--ui-color-accent-text, color-mix(in srgb, var(--ui-tabs-accent) 45%, var(--ui-color-text-strong, #0f172a)));
    --ui-tabs-active-text: var(--ui-tabs-accent-ink);
    --ui-tabs-focus: var(--ui-color-focus-ring, #2563eb);
    --ui-tabs-indicator-bg: color-mix(in srgb, var(--ui-tabs-accent) 16%, transparent);
    --ui-tabs-indicator-border: color-mix(in srgb, var(--ui-tabs-accent) 32%, transparent);
    --ui-tabs-indicator-shadow: none;
    --ui-tabs-indicator-transition: 220ms cubic-bezier(0.2, 0.9, 0.2, 1);

    --ui-tabs-shell-gap: 12px;
    --ui-tabs-nav-padding: 8px;
    --ui-tabs-nav-gap: 8px;
    --ui-tabs-tab-radius: 10px;
    --ui-tabs-tab-min-h: 38px;
    --ui-tabs-tab-pad-x: 14px;
    --ui-tabs-tab-font-size: 13px;
    --ui-tabs-radius: 12px;
    --ui-tabs-panel-padding: 14px;

    --ui-tabs-shadow: none;
    --ui-tabs-elevation: none;
    --ui-tabs-transition: 170ms cubic-bezier(0.22, 0.8, 0.2, 1);

    color-scheme: light dark;
    display: block;
    min-inline-size: 0;
    font-family: var(--ui-font-family, "Inter", "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
  }

  /* Other accents and the dark variant mix their own (before the variants). */
  :host([tone="success"]),
  :host([tone="warning"]),
  :host([tone="danger"]),
  :host([variant="contrast"]) {
    --ui-tabs-accent-ink: color-mix(in srgb, var(--ui-tabs-accent) 45%, var(--ui-color-text-strong, #0f172a));
  }

  .shell {
    min-inline-size: 0;
    display: grid;
    gap: var(--ui-tabs-shell-gap);
    color: var(--ui-tabs-text);
  }

  .nav {
    min-inline-size: 0;
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: var(--ui-tabs-nav-gap);
    padding: var(--ui-tabs-nav-padding);
    border: 1px solid var(--ui-tabs-border);
    border-radius: var(--ui-tabs-radius);
    background: var(--ui-tabs-nav-bg);
    box-shadow: var(--ui-tabs-elevation);
    position: relative;
    isolation: isolate;
    overflow-x: auto;
    scrollbar-width: thin;
    overscroll-behavior-x: contain;
  }

  .nav::-webkit-scrollbar {
    block-size: 6px;
  }

  .nav::-webkit-scrollbar-thumb {
    background: color-mix(in srgb, var(--ui-tabs-border) 70%, transparent);
    border-radius: 999px;
  }

  .tab {
    border: 1px solid transparent;
    background: transparent;
    color: var(--ui-tabs-muted);
    border-radius: var(--ui-tabs-tab-radius);
    min-block-size: var(--ui-tabs-tab-min-h);
    padding-inline: var(--ui-tabs-tab-pad-x);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font: 600 var(--ui-tabs-tab-font-size)/1.25 var(--ui-font-family, "Inter", "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    letter-spacing: 0.005em;
    cursor: pointer;
    white-space: nowrap;
    flex: 0 0 auto;
    position: relative;
    z-index: 1;
    transition:
      background-color var(--ui-tabs-transition),
      border-color var(--ui-tabs-transition),
      color var(--ui-tabs-transition),
      box-shadow var(--ui-tabs-transition),
      transform var(--ui-tabs-transition);
  }

  .tab:hover {
    background: color-mix(in srgb, var(--ui-tabs-accent) 10%, transparent);
    color: var(--ui-tabs-accent-ink);
  }

  .tab[aria-selected="true"] {
    color: var(--ui-tabs-active-text);
    background: color-mix(in srgb, var(--ui-tabs-accent) 14%, transparent);
    border-color: color-mix(in srgb, var(--ui-tabs-accent) 34%, transparent);
  }

  .tab:focus-visible {
    outline: none;
    box-shadow: 0 0 0 2px var(--ui-ring-color, var(--ui-tabs-focus));
  }

  .tab:active {
    transform: translateY(0.5px);
  }

  .tab[disabled] {
    opacity: 0.48;
    cursor: not-allowed;
    transform: none;
  }

  .tab[disabled]:hover {
    background: transparent;
    color: var(--ui-tabs-muted);
  }

  .tab-icon {
    font-size: 13px;
    line-height: 1;
  }

  .indicator {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 0;
    inline-size: var(--ui-tabs-indicator-w, 0px);
    block-size: var(--ui-tabs-indicator-h, 0px);
    transform: translate(var(--ui-tabs-indicator-x, 0px), var(--ui-tabs-indicator-y, 0px));
    border-radius: max(4px, calc(var(--ui-tabs-tab-radius) - 2px));
    background: var(--ui-tabs-indicator-bg);
    border: 1px solid var(--ui-tabs-indicator-border);
    box-shadow: var(--ui-tabs-indicator-shadow);
    opacity: 0;
    pointer-events: none;
    z-index: 0;
    transition:
      transform var(--ui-tabs-indicator-transition),
      inline-size var(--ui-tabs-indicator-transition),
      block-size var(--ui-tabs-indicator-transition),
      opacity 120ms ease;
  }

  :host([variant="indicator"]) .tab[aria-selected="true"],
  :host([variant="indicator-line"]) .tab[aria-selected="true"] {
    background: transparent;
    border-color: transparent;
    color: var(--ui-tabs-active-text);
  }

  :host([variant="indicator"]) .tab:hover,
  :host([variant="indicator-line"]) .tab:hover {
    background: transparent;
  }

  :host([variant="indicator"]) .nav[data-indicator-ready="true"] .indicator,
  :host([variant="indicator-line"]) .nav[data-indicator-ready="true"] .indicator {
    opacity: 1;
  }

  :host([variant="indicator-line"]) .indicator {
    background: var(--ui-tabs-accent);
    border: none;
    box-shadow: none;
    border-radius: 999px;
  }

  .panel-wrap {
    min-inline-size: 0;
    border: 1px solid var(--ui-tabs-border);
    border-radius: var(--ui-tabs-radius);
    background: var(--ui-tabs-panel-bg);
    box-shadow: var(--ui-tabs-elevation);
    padding: var(--ui-tabs-panel-padding);
  }

  .panel-wrap[hidden] {
    display: none;
  }

  .source-tabs {
    display: none;
  }

  :host([orientation="vertical"]) .shell {
    grid-template-columns: minmax(200px, 280px) minmax(0, 1fr);
    align-items: start;
  }

  /* A phone has no room for a panel beside a 200px column of tabs: it goes below them. */
  @media (max-width: 560px) {
    :host([orientation="vertical"]) .shell {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  :host([orientation="vertical"]) .nav {
    flex-direction: column;
    overflow-x: visible;
    overflow-y: auto;
    max-block-size: min(70vh, 520px);
  }

  :host([orientation="vertical"][stretched]) .tab {
    inline-size: 100%;
    justify-content: flex-start;
  }

  :host([stretched]:not([orientation="vertical"])) .tab {
    flex: 1;
  }

  :host(:not([variant])),
  :host([variant="default"]),
  :host([variant="underline"]),
  :host([variant="line"]) {
    --ui-tabs-shell-gap: 4px;
    --ui-tabs-nav-padding: 0px;
    --ui-tabs-nav-gap: 4px;
    --ui-tabs-tab-radius: var(--ui-radius, 6px);
    --ui-tabs-tab-min-h: 36px;
    --ui-tabs-tab-pad-x: 12px;
    --ui-tabs-tab-font-size: 14px;
    --ui-tabs-panel-padding: 12px;
    --ui-tabs-muted: var(--ui-color-text-secondary, var(--ui-color-muted, #526175));
    --ui-tabs-active-text: var(--ui-color-text-strong, var(--ui-color-text, #0f172a));
    --ui-tabs-line: var(--ui-color-accent-solid, var(--ui-tabs-accent));
  }

  :host([size="sm"]) {
    --ui-tabs-nav-padding: 6px;
    --ui-tabs-nav-gap: 6px;
    --ui-tabs-tab-min-h: 32px;
    --ui-tabs-tab-pad-x: 11px;
    --ui-tabs-tab-font-size: 12px;
    --ui-tabs-tab-radius: 8px;
    --ui-tabs-radius: 10px;
    --ui-tabs-panel-padding: 10px;
  }

  :host([size="lg"]) {
    --ui-tabs-nav-padding: 10px;
    --ui-tabs-nav-gap: 10px;
    --ui-tabs-tab-min-h: 42px;
    --ui-tabs-tab-pad-x: 16px;
    --ui-tabs-tab-font-size: 14px;
    --ui-tabs-tab-radius: 12px;
    --ui-tabs-radius: 14px;
    --ui-tabs-panel-padding: 16px;
  }

  :host([density="compact"]) {
    --ui-tabs-shell-gap: 8px;
    --ui-tabs-nav-padding: 4px;
    --ui-tabs-nav-gap: 4px;
    --ui-tabs-tab-min-h: 30px;
    --ui-tabs-tab-pad-x: 10px;
    --ui-tabs-tab-font-size: 12px;
    --ui-tabs-panel-padding: 10px;
  }

  :host([density="comfortable"]) {
    --ui-tabs-shell-gap: 14px;
    --ui-tabs-nav-padding: 10px;
    --ui-tabs-nav-gap: 10px;
    --ui-tabs-tab-min-h: 42px;
    --ui-tabs-tab-pad-x: 16px;
    --ui-tabs-tab-font-size: 14px;
    --ui-tabs-panel-padding: 16px;
  }

  :host([shape="square"]) {
    --ui-tabs-tab-radius: 6px;
    --ui-tabs-radius: 8px;
  }

  :host([shape="rounded"]) {
    --ui-tabs-tab-radius: 8px;
    --ui-tabs-radius: 10px;
  }

  :host([shape="pill"]) {
    --ui-tabs-tab-radius: 999px;
  }

  :host([elevation="none"]) {
    --ui-tabs-elevation: none;
  }

  :host([elevation="high"]) {
    --ui-tabs-elevation: 0 2px 4px rgba(15, 23, 42, 0.1), 0 18px 36px rgba(15, 23, 42, 0.14);
  }

  :host([variant="soft"]) {
    --ui-tabs-nav-bg: color-mix(in srgb, var(--ui-tabs-accent) 8%, var(--ui-color-surface, #ffffff));
    --ui-tabs-panel-bg: color-mix(in srgb, var(--ui-tabs-accent) 4%, var(--ui-color-surface, #ffffff));
    --ui-tabs-border: color-mix(in srgb, var(--ui-tabs-accent) 22%, var(--ui-color-border, #cbd5e1));
  }

  :host([variant="outline"]) {
    --ui-tabs-nav-bg: transparent;
    --ui-tabs-panel-bg: var(--ui-color-surface, #ffffff);
    --ui-tabs-border: color-mix(in srgb, var(--ui-tabs-accent) 42%, var(--ui-color-border, #cbd5e1));
    --ui-tabs-elevation: none;
  }

  :host([variant="outline"]) .tab[aria-selected="true"] {
    background: color-mix(in srgb, var(--ui-tabs-accent) 12%, transparent);
    border-color: color-mix(in srgb, var(--ui-tabs-accent) 56%, var(--ui-tabs-border));
  }

  :host([variant="solid"]) {
    --ui-tabs-nav-bg: var(--ui-tabs-accent);
    --ui-tabs-panel-bg: var(--ui-color-surface, #ffffff);
    --ui-tabs-border: color-mix(in srgb, var(--ui-tabs-accent) 76%, #0f172a 24%);
    --ui-tabs-muted: color-mix(in srgb, var(--ui-color-primary-foreground, var(--ui-color-foreground-on-primary, #ffffff)) 94%, transparent);
    --ui-tabs-active-text: var(--ui-tabs-accent-text);
    --ui-tabs-focus: color-mix(in srgb, var(--ui-color-primary-foreground, var(--ui-color-foreground-on-primary, #ffffff)) 72%, var(--ui-tabs-accent));
  }

  :host([variant="solid"]) .tab:hover {
    background: color-mix(in srgb, var(--ui-color-primary-foreground, var(--ui-color-foreground-on-primary, #ffffff)) 14%, transparent);
    color: var(--ui-color-primary-foreground, var(--ui-color-foreground-on-primary, #ffffff));
  }

  :host([variant="solid"]) .tab[aria-selected="true"] {
    background: var(--ui-color-surface, #ffffff);
    border-color: color-mix(in srgb, var(--ui-tabs-accent) 44%, var(--ui-tabs-border));
    color: var(--ui-tabs-active-text);
  }

  :host([variant="ghost"]) .nav,
  :host([variant="ghost"]) .panel-wrap {
    border-color: transparent;
    box-shadow: none;
    background: transparent;
  }

  :host([variant="ghost"]) .nav {
    padding-inline: 0;
  }

  :host([variant="ghost"]) .tab {
    border-color: transparent;
  }

  :host([variant="ghost"]) .tab[aria-selected="true"] {
    background: color-mix(in srgb, var(--ui-tabs-accent) 14%, transparent);
    border-color: transparent;
  }

  :host([variant="glass"]) .nav,
  :host([variant="glass"]) .panel-wrap {
    background: color-mix(in srgb, var(--ui-color-surface, #ffffff) 72%, transparent);
    border-color: color-mix(in srgb, var(--ui-tabs-border) 70%, transparent);
    -webkit-backdrop-filter: blur(10px);
    backdrop-filter: blur(10px);
  }

  /* The default look is a line: a hairline under the tabs and a 2px accent line under the selected one. */
  :host(:not([variant])) .nav,
  :host([variant="default"]) .nav,
  :host([variant="underline"]) .nav,
  :host([variant="line"]) .nav {
    border: 0;
    border-radius: 0;
    padding: 0;
    background: transparent;
    box-shadow: inset 0 -1px 0 var(--ui-color-line-subtle, var(--ui-tabs-border));
  }

  :host(:not([variant])) .tab,
  :host([variant="default"]) .tab,
  :host([variant="underline"]) .tab,
  :host([variant="line"]) .tab {
    border: 0;
    gap: 6px;
    font-weight: 500;
  }

  :host(:not([variant])) .tab::after,
  :host([variant="default"]) .tab::after,
  :host([variant="underline"]) .tab::after,
  :host([variant="line"]) .tab::after {
    content: '';
    position: absolute;
    inset-inline: 0;
    inset-block-end: 0;
    block-size: 2px;
    border-radius: 1px;
    background: transparent;
    transition: background-color var(--ui-tabs-transition);
  }

  :host(:not([variant])) .tab:hover,
  :host([variant="default"]) .tab:hover,
  :host([variant="underline"]) .tab:hover,
  :host([variant="line"]) .tab:hover {
    background: var(--ui-color-fill, color-mix(in srgb, var(--ui-tabs-accent) 10%, transparent));
    color: var(--ui-color-text-strong, var(--ui-tabs-active-text));
  }

  :host(:not([variant])) .tab[aria-selected="true"],
  :host([variant="default"]) .tab[aria-selected="true"],
  :host([variant="underline"]) .tab[aria-selected="true"],
  :host([variant="line"]) .tab[aria-selected="true"] {
    background: transparent;
    border: 0;
    color: var(--ui-tabs-active-text);
  }

  :host(:not([variant])) .tab[aria-selected="true"]::after,
  :host([variant="default"]) .tab[aria-selected="true"]::after,
  :host([variant="underline"]) .tab[aria-selected="true"]::after,
  :host([variant="line"]) .tab[aria-selected="true"]::after {
    background: var(--ui-tabs-line);
  }

  :host(:not([variant])) .tab:focus-visible,
  :host([variant="default"]) .tab:focus-visible,
  :host([variant="underline"]) .tab:focus-visible,
  :host([variant="line"]) .tab:focus-visible {
    outline: var(--ui-ring-width, 2px) solid var(--ui-ring-color, var(--ui-tabs-focus));
    outline-offset: -2px;
    box-shadow: none;
  }

  :host(:not([variant])) .panel-wrap,
  :host([variant="default"]) .panel-wrap,
  :host([variant="underline"]) .panel-wrap,
  :host([variant="line"]) .panel-wrap {
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    padding-inline: 2px;
  }

  :host([variant="segmented"]) .nav {
    background: color-mix(in srgb, var(--ui-color-surface-alt, #e2e8f0) 72%, var(--ui-color-surface, #ffffff));
    border-color: transparent;
    box-shadow: none;
  }

  :host([variant="segmented"]) .tab[aria-selected="true"] {
    background: var(--ui-color-surface, #ffffff);
    border-color: color-mix(in srgb, var(--ui-tabs-accent) 28%, var(--ui-color-border, #cbd5e1));
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  }

  :host([variant="cards"]) .nav,
  :host([variant="cards"]) .panel-wrap {
    border: none;
    box-shadow: none;
    background: transparent;
    padding: 0;
  }

  :host([variant="cards"]) .nav {
    gap: 10px;
  }

  :host([variant="cards"]) .tab {
    border-color: color-mix(in srgb, var(--ui-tabs-border) 80%, transparent);
    background: var(--ui-tabs-nav-bg);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  }

  :host([variant="cards"]) .tab[aria-selected="true"] {
    border-color: color-mix(in srgb, var(--ui-tabs-accent) 38%, var(--ui-tabs-border));
    box-shadow: 0 10px 24px color-mix(in srgb, var(--ui-tabs-accent) 18%, transparent);
  }

  :host([variant="minimal"]) .nav,
  :host([variant="minimal"]) .panel-wrap,
  :host([bare]) .nav,
  :host([bare]) .panel-wrap {
    border-color: transparent;
    box-shadow: none;
    background: transparent;
  }

  :host([bare]) .nav,
  :host([variant="minimal"]) .nav {
    padding-inline: 0;
  }

  :host([variant="contrast"]) {
    --ui-tabs-nav-bg: #111827;
    --ui-tabs-panel-bg: #0f172a;
    --ui-tabs-border: #334155;
    --ui-tabs-text: #e2e8f0;
    --ui-tabs-muted: #94a3b8;
    --ui-tabs-accent: var(--ui-tabs-active-bg, #93c5fd);
    --ui-tabs-active-text: #dbeafe;
    --ui-tabs-focus: var(--ui-color-accent-on-dark, #93c5fd);
    --ui-tabs-indicator-bg: color-mix(in srgb, var(--ui-color-accent-on-dark, #93c5fd) 24%, transparent);
    --ui-tabs-indicator-border: color-mix(in srgb, var(--ui-color-accent-on-dark, #93c5fd) 46%, transparent);
    --ui-tabs-indicator-shadow: 0 0 0 1px color-mix(in srgb, var(--ui-color-accent-on-dark, #93c5fd) 24%, transparent);
    --ui-tabs-shadow: 0 16px 34px rgba(2, 6, 23, 0.42), 0 32px 54px rgba(2, 6, 23, 0.4);
  }

  :host([tone="success"]) {
    --ui-tabs-accent: var(--ui-color-success, #15803d);
    --ui-tabs-accent-text: var(--ui-color-success-text, var(--ui-tabs-accent));
  }

  :host([tone="warning"]) {
    --ui-tabs-accent: var(--ui-color-warning, #b45309);
    --ui-tabs-accent-text: var(--ui-color-warning-text, var(--ui-tabs-accent));
  }

  :host([tone="danger"]) {
    --ui-tabs-accent: var(--ui-color-danger, #dc2626);
    --ui-tabs-accent-text: var(--ui-color-danger-text, var(--ui-tabs-accent));
  }

  :host([headless]) .nav,
  :host([headless]) .panel-wrap {
    display: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .tab,
    .nav {
      transition: none !important;
      scroll-behavior: auto !important;
    }
  }

  @media (prefers-contrast: more) {
    .nav,
    .panel-wrap {
      border-width: 2px;
      box-shadow: none;
    }
  }

  @media (forced-colors: active) {
    :host {
      --ui-tabs-nav-bg: Canvas;
      --ui-tabs-panel-bg: Canvas;
      --ui-tabs-border: CanvasText;
      --ui-tabs-text: CanvasText;
      --ui-tabs-muted: CanvasText;
      --ui-tabs-accent: Highlight;
      --ui-tabs-focus: Highlight;
      --ui-tabs-elevation: none;
    }

    .tab[aria-selected="true"] {
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }
  }
`;

// Marks an aria-label this element wrote on a panel (as opposed to one the author supplied).
const AUTO_PANEL_LABEL_ATTR = 'data-ui-tabs-auto-label';

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isTruthy(raw: string | null): boolean {
  if (raw == null) return false;
  const normalized = String(raw).toLowerCase();
  return normalized !== 'false' && normalized !== '0' && normalized !== 'off';
}

const RENDER_ATTRS = new Set([
  'aria-label',
  'aria-labelledby',
  'orientation',
  'activation',
  'headless',
  'variant',
  'size',
  'density',
  'tone',
  'stretched',
  'shape',
  'elevation',
  'bare'
]);

export class UITabs extends ElementBase {
  static get observedAttributes() {
    return [
      'selected',
      'value',
      'orientation',
      'activation',
      'headless',
      'variant',
      'size',
      'density',
      'tone',
      'stretched',
      'shape',
      'elevation',
      'loop',
      'bare',
      'aria-label',
      'aria-labelledby'
    ];
  }

  private _uid = `ui-tabs-${Math.random().toString(36).slice(2, 9)}`;
  private _observer: MutationObserver | null = null;
  private _resizeObserver: ResizeObserver | null = null;
  private _isSyncing = false;
  private _isSyncingSelectionAttributes = false;
  private _focusIndex = -1;
  private _renderedSignature: string | null = null;

  constructor() {
    super();
    this._onClick = this._onClick.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onWindowResize = this._onWindowResize.bind(this);
  }

  override connectedCallback(): void {
    super.connectedCallback();

    this.root.addEventListener('click', this._onClick as EventListener);
    this.root.addEventListener('keydown', this._onKeyDown as EventListener);

    this._observer = new MutationObserver(() => {
      if (this._isSyncing) return;
      // Panel content re-renders all the time (React re-renders, live data). Rebuilding the tab
      // buttons for those dropped keyboard focus to <body>, so only rebuild when the tabs
      // themselves changed; anything else just re-syncs selection and panels.
      if (this._renderedSignature != null && this._modelSignature(this._tabsModel()) === this._renderedSignature) {
        this._syncSelectionUi();
        return;
      }
      this.requestRender();
    });

    this._observer.observe(this, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['slot', 'data-label', 'data-value', 'data-icon', 'data-disabled', 'disabled', 'data-active', 'data-href']
    });

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this._syncSelectionUi());
      this._resizeObserver.observe(this);
    } else {
      window.addEventListener('resize', this._onWindowResize);
    }

    this._syncSelectionUi();
  }

  override disconnectedCallback(): void {
    this.root.removeEventListener('click', this._onClick as EventListener);
    this.root.removeEventListener('keydown', this._onKeyDown as EventListener);

    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }

    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    } else {
      window.removeEventListener('resize', this._onWindowResize);
    }

    super.disconnectedCallback();
  }

  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue) return;

    if (name === 'selected' || name === 'value') {
      if (!this._isSyncingSelectionAttributes) {
        this._syncSelectionUi();
      }
      return;
    }

    if (RENDER_ATTRS.has(name) && this.isConnected) {
      this.requestRender();
    }
  }

  get selected(): string {
    return this.getAttribute('selected') || '0';
  }

  set selected(next: string | number) {
    const normalized = String(next);
    if (!normalized) this.removeAttribute('selected');
    else this.setAttribute('selected', normalized);
  }

  // Direct children only: a slot only takes the host's own children, and a descendant query also
  // picked up the tabs and panels of a ui-tabs nested inside one of this element's panels.
  private _sourceTabs(): HTMLElement[] {
    return Array.from(this.children).filter((node) => node.getAttribute('slot') === 'tab') as HTMLElement[];
  }

  private _sourcePanels(): HTMLElement[] {
    return Array.from(this.children).filter((node) => node.getAttribute('slot') === 'panel') as HTMLElement[];
  }

  private _modelSignature(model: TabModel[]): string {
    return JSON.stringify(model.map((tab) => [tab.value, tab.label, tab.icon, tab.disabled]));
  }

  private _tabsModel(): TabModel[] {
    return this._sourceTabs().map((source, index) => {
      const value = source.getAttribute('data-value') || source.getAttribute('value') || String(index);
      const label = source.getAttribute('data-label') || source.textContent?.trim() || `Tab ${index + 1}`;
      const icon = source.getAttribute('data-icon') || '';
      const disabled = source.hasAttribute('disabled') || isTruthy(source.getAttribute('data-disabled'));
      const tabId = `${this._uid}-tab-${index}`;
      const panelId = `${this._uid}-panel-${index}`;
      const href = source.getAttribute('data-href') || source.getAttribute('href') || '';
      return { index, value, label, icon, disabled, tabId, panelId, href };
    });
  }

  private _resolveSelectedIndex(model: TabModel[]): number {
    if (!model.length) return -1;

    const selectedRaw = this.getAttribute('selected');
    const valueRaw = this.getAttribute('value');
    const sourceTabs = this._sourceTabs();

    let index = -1;

    if (selectedRaw != null && selectedRaw !== '') {
      const numeric = Number(selectedRaw);
      if (Number.isFinite(numeric)) index = Math.trunc(numeric);
      else index = model.findIndex((item) => item.value === selectedRaw);
    }

    if (index < 0 && valueRaw) {
      index = model.findIndex((item) => item.value === valueRaw);
    }

    if (index < 0) {
      index = model.findIndex((item, i) => !!sourceTabs[i]?.hasAttribute('data-active') && !item.disabled);
    }

    if (index < 0 || !model[index] || model[index].disabled) {
      index = model.findIndex((item) => !item.disabled);
    }

    return index;
  }

  private _syncSelectedAttributes(model: TabModel[], selectedIndex: number): void {
    const selected = model[selectedIndex];

    this._isSyncingSelectionAttributes = true;
    try {
      if (!selected) {
        this.removeAttribute('selected');
        this.removeAttribute('value');
        return;
      }

      if (this.getAttribute('selected') !== String(selectedIndex)) {
        this.setAttribute('selected', String(selectedIndex));
      }

      if (this.getAttribute('value') !== selected.value) {
        this.setAttribute('value', selected.value);
      }
    } finally {
      this._isSyncingSelectionAttributes = false;
    }
  }

  private _emit(name: string, model: TabModel[], selectedIndex: number): void {
    const tab = model[selectedIndex];
    if (!tab) return;

    const detail = {
      selected: selectedIndex,
      index: selectedIndex,
      value: tab.value,
      label: tab.label,
      tabId: tab.tabId,
      panelId: tab.panelId
    };

    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private _setSelectedByIndex(model: TabModel[], nextIndex: number, emitChange: boolean): void {
    const next = model[nextIndex];
    if (!next || next.disabled) return;

    const currentIndex = this._resolveSelectedIndex(model);
    if (currentIndex === nextIndex) {
      this._focusTab(nextIndex);
      return;
    }

    this._focusIndex = nextIndex;
    this.setAttribute('selected', String(nextIndex));
    this.setAttribute('value', next.value);

    if (emitChange) {
      this._emit('change', model, nextIndex);
      this._emit('select', model, nextIndex);
      // Route tabs (href): ask the app to navigate; without a listener that keeps the page, follow the
      // link. Use activation="manual" so arrow keys move focus without navigating.
      if (next.href) navigateTo(this, { href: next.href, index: nextIndex, value: next.value, label: next.label });
    }
  }

  private _syncSelectionUi(): void {
    if (!this.isConnected) return;
    if (!this.root.querySelector('.nav')) {
      this.requestRender();
      return;
    }

    const model = this._tabsModel();
    if (!model.length) return;

    const selectedIndex = this._resolveSelectedIndex(model);
    const focusIndex = this._resolveFocusIndex(model, selectedIndex);
    this._syncSelectedAttributes(model, selectedIndex);

    const buttons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('.tab'));
    buttons.forEach((button, index) => {
      const tab = model[index];
      if (!tab) return;

      const selectedState = index === selectedIndex;
      button.setAttribute('aria-selected', selectedState ? 'true' : 'false');
      button.setAttribute('aria-disabled', tab.disabled ? 'true' : 'false');

      if (tab.disabled) button.setAttribute('disabled', '');
      else button.removeAttribute('disabled');
    });
    syncRovingTabStops(buttons, buttons[focusIndex] || null, { activeAttribute: null });

    const selected = model[selectedIndex];
    this._syncIndicator(selectedIndex);
    // No aria-controls / aria-activedescendant: the tabs live in this element's shadow root and the
    // panels in the light DOM, so those references can never resolve (they were invalid ARIA).
    this._clearCrossRootReferences();
    if (selected) this._scrollSelectedTabIntoView(selectedIndex);

    this._syncPanels(model, selectedIndex);
  }

  private _syncIndicator(selectedIndex: number): void {
    const nav = this.root.querySelector('.nav') as HTMLElement | null;
    if (!nav) return;

    const variant = this.getAttribute('variant') || 'default';
    const usePillIndicator = variant === 'indicator';
    const useLineIndicator = variant === 'indicator-line';

    if (!usePillIndicator && !useLineIndicator) {
      nav.removeAttribute('data-indicator-ready');
      nav.style.removeProperty('--ui-tabs-indicator-x');
      nav.style.removeProperty('--ui-tabs-indicator-y');
      nav.style.removeProperty('--ui-tabs-indicator-w');
      nav.style.removeProperty('--ui-tabs-indicator-h');
      return;
    }

    const selectedTab = this.root.querySelector(`.tab[data-index="${selectedIndex}"]`) as HTMLElement | null;
    if (!selectedTab) {
      nav.removeAttribute('data-indicator-ready');
      return;
    }

    const orientation = this.getAttribute('orientation') === 'vertical' ? 'vertical' : 'horizontal';
    const rtl = getComputedStyle(this).direction === 'rtl';

    let x = selectedTab.offsetLeft;
    let y = selectedTab.offsetTop;
    let w = selectedTab.offsetWidth;
    let h = selectedTab.offsetHeight;

    if (usePillIndicator) {
      const inset = 2;
      x += inset;
      y += inset;
      w = Math.max(0, w - inset * 2);
      h = Math.max(0, h - inset * 2);
    } else if (orientation === 'vertical') {
      const thickness = 3;
      const inset = 5;
      y += inset;
      h = Math.max(8, h - inset * 2);
      w = thickness;
      x += rtl ? selectedTab.offsetWidth - thickness - 2 : 2;
    } else {
      const thickness = 2;
      const inset = 8;
      x += inset;
      w = Math.max(12, w - inset * 2);
      h = thickness;
      y += selectedTab.offsetHeight - thickness - 2;
    }

    nav.style.setProperty('--ui-tabs-indicator-x', `${x}px`);
    nav.style.setProperty('--ui-tabs-indicator-y', `${y}px`);
    nav.style.setProperty('--ui-tabs-indicator-w', `${w}px`);
    nav.style.setProperty('--ui-tabs-indicator-h', `${h}px`);
    nav.setAttribute('data-indicator-ready', 'true');
  }

  private _clearCrossRootReferences(): void {
    this.removeAttribute('aria-activedescendant');
    this.removeAttribute('aria-controls');
  }

  private _syncPanels(model: TabModel[], selectedIndex: number): void {
    const panels = this._sourcePanels();
    const panelWrap = this.root.querySelector('.panel-wrap') as HTMLElement | null;

    if (panelWrap) {
      if (!panels.length) panelWrap.setAttribute('hidden', '');
      else panelWrap.removeAttribute('hidden');
    }

    this._isSyncing = true;
    try {
      panels.forEach((panel, index) => {
        const tab = model[index];
        const active = index === selectedIndex;

        // Keep an id the author gave the panel (links and tests target it); only fill in a missing one.
        if (!panel.id || panel.id.startsWith(`${this._uid}-panel-`)) panel.id = tab?.panelId || `${this._uid}-panel-${index}`;
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('tabindex', active ? '0' : '-1');
        panel.setAttribute('aria-hidden', active ? 'false' : 'true');

        if (tab) {
          // The tabs live in this element's shadow root and the panels in the light DOM, so an
          // aria-labelledby pointing at the tab's id can never resolve (IDREFs do not cross
          // shadow boundaries) and the panel was exposed unnamed. Name it with the tab's text
          // instead, unless the author labelled the panel themselves.
          if (panel.getAttribute('aria-labelledby') === tab.tabId) panel.removeAttribute('aria-labelledby');
          const authorLabelled = panel.hasAttribute('aria-labelledby') ||
            (panel.hasAttribute('aria-label') && !panel.hasAttribute(AUTO_PANEL_LABEL_ATTR));
          if (!authorLabelled) {
            panel.setAttribute('aria-label', tab.label);
            panel.setAttribute(AUTO_PANEL_LABEL_ATTR, '');
          }
        }

        if (active) panel.removeAttribute('hidden');
        else panel.setAttribute('hidden', '');
      });
    } finally {
      this._isSyncing = false;
    }
  }

  private _resolveFocusIndex(model: TabModel[], selectedIndex: number): number {
    const resolved = resolveRovingFocusIndex(model, {
      activeIndex: this._focusIndex,
      selectedIndex,
      getDisabled: (item) => item.disabled
    });
    this._focusIndex = resolved;
    return resolved;
  }

  private _onWindowResize(): void {
    this._syncSelectionUi();
  }

  private _focusTab(index: number): void {
    this._focusIndex = index;
    const node = this.root.querySelector(`.tab[data-index="${index}"]`) as HTMLButtonElement | null;
    const buttons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('.tab'));
    syncRovingTabStops(buttons, node, { activeAttribute: null });
    focusRovingItem(node);
  }

  private _scrollSelectedTabIntoView(index: number): void {
    const nav = this.root.querySelector('.nav') as HTMLElement | null;
    const button = this.root.querySelector(`.tab[data-index="${index}"]`) as HTMLElement | null;
    if (!nav || !button) return;

    const shouldCenter = this.getAttribute('orientation') !== 'vertical';
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Scroll the tab strip only. button.scrollIntoView() also scrolls every scrollable ancestor, the page
    // included, so a page with tabs below the fold jumped down to them on load and on every resize.
    const navRect = nav.getBoundingClientRect();
    const tabRect = button.getBoundingClientRect();
    let left = nav.scrollLeft;
    let top = nav.scrollTop;
    if (nav.scrollWidth > nav.clientWidth) {
      if (shouldCenter) {
        left += tabRect.left - navRect.left - (nav.clientWidth - tabRect.width) / 2;
      } else if (tabRect.left < navRect.left) {
        left += tabRect.left - navRect.left;
      } else if (tabRect.right > navRect.right) {
        left += tabRect.right - navRect.right;
      }
    }
    if (nav.scrollHeight > nav.clientHeight) {
      if (tabRect.top < navRect.top) top += tabRect.top - navRect.top;
      else if (tabRect.bottom > navRect.bottom) top += tabRect.bottom - navRect.bottom;
    }
    if (left === nav.scrollLeft && top === nav.scrollTop) return;
    const behavior: ScrollBehavior = prefersReducedMotion ? 'auto' : 'smooth';
    if (typeof nav.scrollTo === 'function') nav.scrollTo({ left, top, behavior });
    else {
      nav.scrollLeft = left;
      nav.scrollTop = top;
    }
  }

  private _onClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const button = target?.closest('.tab') as HTMLButtonElement | null;
    if (!button || button.disabled) return;

    const index = Number(button.getAttribute('data-index'));
    if (!Number.isFinite(index)) return;

    const model = this._tabsModel();
    this._setSelectedByIndex(model, index, true);
  }

  private _onKeyDown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const button = target?.closest('.tab') as HTMLButtonElement | null;
    if (!button) return;

    const model = this._tabsModel();
    if (!model.length) return;

    const orientation = this.getAttribute('orientation') === 'vertical' ? 'vertical' : 'horizontal';
    const activation = this.getAttribute('activation') === 'manual' ? 'manual' : 'auto';
    const shouldLoop = !this.hasAttribute('loop') || isTruthy(this.getAttribute('loop'));
    const rtl = getComputedStyle(this).direction === 'rtl';

    const currentIndex = Number(button.getAttribute('data-index'));
    if (!Number.isFinite(currentIndex)) return;

    const moveFocus = (step: 1 | -1) => {
      const resolved = moveRovingFocusIndex(model, currentIndex, step, {
        wrap: shouldLoop,
        fallbackIndex: this._resolveFocusIndex(model, this._resolveSelectedIndex(model)),
        getDisabled: (item) => item.disabled
      });
      if (resolved == null) return;

      this._focusTab(resolved);
      if (activation === 'auto') {
        this._setSelectedByIndex(model, resolved, true);
      } else {
        this._emit('focus', model, resolved);
      }
    };

    if (
      (orientation === 'horizontal' && ((event.key === 'ArrowRight' && !rtl) || (event.key === 'ArrowLeft' && rtl))) ||
      (orientation === 'vertical' && event.key === 'ArrowDown')
    ) {
      event.preventDefault();
      moveFocus(1);
      return;
    }

    if (
      (orientation === 'horizontal' && ((event.key === 'ArrowLeft' && !rtl) || (event.key === 'ArrowRight' && rtl))) ||
      (orientation === 'vertical' && event.key === 'ArrowUp')
    ) {
      event.preventDefault();
      moveFocus(-1);
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      const firstIndex = getRovingFocusBoundaryIndex(model, 'first', (item) => item.disabled);
      if (firstIndex < 0) return;
      this._focusTab(firstIndex);
      if (activation === 'auto') this._setSelectedByIndex(model, firstIndex, true);
      else this._emit('focus', model, firstIndex);
      return;
    }

    if (event.key === 'End') {
      event.preventDefault();
      const lastIndex = getRovingFocusBoundaryIndex(model, 'last', (item) => item.disabled);
      if (lastIndex < 0) return;
      this._focusTab(lastIndex);
      if (activation === 'auto') this._setSelectedByIndex(model, lastIndex, true);
      else this._emit('focus', model, lastIndex);
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this._setSelectedByIndex(model, currentIndex, true);
    }
  }

  protected override render(): void {
    const model = this._tabsModel();
    const activeTab = this.root.activeElement as HTMLElement | null;
    const hadTabFocus = !!activeTab?.classList?.contains('tab');
    this._renderedSignature = this._modelSignature(model);
    const selectedIndex = this._resolveSelectedIndex(model);
    const focusIndex = this._resolveFocusIndex(model, selectedIndex);

    this._syncSelectedAttributes(model, selectedIndex);

    const orientation = this.getAttribute('orientation') === 'vertical' ? 'vertical' : 'horizontal';
    // aria-label on the host cannot reach the role="tablist" element inside the shadow root.
    const hostLabel = (this.getAttribute('aria-label') || '').trim();
    const hostLabelledBy = (this.getAttribute('aria-labelledby') || '').trim();
    const tablistNameAttrs =
      (hostLabel ? ` aria-label="${escapeHtml(hostLabel)}"` : '') +
      (hostLabelledBy ? ` aria-labelledby="${escapeHtml(hostLabelledBy)}"` : '');
    const nav = model
      .map((tab) => {
        const selectedState = tab.index === selectedIndex;
        const icon = tab.icon ? `<span class="tab-icon" aria-hidden="true">${escapeHtml(tab.icon)}</span>` : '';
        return `
          <button
            type="button"
            class="tab"
            part="tab"
            id="${tab.tabId}"
            role="tab"
            data-index="${tab.index}"
            aria-selected="${selectedState ? 'true' : 'false'}"
            aria-disabled="${tab.disabled ? 'true' : 'false'}"
            tabindex="${tab.index === focusIndex && !tab.disabled ? '0' : '-1'}"
            ${tab.disabled ? 'disabled' : ''}
          >
            ${icon}
            <span class="tab-label">${escapeHtml(tab.label)}</span>
          </button>
        `;
      })
      .join('');

    this.setContent(`
      <style>${style}</style>
      <section class="shell" part="shell">
        <div class="nav" role="tablist" aria-orientation="${orientation}"${tablistNameAttrs} part="nav">
          <span class="indicator" part="indicator" aria-hidden="true"></span>
          ${nav}
        </div>
        <div class="panel-wrap" part="panel-wrap" aria-live="polite">
          <slot name="panel"></slot>
        </div>
      </section>
      <slot class="source-tabs" name="tab"></slot>
    `);

    this._clearCrossRootReferences();

    this._syncIndicator(selectedIndex);
    this._syncPanels(model, selectedIndex);

    // The buttons were replaced: put focus back on the roving tab instead of letting it fall to <body>.
    if (hadTabFocus) {
      const next = this.root.querySelector(`.tab[data-index="${focusIndex}"]`) as HTMLElement | null;
      next?.focus({ preventScroll: true });
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ui-tabs')) {
  customElements.define('ui-tabs', UITabs);
}
