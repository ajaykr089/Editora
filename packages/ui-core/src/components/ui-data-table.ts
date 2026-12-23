import { ElementBase } from '../ElementBase';
import { navigateTo } from '../primitives/navigate';
import { numberAttribute } from '../primitives/number-attribute';

const style = `
  :host {
    display: block;
    /* A wide table scrolls inside its own frame. Without this a grid or flex parent grows to the table's width. */
    min-inline-size: 0;
    max-inline-size: 100%;
    --ui-data-table-radius: var(--base-card-radius, calc(var(--ui-radius, 6px) + 2px));
    --ui-data-table-border-color: var(--ui-color-line-subtle, var(--ui-color-border, rgba(15, 23, 42, 0.14)));
    --ui-data-table-border: 1px solid var(--ui-data-table-border-color);
    --ui-data-table-bg: var(--color-panel-solid, var(--ui-color-surface, #ffffff));
    --ui-data-table-shadow: none;
    --ui-data-table-empty-color: var(--ui-color-muted, #526175);
    --ui-data-table-summary-color: var(--ui-color-muted, #475569);
    --ui-data-table-text: var(--ui-color-text, #0f172a);
    --ui-data-table-header-text: var(--ui-color-text, #1e293b);
    --ui-data-table-header-bg: var(--ui-color-surface-subtle, var(--ui-color-surface-alt, #f8fafc));
    --ui-data-table-footer-text: var(--ui-color-text, #0f172a);
    --ui-data-table-footer-bg: var(--ui-color-surface-subtle, color-mix(in srgb, var(--ui-color-surface-alt, #f8fafc) 88%, var(--ui-color-surface, #ffffff)));
    --ui-data-table-cell-border: color-mix(in srgb, var(--ui-data-table-border-color) 58%, transparent);
    --ui-data-table-striped-bg: var(--ui-color-surface-subtle, color-mix(in srgb, var(--ui-color-surface-alt, #f8fafc) 82%, transparent));
    --ui-data-table-hover-bg: var(--ui-color-fill, color-mix(in srgb, var(--ui-color-primary, #2563eb) 12%, transparent));
    --ui-data-table-selected-bg: var(--ui-color-accent-fill, color-mix(in srgb, var(--ui-color-primary, #2563eb) 20%, transparent));
    --ui-data-table-sort-indicator: color-mix(in srgb, var(--ui-color-muted, #94a3b8) 80%, transparent);
    --ui-data-table-sort-active: var(--ui-color-primary, #2563eb);
    --ui-data-table-resize-handle: color-mix(in srgb, var(--ui-color-muted, #94a3b8) 70%, transparent);
    --ui-data-table-resize-handle-active: var(--ui-color-primary, #2563eb);
    --ui-data-table-duration: 160ms;
    --ui-data-table-ease: cubic-bezier(0.2, 0.9, 0.24, 1);
    --ui-data-table-state-bg: color-mix(in srgb, var(--ui-color-primary, #2563eb) 10%, transparent);
    --ui-data-table-state-border: color-mix(in srgb, var(--ui-data-table-border-color) 72%, transparent);
    --ui-data-table-state-text: color-mix(in srgb, var(--ui-data-table-text, #0f172a) 72%, transparent);
    --ui-data-table-loading-overlay: color-mix(in srgb, var(--ui-color-surface, #ffffff) 88%, transparent);
    --ui-data-table-focus-ring: var(--ui-color-focus-ring, #2563eb);
    color-scheme: light dark;
  }

  .frame {
    position: relative;
    overflow: auto;
    border: var(--ui-data-table-border);
    border-radius: var(--ui-data-table-radius);
    background: var(--ui-data-table-bg);
    box-shadow: var(--ui-data-table-shadow);
    transition: border-color var(--ui-data-table-duration) var(--ui-data-table-ease), box-shadow var(--ui-data-table-duration) var(--ui-data-table-ease);
  }

  .frame[data-scroll-region]:focus-visible {
    outline: var(--ui-ring-width, 2px) solid var(--ui-ring-color, var(--ui-data-table-focus-ring, #2563eb));
    outline-offset: -2px;
  }

  .frame::before {
    content: '';
    position: absolute;
    left: 1px;
    right: 1px;
    top: 0;
    height: 1px;
    border-radius: inherit;
    pointer-events: none;
    background: color-mix(in srgb, #ffffff 66%, transparent);
    opacity: 0.75;
    z-index: 2;
  }

  .statebar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;
    min-height: 30px;
    border-radius: 10px;
    border: 1px solid var(--ui-data-table-state-border);
    background: var(--ui-data-table-state-bg);
    color: var(--ui-data-table-state-text);
    padding: 0 12px;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.02em;
    line-height: 1.3;
  }

  .statebar[hidden] {
    display: none;
  }

  /* While loading, the overlay over the rows already says so: the bar stays for screen readers
     only, instead of a second copy of the same words above the table. */
  .statebar[data-state="loading"] {
    position: absolute;
    width: 1px;
    height: 1px;
    min-height: 0;
    margin: -1px;
    padding: 0;
    border: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .state-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: currentColor;
    opacity: 0.85;
    flex: 0 0 auto;
  }

  .loading-overlay {
    position: absolute;
    inset: 0;
    background: var(--ui-data-table-loading-overlay);
    backdrop-filter: blur(2px);
    z-index: 8;
    display: none;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }

  .loading-indicator {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: 34px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--ui-data-table-border-color) 86%, transparent);
    background: color-mix(in srgb, var(--ui-color-surface, #ffffff) 96%, transparent);
    color: var(--ui-data-table-text);
    padding: 0 12px 0 10px;
    font-size: 12px;
    font-weight: 600;
  }

  .loading-spinner {
    width: 14px;
    height: 14px;
    border-radius: 999px;
    border: 2px solid color-mix(in srgb, var(--ui-color-primary, #2563eb) 22%, transparent);
    border-top-color: var(--ui-color-primary, #2563eb);
    animation: ui-data-table-spin 700ms linear infinite;
  }

  /* The browser must not move the view to follow a row whose place is taken by room, or the other way round. */
  :host([row-offset]) .frame {
    overflow-anchor: none;
  }

  :host([virtualize]) .frame {
    max-height: var(--ui-data-table-virtual-height, 420px);
  }

  :host([shape="square"]) {
    --ui-data-table-radius: 6px;
  }

  :host([shape="soft"]) {
    --ui-data-table-radius: 20px;
  }

  :host([variant="flat"]) {
    --ui-data-table-shadow: none;
    --ui-data-table-bg: color-mix(in srgb, var(--ui-color-surface, #ffffff) 98%, transparent);
  }

  :host([variant="flat"]) .frame::before {
    display: none;
  }

  :host([variant="contrast"]) {
    --ui-data-table-bg: #0f172a;
    --ui-data-table-text: #e2e8f0;
    --ui-data-table-header-text: #f8fafc;
    --ui-data-table-header-bg: color-mix(in srgb, #1e293b 86%, #0f172a);
    --ui-data-table-border-color: #334155;
    --ui-data-table-cell-border: color-mix(in srgb, #64748b 52%, transparent);
    --ui-data-table-summary-color: #94a3b8;
    --ui-data-table-empty-color: #94a3b8;
    --ui-data-table-sort-indicator: #94a3b8;
    --ui-data-table-sort-active: var(--ui-color-accent-on-dark, #93c5fd);
    --ui-data-table-focus-ring: var(--ui-color-accent-on-dark, #93c5fd);
  }

  :host([elevation="none"]) {
    --ui-data-table-shadow: none;
  }

  :host([elevation="low"]) {
    --ui-data-table-shadow: 0 8px 20px rgba(15, 23, 42, 0.08);
  }

  :host([elevation="high"]) {
    --ui-data-table-shadow: 0 18px 46px rgba(15, 23, 42, 0.16);
  }

  /* The bar comes up when rows are selected; it sticks to the bottom of the window while the
     table is in view, so selecting a row near the top of a long table visibly does something. */
  .bulk {
    position: sticky;
    bottom: var(--ui-data-table-bulk-offset, 16px);
    z-index: 3;
    margin-top: 12px;
    border: var(--ui-data-table-border);
    border-radius: 14px;
    background:
      linear-gradient(180deg, color-mix(in srgb, var(--ui-color-surface, #ffffff) 98%, #ffffff 2%), color-mix(in srgb, var(--ui-color-surface, #ffffff) 96%, transparent)),
      color-mix(in srgb, var(--ui-color-surface, #ffffff) 95%, transparent);
    box-shadow: 0 10px 22px rgba(15, 23, 42, 0.09);
    padding: 8px 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 12px;
    color: var(--ui-data-table-summary-color);
  }

  .bulk[hidden] {
    display: none;
  }

  .bulk-count {
    font-weight: 600;
    color: var(--ui-data-table-text);
  }

  .bulk-actions {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .bulk-clear {
    border: 1px solid color-mix(in srgb, var(--ui-data-table-border-color) 76%, transparent);
    background: color-mix(in srgb, var(--ui-color-surface, #ffffff) 92%, transparent);
    color: var(--ui-data-table-text);
    border-radius: 999px;
    padding: 4px 10px;
    font-size: 12px;
    line-height: 1.2;
    cursor: pointer;
    transition: border-color 130ms ease, background-color 130ms ease;
  }

  .bulk-clear:hover {
    border-color: color-mix(in srgb, var(--ui-color-primary, #2563eb) 38%, var(--ui-data-table-border-color));
    background: color-mix(in srgb, var(--ui-color-primary, #2563eb) 11%, transparent);
  }

  .bulk-clear:focus-visible {
    outline: 2px solid var(--ui-color-focus-ring, #2563eb);
    outline-offset: 1px;
  }

  .empty {
    padding: 28px 16px;
    text-align: center;
    font-size: 13px;
    color: var(--ui-data-table-empty-color);
  }

  .empty::before {
    content: 'No records';
    display: block;
    margin-bottom: 6px;
    font-size: 15px;
    font-weight: 650;
    color: color-mix(in srgb, var(--ui-data-table-text, #0f172a) 86%, transparent);
    letter-spacing: 0.01em;
  }

  .meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    margin-top: 8px;
    color: var(--ui-data-table-summary-color);
    font-size: 12px;
    line-height: 1.4;
  }

  :host([state="loading"]) .loading-overlay,
  :host([loading]) .loading-overlay {
    display: flex;
  }

  :host([state="loading"]) {
    --ui-data-table-state-bg: color-mix(in srgb, #f59e0b 14%, transparent);
    --ui-data-table-state-border: color-mix(in srgb, #f59e0b 42%, var(--ui-data-table-border-color));
    --ui-data-table-state-text: var(--ui-color-warning-text, #92400e);
  }

  :host([state="error"]) {
    --ui-data-table-state-bg: color-mix(in srgb, #ef4444 13%, transparent);
    --ui-data-table-state-border: color-mix(in srgb, #ef4444 42%, var(--ui-data-table-border-color));
    --ui-data-table-state-text: var(--ui-color-danger-text, #b91c1c);
  }

  :host([state="success"]) {
    --ui-data-table-state-bg: color-mix(in srgb, #16a34a 13%, transparent);
    --ui-data-table-state-border: color-mix(in srgb, #16a34a 42%, var(--ui-data-table-border-color));
    --ui-data-table-state-text: var(--ui-color-success-text, #166534);
  }

  :host([state="error"]) .frame {
    border-color: color-mix(in srgb, #ef4444 34%, var(--ui-data-table-border-color));
  }

  :host([state="success"]) .frame {
    border-color: color-mix(in srgb, #16a34a 32%, var(--ui-data-table-border-color));
  }

  .summary {
    min-height: 1.2em;
  }

  :host([hide-summary]) .meta {
    margin-top: 0;
  }

  :host([hide-summary]) .summary {
    display: none;
  }

  :host([headless]) .frame {
    border: none;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }

  :host([headless]) .meta {
    display: none;
  }

  :host([headless]) .bulk {
    display: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .frame {
      transition: none !important;
    }

    .loading-spinner {
      animation: none !important;
    }

    .bulk-clear {
      transition: none !important;
    }
  }

  @media (prefers-contrast: more) {
    :host {
      --ui-data-table-border: 2px solid var(--ui-data-table-border-color);
      --ui-data-table-cell-border: var(--ui-data-table-border-color);
      --ui-data-table-hover-bg: color-mix(in srgb, var(--ui-color-primary, #2563eb) 22%, transparent);
      --ui-data-table-selected-bg: color-mix(in srgb, var(--ui-color-primary, #2563eb) 28%, transparent);
      --ui-data-table-shadow: none;
    }
  }

  @media (forced-colors: active) {
    :host {
      --ui-data-table-border: 1px solid CanvasText;
      --ui-data-table-bg: Canvas;
      --ui-data-table-shadow: none;
      --ui-data-table-text: CanvasText;
      --ui-data-table-header-text: CanvasText;
      --ui-data-table-header-bg: Canvas;
      --ui-data-table-footer-text: CanvasText;
      --ui-data-table-footer-bg: Canvas;
      --ui-data-table-cell-border: CanvasText;
      --ui-data-table-hover-bg: Highlight;
      --ui-data-table-selected-bg: Highlight;
      --ui-data-table-sort-indicator: CanvasText;
      --ui-data-table-sort-active: HighlightText;
      --ui-data-table-state-bg: Canvas;
      --ui-data-table-state-border: CanvasText;
      --ui-data-table-state-text: CanvasText;
      --ui-data-table-loading-overlay: Canvas;
    }

    .loading-indicator {
      forced-color-adjust: none;
      background: Canvas;
      color: CanvasText;
      border-color: CanvasText;
    }

    .loading-spinner {
      border-color: CanvasText;
      border-top-color: CanvasText;
    }
  }

  @keyframes ui-data-table-spin {
    to {
      transform: rotate(360deg);
    }
  }
`;

const lightDomStyle = `
  ui-data-table:not([headless]) > table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-size: 13px;
    color: var(--ui-data-table-text, #0f172a);
    /* Wide tables keep a minimum width and scroll; a table with a few columns fits a narrow card. */
    min-width: min(680px, var(--ui-data-table-fit-width, 680px));
    table-layout: fixed;
  }

  /* layout="auto": columns take the width their content needs (an ID column stays narrow, a name
     column grows) instead of an equal share. Long text then widens the table and it scrolls, so set
     widths on the th for columns that should truncate. Resizable or virtualized tables keep fixed
     columns: their widths must not jump as rows change. */
  /* The room for the rows that are not in the page is counted in rows of this height, so rows get it. */
  ui-data-table[virtualize][row-offset] > table > tbody > tr:not([data-virtual-spacer]) {
    height: var(--ui-data-table-window-row, 44px);
  }

  ui-data-table[layout="auto"]:not([headless]):not([resizable-columns]):not([virtualize]) > table {
    table-layout: auto;
  }

  ui-data-table[layout="auto"]:not([headless]):not([resizable-columns]):not([virtualize]) > table :is(th, td) {
    text-overflow: clip;
  }

  /* Numbers line up on the right: put data-align="end" on the column's th and td (or "center"). */
  ui-data-table:not([headless]) > table :is(th, td)[data-align="end"] {
    text-align: end;
    font-variant-numeric: tabular-nums;
  }

  ui-data-table:not([headless]) > table :is(th, td)[data-align="center"] {
    text-align: center;
  }

  ui-data-table:not([headless]) > table caption {
    caption-side: bottom;
    padding: 10px 14px 0;
    text-align: left;
    font-size: 12px;
    line-height: 1.4;
    color: color-mix(in srgb, var(--ui-data-table-text, #0f172a) 62%, transparent);
  }

  ui-data-table:not([headless]) > table thead th {
    text-align: left;
    padding: 12px 14px;
    color: var(--ui-data-table-header-text, #334155);
    font-weight: 600;
    letter-spacing: 0.01em;
    background: var(--ui-data-table-header-bg, linear-gradient(180deg, rgba(248, 250, 252, 0.98), rgba(241, 245, 249, 0.94)));
    border-bottom: 1px solid var(--ui-data-table-cell-border, rgba(15, 23, 42, 0.1));
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    vertical-align: middle;
    transition: background-color 130ms ease, color 130ms ease;
  }

  ui-data-table:not([headless]) > table tbody td {
    padding: 11px 14px;
    border-bottom: 1px solid var(--ui-data-table-cell-border, rgba(15, 23, 42, 0.08));
    vertical-align: middle;
    color: var(--ui-data-table-text, #0f172a);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: background-color 130ms ease, color 130ms ease;
  }

  ui-data-table:not([headless]) > table tfoot td,
  ui-data-table:not([headless]) > table tfoot th {
    padding: 11px 14px;
    border-top: 1px solid var(--ui-data-table-cell-border, rgba(15, 23, 42, 0.1));
    color: var(--ui-data-table-footer-text, var(--ui-data-table-text, #0f172a));
    background: var(--ui-data-table-footer-bg, color-mix(in srgb, var(--ui-color-surface-alt, #f8fafc) 88%, #ffffff));
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    vertical-align: middle;
  }

  ui-data-table:not([headless]) > table tbody td > * {
    max-width: 100%;
    min-width: 0;
  }

  ui-data-table:not([headless]) > table tbody tr {
    transition: transform 130ms ease;
  }

  ui-data-table[hover]:not([headless]) > table tbody tr:hover {
    transform: translateY(-0.5px);
  }

  ui-data-table:not([headless]) > table tbody tr:last-child td {
    border-bottom: none;
  }

  ui-data-table[compact]:not([headless]) > table thead th,
  ui-data-table[compact]:not([headless]) > table tbody td {
    padding-top: 8px;
    padding-bottom: 8px;
  }

  ui-data-table[striped]:not([headless]) > table tbody tr:nth-child(even) td {
    background: var(--ui-data-table-striped-bg, rgba(148, 163, 184, 0.08));
  }

  ui-data-table[hover]:not([headless]) > table tbody tr:hover td {
    background: var(--ui-data-table-hover-bg, rgba(37, 99, 235, 0.08));
  }

  ui-data-table[bordered]:not([headless]) > table thead th,
  ui-data-table[bordered]:not([headless]) > table tbody td {
    border-right: 1px solid var(--ui-data-table-cell-border, rgba(15, 23, 42, 0.08));
  }

  ui-data-table[bordered]:not([headless]) > table thead th:last-child,
  ui-data-table[bordered]:not([headless]) > table tbody td:last-child {
    border-right: none;
  }

  ui-data-table[sticky-header]:not([headless]) > table thead th {
    position: sticky;
    top: 0;
    z-index: 2;
    backdrop-filter: blur(4px);
  }

  ui-data-table[sticky-footer]:not([headless]) > table tfoot td,
  ui-data-table[sticky-footer]:not([headless]) > table tfoot th {
    position: sticky;
    bottom: 0;
    z-index: 2;
    backdrop-filter: blur(4px);
    box-shadow: inset 0 1px 0 var(--ui-data-table-cell-border, rgba(15, 23, 42, 0.1));
  }

  ui-data-table[sortable]:not([headless]) > table thead th[data-sortable="true"] {
    cursor: pointer;
    user-select: none;
    padding-right: 24px;
  }

  /* The sort arrows need a positioned heading. A sticky one is that already, and must stay sticky. */
  ui-data-table[sortable]:not([headless]):not([sticky-header]) > table thead th[data-sortable="true"]:not([data-pinned]) {
    position: relative;
  }

  ui-data-table[sortable]:not([headless]) > table thead th[data-sortable="true"]:hover {
    background: color-mix(in srgb, var(--ui-data-table-header-bg, #f8fafc) 84%, var(--ui-color-primary, #2563eb) 16%);
  }

  ui-data-table[draggable-columns]:not([headless]) > table thead th[data-draggable="true"] {
    cursor: grab;
  }

  ui-data-table[draggable-columns]:not([headless]) > table thead th[data-dragging="true"] {
    opacity: 0.62;
  }

  ui-data-table[draggable-columns]:not([headless]) > table thead th[data-drag-over="true"] {
    box-shadow: inset 0 -2px 0 rgba(37, 99, 235, 0.82);
  }

  ui-data-table[sortable]:not([headless]) > table thead th[data-sortable="true"]::after {
    content: "⇅";
    position: absolute;
    right: 8px;
    top: 50%;
    margin-top: -7px;
    font-size: 12px;
    line-height: 1;
    font-weight: 700;
    color: var(--ui-data-table-sort-indicator, #94a3b8);
    letter-spacing: 0;
  }

  ui-data-table[sortable]:not([headless]) > table thead th[aria-sort="ascending"]::after {
    content: "↑";
    letter-spacing: 0;
    color: var(--ui-data-table-sort-active, #2563eb);
  }

  ui-data-table[sortable]:not([headless]) > table thead th[aria-sort="descending"]::after {
    content: "↓";
    letter-spacing: 0;
    color: var(--ui-data-table-sort-active, #2563eb);
  }

  ui-data-table[selectable]:not([headless]) > table tbody tr {
    cursor: pointer;
  }

  ui-data-table[selectable]:not([headless]) > table tbody tr[data-selected="true"] td {
    background: var(--ui-data-table-selected-bg, rgba(37, 99, 235, 0.14));
  }

  ui-data-table[loading]:not([headless]) > table tbody {
    opacity: 0.7;
    pointer-events: none;
  }

  ui-data-table[state="loading"]:not([headless]) > table tbody {
    opacity: 0.7;
    pointer-events: none;
  }

  ui-data-table[resizable-columns]:not([headless]):not([sticky-header]) > table thead th[data-resizable="true"]:not([data-pinned]) {
    position: relative;
  }

  ui-data-table[resizable-columns]:not([headless]) > table thead th .resize-handle {
    position: absolute;
    inset-inline-end: -4px;
    top: 0;
    width: 8px;
    height: 100%;
    cursor: col-resize;
    background: transparent;
    border: none;
    padding: 0;
    z-index: 3;
  }

  ui-data-table[resizable-columns]:not([headless]) > table thead th .resize-handle::before {
    content: "";
    position: absolute;
    inset-inline-start: 3px;
    top: 18%;
    width: 1px;
    height: 64%;
    background: var(--ui-data-table-resize-handle, rgba(148, 163, 184, 0.5));
    transition: background 120ms ease;
  }

  ui-data-table[resizable-columns]:not([headless]) > table thead th .resize-handle:hover::before {
    background: var(--ui-data-table-resize-handle-active, rgba(37, 99, 235, 0.72));
  }

  ui-data-table:not([headless]) > table [data-pinned="left"],
  ui-data-table:not([headless]) > table [data-pinned="right"] {
    position: sticky;
    z-index: 3;
    background: var(--ui-data-table-bg, #fff);
  }

  ui-data-table:not([headless]) > table thead [data-pinned="left"],
  ui-data-table:not([headless]) > table thead [data-pinned="right"] {
    z-index: 4;
    background: var(--ui-data-table-header-bg, #f8fafc);
  }

  ui-data-table:not([headless]) > table tfoot [data-pinned="left"],
  ui-data-table:not([headless]) > table tfoot [data-pinned="right"] {
    z-index: 4;
    background: var(--ui-data-table-footer-bg, color-mix(in srgb, var(--ui-color-surface-alt, #f8fafc) 88%, #ffffff));
  }

  ui-data-table:not([headless]) > table [data-pinned="left"][data-pin-edge="true"] {
    box-shadow: 1px 0 0 var(--ui-data-table-cell-border, rgba(15, 23, 42, 0.08)), 8px 0 14px rgba(15, 23, 42, 0.08);
  }

  ui-data-table:not([headless]) > table [data-pinned="right"][data-pin-edge="true"] {
    box-shadow: -1px 0 0 var(--ui-data-table-cell-border, rgba(15, 23, 42, 0.08)), -8px 0 14px rgba(15, 23, 42, 0.08);
  }

  ui-data-table:not([headless]) > table tbody tr[data-href] {
    cursor: pointer;
  }

  ui-data-table:not([headless]) > table thead th:focus-visible,
  ui-data-table:not([headless]) > table tbody tr[tabindex="0"]:focus-visible {
    outline: 2px solid var(--ui-data-table-focus-ring, var(--ui-color-focus-ring, #2563eb));
    outline-offset: -2px;
  }

  @media (max-width: 800px) {
    ui-data-table:not([headless]) > table {
      min-width: min(620px, var(--ui-data-table-fit-width, 620px));
      font-size: 12px;
    }

    ui-data-table:not([headless]) > table thead th,
    ui-data-table:not([headless]) > table tbody td {
      padding-inline: 10px;
    }
  }

  @media (prefers-contrast: more) {
    ui-data-table:not([headless]) > table thead th,
    ui-data-table:not([headless]) > table tbody td {
      border-color: var(--ui-data-table-cell-border, currentColor);
    }
  }

  @media (forced-colors: active) {
    ui-data-table:not([headless]) > table thead th,
    ui-data-table:not([headless]) > table tbody td {
      forced-color-adjust: none;
      background: Canvas;
      color: CanvasText;
      border-color: CanvasText;
    }
    ui-data-table[hover]:not([headless]) > table tbody tr:hover td,
    ui-data-table[selectable]:not([headless]) > table tbody tr[data-selected="true"] td {
      background: Highlight;
      color: HighlightText;
    }
  }

  /* Detail rows (tr[data-detail-row] after a row, opened by its [data-row-toggle]). */
  /* The totals row's label lines up with its column's text, not centred as a th would be. */
  ui-data-table > table tfoot th[data-aggregate-label]:not([data-align]) {
    text-align: start;
  }
  ui-data-table:not([headless]) > table tbody tr[data-detail-row] > td {
    background: var(--ui-data-table-header-bg);
  }
  ui-data-table > table [data-row-toggle] {
    cursor: pointer;
  }

  /* Editable cells (data-editable on the column header): double-click, or Enter / F2, edits. */
  ui-data-table > table tbody td[data-editable-cell] {
    cursor: text;
  }
  ui-data-table > table tbody td[data-editable-cell]:focus-visible {
    outline: var(--ui-ring-width, 2px) solid var(--ui-ring-color, var(--ui-data-table-focus-ring, #2563eb));
    outline-offset: -2px;
  }
  ui-data-table > table tbody td[data-editing] {
    padding-block: 2px;
  }
  ui-data-table > table .ui-data-table-editor {
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: 6ch;
    margin: 0;
    padding: 3px 6px;
    border: 1px solid var(--ui-data-table-focus-ring, #2563eb);
    border-radius: 4px;
    background: var(--ui-color-surface, #ffffff);
    color: inherit;
    font: inherit;
  }
  ui-data-table > table .ui-data-table-editor:focus {
    outline: var(--ui-ring-width, 2px) solid var(--ui-ring-color, var(--ui-data-table-focus-ring, #2563eb));
    outline-offset: 1px;
  }
`;

function ensureDataTableLightDomStyle() {
  if (typeof document === 'undefined') return;
  const styleId = 'ui-data-table-light-dom-style';
  const existing = document.getElementById(styleId);
  if (existing) {
    if (existing.textContent !== lightDomStyle) {
      existing.textContent = lightDomStyle;
    }
    return;
  }
  const el = document.createElement('style');
  el.id = styleId;
  el.textContent = lightDomStyle;
  document.head.appendChild(el);
}

if (typeof document !== 'undefined') {
  ensureDataTableLightDomStyle();
}

function getCellText(cell: HTMLTableCellElement | undefined): string {
  if (!cell) return '';
  return (cell.textContent || '').replace(/\s+/g, ' ').trim();
}

function normalizeSortValue(value: string): string | number {
  const compact = value.replace(/,/g, '');
  if (/^-?\d+(\.\d+)?$/.test(compact)) return Number(compact);
  const parsedDate = Date.parse(value);
  if (!Number.isNaN(parsedDate) && /[-/]/.test(value)) return parsedDate;
  return value.toLowerCase();
}

type SortDirection = 'asc' | 'desc';
type DataTableState = 'idle' | 'loading' | 'error' | 'success';

/** Which rows an export takes. */
export type DataTableExportRows = 'filtered' | 'all' | 'selected' | 'page';

export interface DataTableExportOptions {
  /**
   * `'filtered'` (default): every row that passes the filter, on every page, in the current sort order.
   * `'all'`: every row, filtered or not. `'selected'`: the selected rows. `'page'`: the rows on the current page.
   */
  rows?: DataTableExportRows;
  /** `'visible'` (default) leaves out hidden columns; `'all'` includes them. */
  columns?: 'visible' | 'all';
}

export interface DataTableCsvOptions extends DataTableExportOptions {
  /** Include the header row. Default true. */
  header?: boolean;
  /** Field separator. Default `','`; `';'` suits Excel in locales that write decimals with a comma. */
  delimiter?: string;
  /**
   * Prefix cells that start with `=`, `+`, `-`, `@`, a tab or a carriage return with `'`, so a spreadsheet does not
   * run them as formulas (CSV injection). Plain numbers such as `-12.5` are left alone. Default true.
   */
  escapeFormulas?: boolean;
}

export interface DataTableExportData {
  /** Column keys (`data-key`, else from the header text). */
  keys: string[];
  /** Column headings as shown (`data-export-label` overrides). */
  headers: string[];
  /** One array of cell values per row, in column order. */
  rows: string[][];
}

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[-+]?(\d[\d,]*(\.\d+)?|\.\d+)(e[-+]?\d+)?%?$/i;

function columnKey(header: HTMLTableCellElement | undefined, index: number): string {
  const key = (header?.getAttribute('data-key') || getCellText(header || undefined) || `col_${index + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return key || `col_${index + 1}`;
}

/** A footer total: one of these on a header's `data-aggregate`. */
export type DataTableAggregate = 'sum' | 'avg' | 'min' | 'max' | 'count';
const AGGREGATES = new Set<string>(['sum', 'avg', 'min', 'max', 'count']);
let detailIds = 0;

export interface DataTableAggregateValue {
  type: DataTableAggregate;
  /** The total, or null when no row has a number in the column (`count` is never null). */
  value: number | null;
  /** The total as shown in the footer. */
  text: string;
}

/**
 * A cell's number: its `data-value`, else its text read as a number ("€1,200.50", "(12)", "45%", "1.234,5").
 * NaN when there is none.
 */
function cellNumber(cell: HTMLTableCellElement | undefined): number {
  if (!cell) return NaN;
  const explicit = cell.getAttribute('data-value');
  if (explicit !== null && explicit.trim() !== '') return Number(explicit);
  let text = getCellText(cell).replace(/[\s\u00A0\u202F]/g, '');
  if (!text) return NaN;
  const negative = /^\(.*\)$/.test(text) || /^[^\d]*-/.test(text);
  text = text.replace(/[^\d.,]/g, '');
  if (!text) return NaN;
  // "1.234,5" and "1234,5" write decimals with a comma; "1,234.5" and "1,234" group with it.
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(text) || /^\d+,\d{1,2}$/.test(text)) text = text.replace(/\./g, '').replace(',', '.');
  else text = text.replace(/,/g, '');
  const value = Number(text);
  return Number.isNaN(value) ? NaN : negative ? -value : value;
}

/**
 * Puts an edited value in a cell. A cell with one piece of text keeps its markup and only that text changes (so a
 * framework that rendered it still holds the same node); `data-value` follows when the cell has one.
 */
function setCellValue(cell: HTMLTableCellElement, value: string) {
  if (cell.hasAttribute('data-value')) cell.setAttribute('data-value', value);
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (node.data.trim() !== '') texts.push(node);
  }
  if (texts.length === 1) texts[0].data = value;
  else cell.textContent = value;
}

function formatAggregate(value: number | null, format: string, decimals: string | null, locale: string | undefined): string {
  if (value === null) return '';
  const options: Intl.NumberFormatOptions = {};
  const digits = decimals !== null && /^\d+$/.test(decimals) ? Number(decimals) : null;
  const [kind, currency] = format.split(':');
  if (kind === 'currency' && currency) {
    options.style = 'currency';
    options.currency = currency.toUpperCase();
  } else if (kind === 'percent') {
    options.style = 'unit';
    options.unit = 'percent';
  } else if (kind === 'integer') {
    options.maximumFractionDigits = 0;
  } else if (digits === null) {
    options.maximumFractionDigits = 2;
  }
  if (digits !== null) {
    options.minimumFractionDigits = digits;
    options.maximumFractionDigits = digits;
  }
  try {
    return new Intl.NumberFormat(locale, options).format(value);
  } catch {
    return String(value);
  }
}

function csvField(value: string, delimiter: string, escapeFormulas: boolean): string {
  let text = value;
  if (escapeFormulas && FORMULA_START.test(text) && !PLAIN_NUMBER.test(text)) text = `'${text}`;
  if (text.includes('"') || text.includes(delimiter) || /[\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

const DATA_TABLE_VISUAL_ONLY_ATTRS = new Set([
  'sticky-header',
  'sticky-footer',
  'striped',
  'hover',
  'compact',
  'bordered',
  'loading',
  'hide-summary',
  'state',
  'shape',
  'variant',
  'elevation'
]);

const DATA_TABLE_LIGHT_SYNC_ATTRS = new Set([
  'pagination-id',
  'bulk-actions-label',
  'bulk-clear-label',
  'state-text'
]);

export class UIDataTable extends ElementBase {
  static get observedAttributes() {
    return [
      'headless',
      'empty-text',
      'sortable',
      'selectable',
      'multi-select',
      'sticky-header',
      'sticky-footer',
      'striped',
      'hover',
      'compact',
      'bordered',
      'shape',
      'variant',
      'elevation',
      'loading',
      'state',
      'state-text',
      'filter-query',
      'filter-column',
      'filters',
      'pin-columns',
      'column-order',
      'draggable-columns',
      'resizable-columns',
      'bulk-actions-label',
      'bulk-clear-label',
      'virtualize',
      'row-height',
      'overscan',
      'page',
      'page-size',
      'pagination-id',
      'hide-summary',
      'server-side',
      'total-rows',
      'row-offset',
      'hidden-columns',
      'aggregate-label'
    ];
  }

  private _table: HTMLTableElement | null = null;
  private _observer: MutationObserver | null = null;
  private _sortColumnIndex = -1;
  private _sortDirection: SortDirection = 'asc';
  private _selectedRows = new Set<HTMLTableRowElement>();
  /** With `row-offset`: the ids of the selected rows, kept while the rows themselves come and go. */
  private _windowSelectedIds = new Set<string>();
  /** The cell being edited, its editor, and what it held before. */
  private _editing: {
    cell: HTMLTableCellElement;
    row: HTMLTableRowElement;
    header: HTMLTableCellElement;
    columnIndex: number;
    editor: HTMLInputElement | HTMLSelectElement;
    original: Node[];
    previous: string;
  } | null = null;
  /** The editable cell that holds the table's one Tab stop among editable cells. */
  private _activeEditableCell: HTMLTableCellElement | null = null;
  private _syncAfterEdit = false;
  private _isSyncing = false;
  private _isSettingPage = false;
  private _isSettingColumnOrder = false;
  private _page = 1;
  private _pageCount = 1;
  private _pageSize = 10;
  private _totalRows = 0;
  /** Rows on the current page in server-side mode; -1 otherwise. */
  private _serverRowCount = -1;
  private _filteredRows = 0;
  /** Where pagination-id is looked up and its change events are heard (the table's document or shadow root). */
  private _paginationRoot: Document | ShadowRoot | null = null;
  /** Watches for a pagination-id pager that is not in the page yet. */
  private _paginationWatcher: MutationObserver | null = null;
  private _resizeState: { columnIndex: number; startX: number; startWidth: number } | null = null;
  private _columnWidths = new Map<number, number>();
  private _frameEl: HTMLElement | null = null;
  private _scrollObserver: ResizeObserver | null = null;
  private _virtualRaf = 0;
  private _virtualTopSpacer: HTMLTableRowElement | null = null;
  private _virtualBottomSpacer: HTMLTableRowElement | null = null;
  private _dragColumnIndex = -1;
  private _dragOverColumnIndex = -1;
  private _ignoreHeaderClickUntil = 0;
  private _syncRaf = 0;
  private _virtualStart = -1;
  private _virtualEnd = -1;
  private _virtualVisibleTotal = -1;
  private _resizeRaf = 0;
  private _pendingResizeColumn = -1;
  private _pendingResizeWidth: number | null = null;

  constructor() {
    super();
    this._onClick = this._onClick.bind(this);
    this._onAuxClick = this._onAuxClick.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onDblClick = this._onDblClick.bind(this);
    this._onPaginationChange = this._onPaginationChange.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onFrameScroll = this._onFrameScroll.bind(this);
    this._onDragStart = this._onDragStart.bind(this);
    this._onDragOver = this._onDragOver.bind(this);
    this._onDrop = this._onDrop.bind(this);
    this._onDragEnd = this._onDragEnd.bind(this);
  }

  connectedCallback() {
    super.connectedCallback();
    ensureDataTableLightDomStyle();

    this.addEventListener('click', this._onClick as EventListener);
    this.addEventListener('auxclick', this._onAuxClick as EventListener);
    this.addEventListener('keydown', this._onKeyDown as EventListener);
    this.addEventListener('dblclick', this._onDblClick as EventListener);
    this.addEventListener('pointerdown', this._onPointerDown as EventListener);
    this.addEventListener('dragstart', this._onDragStart as EventListener);
    this.addEventListener('dragover', this._onDragOver as EventListener);
    this.addEventListener('drop', this._onDrop as EventListener);
    this.addEventListener('dragend', this._onDragEnd as EventListener);

    this._observer = new MutationObserver((records) => {
      if (this._isSyncing) return;
      // Putting the editor in a cell and taking it out again are the table's own changes.
      const editing = this._editing;
      if (editing && records.every((record) => editing.cell === record.target || editing.cell.contains(record.target))) return;
      this._queueSyncStructure();
    });
    this._observer.observe(this, {
      childList: true,
      subtree: true,
      characterData: true,
      // Footer totals follow the headers' settings (alignment included) and the cells' data-value. The table writes
      // these only when they change, so its own updates settle after one pass.
      attributes: true,
      attributeFilter: ['data-aggregate', 'data-aggregate-format', 'data-aggregate-decimals', 'data-align', 'data-value', 'data-editable', 'data-expanded']
    });

    this._syncPaginationBinding();
  }

  disconnectedCallback() {
    this.removeEventListener('click', this._onClick as EventListener);
    this.removeEventListener('auxclick', this._onAuxClick as EventListener);
    this.removeEventListener('keydown', this._onKeyDown as EventListener);
    this.removeEventListener('dblclick', this._onDblClick as EventListener);
    this.removeEventListener('pointerdown', this._onPointerDown as EventListener);
    this.removeEventListener('dragstart', this._onDragStart as EventListener);
    this.removeEventListener('dragover', this._onDragOver as EventListener);
    this.removeEventListener('drop', this._onDrop as EventListener);
    this.removeEventListener('dragend', this._onDragEnd as EventListener);
    window.removeEventListener('pointermove', this._onPointerMove as EventListener);
    window.removeEventListener('pointerup', this._onPointerUp as EventListener);
    this._resizeState = null;
    if (this._frameEl) {
      this._frameEl.removeEventListener('scroll', this._onFrameScroll as EventListener);
      this._frameEl = null;
    }
    if (this._virtualRaf) {
      cancelAnimationFrame(this._virtualRaf);
      this._virtualRaf = 0;
    }
    if (this._resizeRaf) {
      cancelAnimationFrame(this._resizeRaf);
      this._resizeRaf = 0;
    }
    this._pendingResizeColumn = -1;
    this._pendingResizeWidth = null;
    if (this._syncRaf) {
      cancelAnimationFrame(this._syncRaf);
      this._syncRaf = 0;
    }
    this._clearVirtualSpacers();
    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }
    this._detachPaginationListener();
    this._scrollObserver?.disconnect();
    this._scrollObserver = null;
    super.disconnectedCallback();
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null) {
    if (oldValue === newValue) return;
    if (name === 'column-order' && this._isSettingColumnOrder) return;
    if (name === 'page' && this._isSettingPage) return;

    if (name === 'headless') {
      this.requestRender();
      return;
    }

    if (name === 'empty-text') {
      this._syncEmptyText();
      return;
    }

    if (!this.isConnected) return;

    // Straight away: a layout before the room is made would find a shorter table and cut the scroll position to it.
    if (name === 'row-offset' && this._table && this._isWindowed()) this._sizeWindowRoom();

    if (DATA_TABLE_LIGHT_SYNC_ATTRS.has(name)) {
      if (name === 'pagination-id') {
        this._syncPaginationBinding();
      } else if (name === 'bulk-actions-label' || name === 'bulk-clear-label') {
        this._updateBulkActions();
      } else if (name === 'state-text') {
        this._syncStateBar();
      }
      return;
    }

    if (DATA_TABLE_VISUAL_ONLY_ATTRS.has(name)) {
      if (name === 'hide-summary') {
        this._updateSummary();
      } else if (name === 'state' || name === 'loading') {
        this._syncStateBar();
      }
      return;
    }

    if (name === 'filter-query' || name === 'filter-column' || name === 'filters') {
      this._syncStructure();
      this._dispatchFilterChange();
      return;
    }

    this._queueSyncStructure();
  }

  protected render() {
    if (this.hasAttribute('headless')) {
      this.setContent('<slot></slot>');
      this._syncStructure();
      return;
    }

    const emptyText = this.getAttribute('empty-text') || 'No data available.';
    this.setContent(`
      <style>${style}</style>
      <div class="statebar" part="state" hidden role="status" aria-live="polite">
        <span class="state-dot" aria-hidden="true"></span>
        <span class="state-text"></span>
      </div>
      <div class="frame" part="frame">
        <slot></slot>
        <div class="empty" part="empty" role="status" aria-live="polite" hidden>${emptyText}</div>
        <div class="loading-overlay" part="loading-overlay" aria-hidden="true">
          <div class="loading-indicator" part="loading-indicator">
            <span class="loading-spinner" aria-hidden="true"></span>
            <span class="loading-text">Updating data</span>
          </div>
        </div>
      </div>
      <div class="meta" part="meta">
        <span class="summary" part="summary" aria-live="polite"></span>
        <slot name="meta"></slot>
      </div>
      <div class="bulk" part="bulk" hidden>
        <span class="bulk-count" part="bulk-count" aria-live="polite"></span>
        <div class="bulk-actions" part="bulk-actions">
          <slot name="bulk-actions"></slot>
          <button type="button" class="bulk-clear" part="bulk-clear"></button>
        </div>
      </div>
    `);

    this._syncStructure();
    this._syncStateBar();
  }

  private _findTable(): HTMLTableElement | null {
    return this.querySelector('table');
  }

  private _queueSyncStructure() {
    if (!this.isConnected) return;
    // Filtering reads the cells' text, and the edited cell holds an editor: wait until the edit ends.
    if (this._editing) {
      this._syncAfterEdit = true;
      return;
    }
    if (this._syncRaf) return;
    this._syncRaf = requestAnimationFrame(() => {
      this._syncRaf = 0;
      this._syncStructure();
    });
  }

  /** A row's detail row (`data-detail-row`): shown under it, not a row of data. */
  private _isDetailRow(row: HTMLTableRowElement): boolean {
    return row.hasAttribute('data-detail-row');
  }

  private _isVirtualSpacerRow(row: HTMLTableRowElement): boolean {
    return row.hasAttribute('data-virtual-spacer');
  }

  private _clearVirtualSpacers() {
    if (this._virtualTopSpacer?.isConnected) this._virtualTopSpacer.remove();
    if (this._virtualBottomSpacer?.isConnected) this._virtualBottomSpacer.remove();
    this._virtualTopSpacer = null;
    this._virtualBottomSpacer = null;
    this._virtualStart = -1;
    this._virtualEnd = -1;
    this._virtualVisibleTotal = -1;
  }

  private _parseRowHeight(): number {
    const raw = Number(this.getAttribute('row-height') || 44);
    if (!Number.isFinite(raw) || raw < 20) return 44;
    return Math.round(raw);
  }

  private _parseOverscan(): number {
    const raw = Number(this.getAttribute('overscan') || 6);
    if (!Number.isFinite(raw) || raw < 0) return 6;
    return Math.max(0, Math.floor(raw));
  }

  private _state(): DataTableState {
    const raw = (this.getAttribute('state') || 'idle').trim().toLowerCase();
    if (raw === 'loading' || raw === 'error' || raw === 'success') return raw;
    if (this.hasAttribute('loading')) return 'loading';
    return 'idle';
  }

  private _stateText(state: DataTableState): string {
    const explicit = (this.getAttribute('state-text') || '').trim();
    if (explicit) return explicit;
    // "Refreshing" only when there are rows to refresh; the first load is "Loading".
    if (state === 'loading') return this._hasDataRows() ? 'Refreshing table data' : 'Loading table data';
    if (state === 'error') return 'Table data could not be loaded';
    if (state === 'success') return 'Table data is up to date';
    return '';
  }

  private _hasDataRows(): boolean {
    const body = this._table?.tBodies?.[0];
    if (!body) return false;
    return Array.from(body.rows).some(
      (row) => row !== this._virtualTopSpacer && row !== this._virtualBottomSpacer && !this._isDetailRow(row) && row.cells.length > 0
    );
  }

  private _syncStateBar() {
    const stateBar = this.root.querySelector('.statebar') as HTMLElement | null;
    const stateText = this.root.querySelector('.state-text') as HTMLElement | null;
    const loadingText = this.root.querySelector('.loading-text') as HTMLElement | null;
    const frame = this.root.querySelector('.frame') as HTMLElement | null;
    const table = this._table;
    if (!stateBar) return;

    const state = this._state();
    const visible = state !== 'idle';
    if (visible) stateBar.removeAttribute('hidden');
    else stateBar.setAttribute('hidden', '');
    stateBar.setAttribute('data-state', state);
    stateBar.setAttribute('aria-live', state === 'error' ? 'assertive' : 'polite');
    const label = this._stateText(state);
    if (stateText) stateText.textContent = label;
    if (loadingText) loadingText.textContent = this._stateText('loading');

    const busy = state === 'loading' ? 'true' : 'false';
    if (frame) frame.setAttribute('aria-busy', busy);
    if (table) table.setAttribute('aria-busy', busy);
  }

  private _isInteractionBlocked() {
    return this._state() === 'loading';
  }

  private _isInteractiveTarget(target: HTMLElement | null): boolean {
    if (!target) return false;
    const interactive = target.closest(
      'button, a[href], input, select, textarea, label, summary, details, [contenteditable=""], [contenteditable="true"], [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="menuitem"]'
    );
    if (!interactive) return false;
    if (interactive.classList.contains('resize-handle')) return false;
    return true;
  }

  private _headerKey(header: HTMLTableCellElement | undefined, fallbackIndex: number): string {
    if (!header) return `column-${fallbackIndex + 1}`;
    const key = (header.getAttribute('data-key') || '').trim();
    if (key) return key;
    const text = getCellText(header);
    if (text) return text.toLowerCase().replace(/\s+/g, '_');
    return `column-${fallbackIndex + 1}`;
  }

  private _currentColumnOrderString() {
    const headers = this._headerCells();
    return headers.map((header, index) => this._headerKey(header, index)).join(',');
  }

  private _setColumnOrderAttribute(order: string) {
    if ((this.getAttribute('column-order') || '') === order) return;
    this._isSettingColumnOrder = true;
    this.setAttribute('column-order', order);
    this._isSettingColumnOrder = false;
  }

  private _isRtl() {
    if (typeof window === 'undefined') return false;
    return getComputedStyle(this).direction === 'rtl';
  }

  private _parsePageSize(): number {
    const raw = Number(this.getAttribute('page-size') || 10);
    if (!Number.isFinite(raw) || raw < 1) return 10;
    return Math.floor(raw);
  }

  private _parsePage(): number {
    const raw = Number(this.getAttribute('page') || 1);
    if (!Number.isFinite(raw) || raw < 1) return 1;
    return Math.floor(raw);
  }

  private _parseFilterQuery(): string {
    return (this.getAttribute('filter-query') || '').trim().toLowerCase();
  }

  private _resolveFilterColumnIndex(headers: HTMLTableCellElement[]): number {
    const raw = (this.getAttribute('filter-column') || '').trim();
    if (!raw) return -1;
    const numeric = Number(raw);
    if (Number.isInteger(numeric) && numeric >= 0 && numeric < headers.length) {
      return numeric;
    }

    const lowered = raw.toLowerCase();
    for (let i = 0; i < headers.length; i += 1) {
      const th = headers[i];
      const key = (th.getAttribute('data-key') || '').toLowerCase();
      const text = getCellText(th).toLowerCase();
      if (key === lowered || text === lowered) return i;
    }
    return -1;
  }

  private _resolveColumnIndex(headers: HTMLTableCellElement[], raw: string | number): number {
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < headers.length) return raw;
    const token = String(raw || '').trim();
    if (!token) return -1;
    const numeric = Number(token);
    if (Number.isInteger(numeric) && numeric >= 0 && numeric < headers.length) return numeric;
    const lowered = token.toLowerCase();
    for (let i = 0; i < headers.length; i += 1) {
      const th = headers[i];
      const key = (th.getAttribute('data-key') || '').toLowerCase();
      const text = getCellText(th).toLowerCase();
      if (key === lowered || text === lowered || this._headerKey(th, i) === lowered) return i;
    }
    return -1;
  }

  private _parseFilters(headers: HTMLTableCellElement[]): Array<{ columnIndex: number; op: string; value: any }> {
    const raw = this.getAttribute('filters');
    if (!raw) return [];

    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const normalized: Array<{ columnIndex: number; op: string; value: any }> = [];
      parsed.forEach((entry) => {
        if (!entry || typeof entry !== 'object') return;
        const columnInput = (entry as any).column ?? (entry as any).field ?? (entry as any).key;
        const columnIndex = this._resolveColumnIndex(headers, columnInput);
        if (columnIndex < 0) return;
        const op = String((entry as any).op || (entry as any).operator || 'contains').trim().toLowerCase();
        normalized.push({ columnIndex, op, value: (entry as any).value });
      });
      return normalized;
    } catch {
      return [];
    }
  }

  private _normalizePinTokens(value: unknown): string[] {
    if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
    if (value == null) return [];
    return String(value)
      .split(',')
      .map((token) => token.trim())
      .filter(Boolean);
  }

  private _parsePinColumns(headers: HTMLTableCellElement[]): { left: number[]; right: number[] } {
    const raw = this.getAttribute('pin-columns');
    if (!raw) return { left: [], right: [] };

    const left = new Set<number>();
    const right = new Set<number>();
    const assign = (target: Set<number>, values: string[]) => {
      values.forEach((value) => {
        const index = this._resolveColumnIndex(headers, value);
        if (index >= 0) target.add(index);
      });
    };

    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        assign(left, this._normalizePinTokens((parsed as any).left));
        assign(right, this._normalizePinTokens((parsed as any).right));
        const leftArr = Array.from(left).sort((a, b) => a - b);
        const rightArr = Array.from(right).filter((index) => !left.has(index)).sort((a, b) => b - a);
        return { left: leftArr, right: rightArr };
      }
    } catch {
      // fallback to string parser below
    }

    const segments = raw.split(';').map((segment) => segment.trim()).filter(Boolean);
    segments.forEach((segment) => {
      const [sideRaw, valuesRaw] = segment.split(':');
      const side = (sideRaw || '').trim().toLowerCase();
      const values = this._normalizePinTokens(valuesRaw || '');
      if (side === 'left') assign(left, values);
      if (side === 'right') assign(right, values);
    });

    const leftArr = Array.from(left).sort((a, b) => a - b);
    const rightArr = Array.from(right).filter((index) => !left.has(index)).sort((a, b) => b - a);
    return { left: leftArr, right: rightArr };
  }

  private _setPageAttribute(page: number) {
    const normalized = Math.max(1, page);
    const current = this.getAttribute('page');
    if (current === String(normalized)) return;
    this._isSettingPage = true;
    this.setAttribute('page', String(normalized));
    this._isSettingPage = false;
  }

  private _bodyRows(): HTMLTableRowElement[] {
    if (!this._table) return [];
    const tbody = this._table.tBodies[0];
    if (!tbody) return [];
    return Array.from(tbody.rows).filter((row) => !this._isVirtualSpacerRow(row) && !this._isDetailRow(row));
  }

  private _headerCells(): HTMLTableCellElement[] {
    if (!this._table) return [];
    const firstHeaderRow = this._table.tHead?.rows[0];
    if (firstHeaderRow) {
      return Array.from(firstHeaderRow.cells).filter((cell) => cell.tagName.toLowerCase() === 'th') as HTMLTableCellElement[];
    }
    return Array.from(this._table.querySelectorAll('th')) as HTMLTableCellElement[];
  }

  private _clearPinnedColumns() {
    if (!this._table) return;
    this._table.querySelectorAll('[data-pinned]').forEach((cell) => {
      const el = cell as HTMLElement;
      el.removeAttribute('data-pinned');
      el.removeAttribute('data-pin-edge');
      el.style.left = '';
      el.style.right = '';
      el.style.zIndex = '';
    });
  }

  private _resolveColumnWidth(columnIndex: number, header: HTMLTableCellElement | undefined): number {
    const cached = this._columnWidths.get(columnIndex);
    if (typeof cached === 'number' && Number.isFinite(cached)) return Math.max(1, cached);
    const width = header?.getBoundingClientRect().width || header?.offsetWidth || 0;
    if (Number.isFinite(width) && width > 0) return width;
    return 120;
  }

  private _pinCell(cell: HTMLTableCellElement | undefined, side: 'left' | 'right', offsetPx: number, edge: boolean, header: boolean) {
    if (!cell) return;
    cell.setAttribute('data-pinned', side);
    if (edge) cell.setAttribute('data-pin-edge', 'true');
    else cell.removeAttribute('data-pin-edge');
    if (side === 'left') {
      cell.style.left = `${Math.max(0, Math.round(offsetPx))}px`;
      cell.style.right = '';
    } else {
      cell.style.right = `${Math.max(0, Math.round(offsetPx))}px`;
      cell.style.left = '';
    }
    cell.style.zIndex = header ? '4' : '3';
  }

  private _applyPinnedColumns() {
    if (!this._table) return;
    this._clearPinnedColumns();

    const headers = this._headerCells();
    if (!headers.length) return;
    const { left, right } = this._parsePinColumns(headers);
    if (!left.length && !right.length) return;

    const allRows = Array.from(this._table.rows).filter(
      (row) => !this._isVirtualSpacerRow(row as HTMLTableRowElement) && !this._isDetailRow(row as HTMLTableRowElement)
    );

    let leftOffset = 0;
    left.forEach((columnIndex, idx) => {
      const width = this._resolveColumnWidth(columnIndex, headers[columnIndex]);
      const edge = idx === left.length - 1;
      allRows.forEach((row, rowIndex) => {
        const cell = row.cells[columnIndex] as HTMLTableCellElement | undefined;
        this._pinCell(cell, 'left', leftOffset, edge, rowIndex === 0);
      });
      leftOffset += width;
    });

    let rightOffset = 0;
    right.forEach((columnIndex, idx) => {
      const width = this._resolveColumnWidth(columnIndex, headers[columnIndex]);
      const edge = idx === right.length - 1;
      allRows.forEach((row, rowIndex) => {
        const cell = row.cells[columnIndex] as HTMLTableCellElement | undefined;
        this._pinCell(cell, 'right', rightOffset, edge, rowIndex === 0);
      });
      rightOffset += width;
    });
  }

  private _applyColumnOrder() {
    if (!this._table) return;
    const order = (this.getAttribute('column-order') || '').trim();
    if (!order) return;

    const theadRow = this._table.tHead?.rows[0];
    const tbody = this._table.tBodies[0];
    if (!theadRow || !tbody) return;

    const headers = Array.from(theadRow.cells) as HTMLTableCellElement[];
    if (!headers.length) return;
    const tokens = order.split(',').map((token) => token.trim()).filter(Boolean);
    if (!tokens.length) return;

    const indices: number[] = [];
    const used = new Set<number>();
    const keyToIndex = new Map<string, number>();
    headers.forEach((header, index) => {
      const key = (header.getAttribute('data-key') || getCellText(header)).toLowerCase().trim();
      if (key) keyToIndex.set(key, index);
    });

    for (const token of tokens) {
      const numeric = Number(token);
      if (Number.isInteger(numeric) && numeric >= 0 && numeric < headers.length) {
        if (!used.has(numeric)) {
          used.add(numeric);
          indices.push(numeric);
        }
        continue;
      }
      const byKey = keyToIndex.get(token.toLowerCase());
      if (typeof byKey === 'number' && !used.has(byKey)) {
        used.add(byKey);
        indices.push(byKey);
      }
    }

    for (let i = 0; i < headers.length; i += 1) {
      if (!used.has(i)) indices.push(i);
    }

    const identity = indices.every((value, index) => value === index);
    if (identity) return;

    const orderedHeaders = indices.map((index) => headers[index]);
    orderedHeaders.forEach((cell) => theadRow.appendChild(cell));

    Array.from(tbody.rows).filter((row) => !this._isVirtualSpacerRow(row) && !this._isDetailRow(row)).forEach((row) => {
      const cells = Array.from(row.cells);
      const orderedCells = indices.map((index) => cells[index]).filter(Boolean);
      orderedCells.forEach((cell) => row.appendChild(cell));
    });

    this._columnWidths.clear();
  }

  private _moveColumn(sourceIndex: number, targetIndex: number): boolean {
    if (!this._table) return false;
    const theadRow = this._table.tHead?.rows[0];
    const tbody = this._table.tBodies[0];
    if (!theadRow || !tbody) return false;

    const headers = Array.from(theadRow.cells) as HTMLTableCellElement[];
    const columnCount = headers.length;
    if (!columnCount) return false;
    if (sourceIndex < 0 || sourceIndex >= columnCount) return false;
    if (targetIndex < 0 || targetIndex >= columnCount) return false;
    if (sourceIndex === targetIndex) return false;

    const order = Array.from({ length: columnCount }, (_, index) => index);
    const [moved] = order.splice(sourceIndex, 1);
    order.splice(targetIndex, 0, moved);

    const orderedHeaders = order.map((index) => headers[index]);
    orderedHeaders.forEach((cell) => theadRow.appendChild(cell));

    Array.from(tbody.rows)
      .filter((row) => !this._isVirtualSpacerRow(row) && !this._isDetailRow(row))
      .forEach((row) => {
        const cells = Array.from(row.cells);
        const orderedCells = order.map((index) => cells[index]).filter(Boolean);
        orderedCells.forEach((cell) => row.appendChild(cell));
      });

    const nextWidths = new Map<number, number>();
    order.forEach((oldIndex, newIndex) => {
      const width = this._columnWidths.get(oldIndex);
      if (typeof width === 'number') nextWidths.set(newIndex, width);
    });
    this._columnWidths = nextWidths;

    if (this._sortColumnIndex >= 0) {
      this._sortColumnIndex = order.indexOf(this._sortColumnIndex);
    }

    this._syncHeaderState();
    this._applyPinnedColumns();
    this._syncRowSelectionState();

    return true;
  }

  private _clearDragMarkers() {
    const headers = this._headerCells();
    headers.forEach((header) => {
      header.removeAttribute('data-dragging');
      header.removeAttribute('data-drag-over');
    });
    this._dragOverColumnIndex = -1;
  }

  private _emitColumnOrderChange(sourceIndex: number, targetIndex: number) {
    const order = this._currentColumnOrderString();
    this._setColumnOrderAttribute(order);
    this.dispatchEvent(
      new CustomEvent('column-order-change', {
        detail: {
          sourceIndex,
          targetIndex,
          order,
          keys: this._headerCells().map((header, index) => this._headerKey(header, index))
        },
        bubbles: true
      })
    );
  }

  private _focusHeaderAt(index: number) {
    const headers = this._headerCells();
    const next = headers[index];
    if (next) next.focus();
  }

  private _focusSelectableRow(currentRow: HTMLTableRowElement, delta: number) {
    const rows = this._bodyRows().filter((row) => !row.hidden);
    const currentIndex = rows.indexOf(currentRow);
    if (currentIndex < 0) return;
    const nextIndex = Math.min(rows.length - 1, Math.max(0, currentIndex + delta));
    const next = rows[nextIndex];
    if (next) next.focus();
  }

  private _headerKeyboardShortcuts(sortable: boolean, draggable: boolean) {
    const rtl = this._isRtl();
    const left = rtl ? 'ArrowRight' : 'ArrowLeft';
    const right = rtl ? 'ArrowLeft' : 'ArrowRight';
    const shortcuts = [left, right, 'Home', 'End'];
    if (sortable) shortcuts.push('Enter', 'Space');
    if (draggable) shortcuts.push(`Alt+${left}`, `Alt+${right}`);
    return shortcuts.join(' ');
  }

  /**
   * A frame that scrolls but holds nothing focusable (a loading or read-only table in a narrow
   * container) cannot be scrolled from the keyboard. Make it a focusable, named region while that is true.
   */
  /**
   * About 100px per visible column, so the fixed minimum width (680px, 620px on small screens)
   * only applies to tables wide enough to need it. Columns hidden by hidden-columns or by the
   * page's own CSS (a media query) do not count; this runs again when the frame resizes.
   */
  private _syncFitWidth() {
    if (!this._table) return;
    const visible = this._headerCells().filter((th) => !th.hidden && getComputedStyle(th).display !== 'none').length;
    const next = visible ? `${visible * 100}px` : '';
    if (this._table.style.getPropertyValue('--ui-data-table-fit-width') !== next) {
      if (next) this._table.style.setProperty('--ui-data-table-fit-width', next);
      else this._table.style.removeProperty('--ui-data-table-fit-width');
    }
  }

  private _syncScrollRegion() {
    this._syncFitWidth();
    const frame = this._frameEl;
    if (!frame) return;
    const scrolls = frame.scrollWidth > frame.clientWidth + 1 || frame.scrollHeight > frame.clientHeight + 1;
    const hasFocusable = !!this._table?.querySelector('[tabindex="0"], a[href], button, input, select, textarea');
    if (scrolls && !hasFocusable) {
      frame.setAttribute('tabindex', '0');
      frame.setAttribute('role', 'region');
      frame.setAttribute('data-scroll-region', '');
      const name = (this.getAttribute('aria-label') || '').trim();
      frame.setAttribute('aria-label', name ? `${name}, scrollable` : 'Scrollable table');
    } else if (frame.hasAttribute('data-scroll-region')) {
      frame.removeAttribute('tabindex');
      frame.removeAttribute('role');
      frame.removeAttribute('aria-label');
      frame.removeAttribute('data-scroll-region');
    }
  }

  private _watchScrollRegion() {
    this._scrollObserver?.disconnect();
    this._scrollObserver = null;
    if (!this._frameEl || typeof ResizeObserver === 'undefined') return;
    this._scrollObserver = new ResizeObserver(() => this._syncScrollRegion());
    this._scrollObserver.observe(this._frameEl);
    if (this._table) this._scrollObserver.observe(this._table);
  }

  private _syncStructure() {
    if (this._isSyncing) return;
    this._isSyncing = true;
    try {
      this._table = this._findTable();
      const frameEl = this.root.querySelector('.frame') as HTMLElement | null;
      if (this._frameEl !== frameEl) {
        if (this._frameEl) this._frameEl.removeEventListener('scroll', this._onFrameScroll as EventListener);
        this._frameEl = frameEl;
        if (this._frameEl) this._frameEl.addEventListener('scroll', this._onFrameScroll as EventListener, { passive: true });
        this._watchScrollRegion();
      }
      const emptyEl = this.root.querySelector('.empty') as HTMLElement | null;
      const summaryEl = this.root.querySelector('.summary') as HTMLElement | null;
      this._syncEmptyText();

      if (!this._table) {
        if (emptyEl) emptyEl.removeAttribute('hidden');
        if (summaryEl) summaryEl.textContent = '';
        this._clearSelectedRows();
        this._page = 1;
        this._pageCount = 1;
        this._totalRows = 0;
        this._filteredRows = 0;
        this._clearVirtualization(false);
        this._syncPaginationElement();
        this._syncStateBar();
        return;
      }

      if (emptyEl) emptyEl.setAttribute('hidden', '');

      if (!this._table.hasAttribute('data-ui-data-table')) {
        this._table.setAttribute('data-ui-data-table', 'true');
      }
      if (!this._table.hasAttribute('role')) {
        this._table.setAttribute('role', 'table');
      }

      this._applyColumnOrder();
      this._ensureAggregateRow();
      this._applyHiddenColumns();
      this._syncFitWidth();
      this._syncHeaderState();
      this._applyPinnedColumns();
      this._table.setAttribute('aria-colcount', String(this._headerCells().length || 0));
      this._applyPagination(false);
      if (emptyEl) {
        if (this._filteredRows > 0) {
          emptyEl.setAttribute('hidden', '');
        } else {
          this._syncEmptyText();
          emptyEl.removeAttribute('hidden');
        }
      }
      this._applyVirtualization(false);
      this._syncRowSelectionState();
      this._syncEditableCells();
      this._updateBulkActions();
      this._updateSummary();
      this._syncPaginationElement();
      this._syncStateBar();
    } finally {
      this._isSyncing = false;
    }
  }

  private _syncHeaderState() {
    const sortable = this.hasAttribute('sortable');
    const draggable = this.hasAttribute('draggable-columns');
    const resizable = this.hasAttribute('resizable-columns');
    const headerShortcuts = this._headerKeyboardShortcuts(sortable, draggable);
    const headers = this._headerCells();
    headers.forEach((th, index) => {
      th.setAttribute('data-col-index', String(index));
      th.setAttribute('scope', 'col');
      th.setAttribute('aria-colindex', String(index + 1));
      if (sortable || draggable) th.setAttribute('aria-keyshortcuts', headerShortcuts);
      else th.removeAttribute('aria-keyshortcuts');

      // A column can opt out with data-sort="false"; the select-all checkbox's column always does.
      const columnSortable = sortable && th.getAttribute('data-sort') !== 'false' && !th.querySelector('[data-select-all]');
      if (columnSortable) {
        th.setAttribute('data-sortable', 'true');
      } else {
        th.removeAttribute('data-sortable');
      }

      if (sortable || draggable) {
        if (!th.hasAttribute('tabindex')) th.setAttribute('tabindex', '0');
      } else if (th.getAttribute('tabindex') === '0') {
        th.removeAttribute('tabindex');
      }

      if (index === this._sortColumnIndex && sortable) {
        th.setAttribute('aria-sort', this._sortDirection === 'asc' ? 'ascending' : 'descending');
      } else if (sortable) {
        th.setAttribute('aria-sort', 'none');
      } else {
        th.removeAttribute('aria-sort');
      }

      if (draggable) {
        th.setAttribute('data-draggable', 'true');
        th.setAttribute('draggable', 'true');
        th.setAttribute('aria-description', 'Draggable column header');
      } else {
        th.removeAttribute('data-draggable');
        th.removeAttribute('draggable');
        th.removeAttribute('data-dragging');
        th.removeAttribute('data-drag-over');
        th.removeAttribute('aria-description');
      }

      if (resizable) {
        th.setAttribute('data-resizable', 'true');
        let handle = th.querySelector('.resize-handle') as HTMLButtonElement | null;
        if (!handle) {
          handle = document.createElement('button');
          handle.type = 'button';
          handle.className = 'resize-handle';
          handle.setAttribute('aria-hidden', 'true');
          handle.tabIndex = -1;
          th.appendChild(handle);
        }
        handle.setAttribute('data-col-index', String(index));
        const width = this._columnWidths.get(index);
        if (typeof width === 'number') {
          this._setColumnWidth(index, width, false);
        }
      } else {
        th.removeAttribute('data-resizable');
        const handle = th.querySelector('.resize-handle');
        if (handle) handle.remove();
      }
    });
  }

  /**
   * `server-side`: the rows in the table are the current page, already sorted and filtered by the
   * server. The table shows them as they are and still reports sort, filter and page changes for
   * the app to fetch the next set; `total-rows` gives the size of the whole result.
   */
  private _isServerSide(): boolean {
    return this.hasAttribute('server-side');
  }

  /**
   * The app has put only some of the rows in the page (`virtualize`, `server-side`, `total-rows` and `row-offset`, the
   * position of the first of them): the table makes room for the others and says which it wants as it is scrolled.
   */
  private _isWindowed(): boolean {
    return this._isServerSide() && ['virtualize', 'total-rows', 'row-offset'].every((name) => this.hasAttribute(name));
  }

  private _rowOffset(): number {
    return Math.max(0, Math.floor(numberAttribute(this.getAttribute('row-offset'), 0)));
  }

  private _applyServerPagination(rows: HTMLTableRowElement[], emitChange: boolean) {
    const desiredPage = this._parsePage();
    const totalAttr = this.getAttribute('total-rows');
    const total = Math.max(0, Math.floor(numberAttribute(totalAttr, Number.NaN)));
    const known = Number.isFinite(total);
    this._totalRows = known ? total : rows.length;
    this._filteredRows = this._totalRows;
    this._serverRowCount = rows.length;
    this._table?.setAttribute('aria-rowcount', String(this._totalRows));
    // The server holds the other pages: totals cover the rows the table has.
    this._updateAggregates(rows);
    queueMicrotask(() => this._syncDetailRows());
    const windowed = this._isWindowed();
    if (windowed) {
      this._pageCount = 1;
      this._page = 1;
    } else {
      this._pageCount = known ? Math.max(1, Math.ceil(total / this._pageSize)) : Math.max(1, desiredPage);
      this._page = Math.min(this._pageCount, Math.max(1, desiredPage));
      if (this._page !== desiredPage) this._setPageAttribute(this._page);
    }

    const start = windowed ? this._rowOffset() : (this._page - 1) * this._pageSize;
    rows.forEach((row, index) => {
      row.hidden = false;
      row.removeAttribute('data-hidden-by-filter');
      row.removeAttribute('data-hidden-by-page');
      row.setAttribute('aria-rowindex', String(start + index + 1));
    });

    if (emitChange) {
      const startDisplay = this._totalRows === 0 ? 0 : start + 1;
      this.dispatchEvent(
        new CustomEvent('page-change', {
          detail: {
            page: this._page,
            count: this._pageCount,
            pageSize: this._pageSize,
            total: this._totalRows,
            start: startDisplay,
            end: Math.min(start + this._pageSize, this._totalRows)
          },
          bubbles: true
        })
      );
    }
  }

  /** `hidden-columns`: column keys (data-key or header text) or 0-based indexes to hide. */
  private _applyHiddenColumns() {
    if (!this._table) return;
    const headers = this._headerCells();
    const raw = this.getAttribute('hidden-columns') || '';
    const hidden = new Set<number>();
    raw.split(',').map((token) => token.trim()).filter(Boolean).forEach((token) => {
      const index = this._resolveColumnIndex(headers, /^\d+$/.test(token) ? Number(token) : token);
      if (index >= 0) hidden.add(index);
    });
    Array.from(this._table.rows).forEach((row) => {
      if (this._isDetailRow(row as HTMLTableRowElement)) return;
      Array.from(row.cells).forEach((cell, index) => {
        if (hidden.has(index)) {
          cell.hidden = true;
          cell.setAttribute('data-column-hidden', '');
        } else if (cell.hasAttribute('data-column-hidden')) {
          cell.hidden = false;
          cell.removeAttribute('data-column-hidden');
        }
      });
    });
  }

  private _applyPagination(emitChange: boolean) {
    const rows = this._bodyRows();
    this._pageSize = this._parsePageSize();
    if (this._isServerSide()) {
      this._applyServerPagination(rows, emitChange);
      return;
    }
    this._serverRowCount = -1;
    this._totalRows = rows.length;

    const query = this._parseFilterQuery();
    const headers = this._headerCells();
    const filterColumnIndex = this._resolveFilterColumnIndex(headers);
    const filterRules = this._parseFilters(headers);
    const filteredRows = rows.filter((row) => this._rowMatchesFilter(row, query, filterColumnIndex, filterRules));
    this._filteredRows = filteredRows.length;
    this._table?.setAttribute('aria-rowcount', String(this._filteredRows));

    const desiredPage = this._parsePage();
    this._pageCount = Math.max(1, Math.ceil(filteredRows.length / this._pageSize));
    this._page = Math.min(this._pageCount, Math.max(1, desiredPage));
    if (this._page !== desiredPage) {
      this._setPageAttribute(this._page);
    }

    const start = (this._page - 1) * this._pageSize;
    const end = start + this._pageSize;
    this._updateAggregates(filteredRows);
    const filteredSet = new Set(filteredRows);
    rows.forEach((row) => {
      const matched = filteredSet.has(row);
      if (!matched) {
        row.hidden = true;
        row.setAttribute('data-hidden-by-filter', '');
        row.removeAttribute('data-hidden-by-page');
        row.removeAttribute('aria-rowindex');
      } else {
        row.removeAttribute('data-hidden-by-filter');
      }
    });

    filteredRows.forEach((row, index) => {
      const visible = index >= start && index < end;
      row.hidden = !visible;
      if (!visible) row.setAttribute('data-hidden-by-page', '');
      else row.removeAttribute('data-hidden-by-page');
      row.setAttribute('aria-rowindex', String(index + 1));
    });
    this._syncDetailRows();

    if (emitChange) {
      const total = filteredRows.length;
      const startDisplay = total === 0 ? 0 : start + 1;
      const endDisplay = Math.min(end, total);
      this.dispatchEvent(
        new CustomEvent('page-change', {
          detail: {
            page: this._page,
            count: this._pageCount,
            pageSize: this._pageSize,
            total,
            start: startDisplay,
            end: endDisplay
          },
          bubbles: true
        })
      );
    }
  }

  private _clearVirtualization(resetDisplay: boolean) {
    if (this._virtualRaf) {
      cancelAnimationFrame(this._virtualRaf);
      this._virtualRaf = 0;
    }
    this._clearVirtualSpacers();
    if (!resetDisplay) return;
    this._bodyRows().forEach((row) => {
      if (row.style.display === 'none') row.style.display = '';
      row.removeAttribute('data-hidden-by-virtual');
    });
  }

  private _ensureVirtualSpacer(type: 'top' | 'bottom'): HTMLTableRowElement | null {
    if (!this._table) return null;
    const tbody = this._table.tBodies[0];
    if (!tbody) return null;

    const existing = (type === 'top' ? this._virtualTopSpacer : this._virtualBottomSpacer);
    if (existing && existing.isConnected) return existing;

    const spacer = document.createElement('tr');
    spacer.setAttribute('data-virtual-spacer', type);
    spacer.setAttribute('aria-hidden', 'true');
    spacer.setAttribute('role', 'presentation');
    spacer.style.pointerEvents = 'none';

    const td = document.createElement('td');
    td.style.padding = '0';
    td.style.border = '0';
    td.style.height = '0px';
    td.style.lineHeight = '0';
    td.style.fontSize = '0';
    td.innerHTML = '&nbsp;';
    spacer.appendChild(td);

    if (type === 'top') {
      tbody.insertBefore(spacer, tbody.firstChild);
      this._virtualTopSpacer = spacer;
    } else {
      tbody.appendChild(spacer);
      this._virtualBottomSpacer = spacer;
    }

    return spacer;
  }

  private _setVirtualSpacerHeight(spacer: HTMLTableRowElement | null, px: number, columnCount: number) {
    if (!spacer) return;
    const td = spacer.cells[0] || spacer.appendChild(document.createElement('td'));
    if (td.colSpan !== Math.max(1, columnCount)) td.colSpan = Math.max(1, columnCount);
    td.style.padding = '0';
    td.style.border = '0';
    td.style.height = `${Math.max(0, Math.round(px))}px`;
    td.style.lineHeight = '0';
    td.style.fontSize = '0';
  }

  private _sizeWindowRoom() {
    const rows = this._bodyRows();
    const rowHeight = this._parseRowHeight();
    const first = this._rowOffset();
    const total = Math.max(0, Math.floor(numberAttribute(this.getAttribute('total-rows'), 0)));
    const columnCount = Math.max(1, this._headerCells().length || rows[0]?.cells.length || 1);
    this.style.setProperty('--ui-data-table-window-row', `${rowHeight}px`);
    this._setVirtualSpacerHeight(this._ensureVirtualSpacer('top'), first * rowHeight, columnCount);
    this._setVirtualSpacerHeight(this._ensureVirtualSpacer('bottom'), (total - first - rows.length) * rowHeight, columnCount);
  }

  /** Room above and below the rows the app has rendered, and an event when others are needed. Hides nothing. */
  private _applyWindow(emitEvent: boolean) {
    const rows = this._bodyRows();
    const total = this._totalRows;
    const rowHeight = this._parseRowHeight();
    const overscan = this._parseOverscan();
    const first = this._rowOffset();
    this._sizeWindowRoom();
    // The app adds rows at the end of the body, past the room below them.
    const tbody = this._table!.tBodies[0];
    const top = this._virtualTopSpacer;
    const bottom = this._virtualBottomSpacer;
    if (top && tbody.firstElementChild !== top) tbody.prepend(top);
    if (bottom && tbody.lastElementChild !== bottom) tbody.append(bottom);

    const viewport = this._frameEl!.clientHeight || rowHeight * 8;
    const scrollTop = this._frameEl!.scrollTop;
    // Fewer rows than before (a filter) can leave the scroll position past the end.
    const start = Math.max(0, Math.min(Math.floor(scrollTop / rowHeight), total - 1) - overscan);
    const end = Math.min(total, Math.ceil((scrollTop + viewport) / rowHeight) + overscan);
    if (this._virtualStart === start && this._virtualEnd === end && this._virtualVisibleTotal === total) return;
    this._virtualStart = start;
    this._virtualEnd = end;
    this._virtualVisibleTotal = total;
    // Also when nothing was scrolled: how many rows fit is known only once the table has its size.
    if (emitEvent || first > start || first + rows.length < end) this._emitVirtualRange(start, end, total);
  }

  private _emitVirtualRange(start: number, end: number, total: number) {
    this.dispatchEvent(
      new CustomEvent('virtual-range-change', {
        detail: { start, end: Math.max(start, end - 1), visible: Math.max(0, end - start), total },
        bubbles: true
      })
    );
  }

  private _applyVirtualization(emitEvent: boolean) {
    const virtualize = this.hasAttribute('virtualize');
    if (!this._isWindowed()) this.style.removeProperty('--ui-data-table-window-row');
    if (!virtualize || !this._frameEl || !this._table) {
      this._clearVirtualization(true);
      return;
    }

    if (this._isWindowed()) {
      this._applyWindow(emitEvent);
      return;
    }

    const activeRows = this._bodyRows().filter((row) => !row.hidden);
    if (!activeRows.length) {
      this._clearVirtualization(true);
      return;
    }

    const rowHeight = this._parseRowHeight();
    const overscan = this._parseOverscan();
    const viewport = this._frameEl.clientHeight || rowHeight * 8;
    const scrollTop = this._frameEl.scrollTop;

    const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const end = Math.min(activeRows.length, Math.ceil((scrollTop + viewport) / rowHeight) + overscan);
    const topPad = start * rowHeight;
    const bottomPad = Math.max(0, (activeRows.length - end) * rowHeight);

    const columnCount = Math.max(1, this._headerCells().length || activeRows[0]?.cells.length || 1);
    const topSpacer = this._ensureVirtualSpacer('top');
    const bottomSpacer = this._ensureVirtualSpacer('bottom');
    this._setVirtualSpacerHeight(topSpacer, topPad, columnCount);
    this._setVirtualSpacerHeight(bottomSpacer, bottomPad, columnCount);

    const setRowVirtualVisibility = (row: HTMLTableRowElement, visible: boolean) => {
      if (visible) {
        if (row.style.display === 'none') row.style.display = '';
        row.removeAttribute('data-hidden-by-virtual');
      } else {
        if (row.style.display !== 'none') row.style.display = 'none';
        row.setAttribute('data-hidden-by-virtual', '');
      }
    };

    const canDiff =
      this._virtualStart >= 0 &&
      this._virtualEnd >= this._virtualStart &&
      this._virtualVisibleTotal === activeRows.length;

    if (!canDiff) {
      activeRows.forEach((row, index) => {
        setRowVirtualVisibility(row, index >= start && index < end);
      });
    } else {
      const prevStart = this._virtualStart;
      const prevEnd = this._virtualEnd;

      for (let index = prevStart; index < Math.min(start, prevEnd); index += 1) {
        const row = activeRows[index];
        if (row) setRowVirtualVisibility(row, false);
      }

      for (let index = start; index < Math.min(prevStart, end); index += 1) {
        const row = activeRows[index];
        if (row) setRowVirtualVisibility(row, true);
      }

      for (let index = Math.max(end, prevStart); index < prevEnd; index += 1) {
        const row = activeRows[index];
        if (row) setRowVirtualVisibility(row, false);
      }

      for (let index = Math.max(prevEnd, start); index < end; index += 1) {
        const row = activeRows[index];
        if (row) setRowVirtualVisibility(row, true);
      }
    }

    this._virtualStart = start;
    this._virtualEnd = end;
    this._virtualVisibleTotal = activeRows.length;

    if (emitEvent) this._emitVirtualRange(start, end, activeRows.length);
  }

  private _updateSummary() {
    const summaryEl = this.root.querySelector('.summary') as HTMLElement | null;
    if (!summaryEl) return;
    const total = this._totalRows;
    const filtered = this._filteredRows;
    if (!total || !filtered) {
      summaryEl.textContent = 'No records';
      return;
    }
    if (this._isWindowed()) {
      summaryEl.textContent = `${total} records`;
      return;
    }
    const start = (this._page - 1) * this._pageSize + 1;
    const pageEnd = this._serverRowCount >= 0 ? start - 1 + this._serverRowCount : this._page * this._pageSize;
    const end = Math.min(pageEnd, filtered);
    if (filtered === total) {
      summaryEl.textContent = `Showing ${start}-${end} of ${total}`;
      return;
    }
    summaryEl.textContent = `Showing ${start}-${end} of ${filtered} filtered records (${total} total)`;
  }

  private _syncEmptyText() {
    const emptyEl = this.root.querySelector('.empty') as HTMLElement | null;
    if (!emptyEl) return;

    const hasFilter = !!this._parseFilterQuery();
    if (this._table && this._filteredRows === 0 && hasFilter) {
      emptyEl.textContent = 'No matching records.';
      return;
    }

    emptyEl.textContent = this.getAttribute('empty-text') || 'No data available.';
  }

  private _dispatchFilterChange() {
    this.dispatchEvent(
      new CustomEvent('filter-change', {
        detail: {
          query: this.getAttribute('filter-query') || '',
          filters: this.getAttribute('filters') || '',
          total: this._totalRows,
          filtered: this._filteredRows,
          page: this._page,
          count: this._pageCount
        },
        bubbles: true
      })
    );
  }

  private _parseComparable(value: string): string | number {
    const compact = value.replace(/,/g, '').trim();
    if (/^-?\d+(\.\d+)?$/.test(compact)) return Number(compact);
    return value.toLowerCase();
  }

  private _rulePasses(cellText: string, rule: { op: string; value: any }): boolean {
    const op = rule.op;
    const value = rule.value;
    const normalized = cellText.trim();
    const lower = normalized.toLowerCase();
    if (op === 'empty') return normalized.length === 0;
    if (op === 'notempty' || op === 'not-empty') return normalized.length > 0;

    if (op === 'equals' || op === 'eq') return lower === String(value ?? '').toLowerCase();
    if (op === 'neq' || op === 'not-equals') return lower !== String(value ?? '').toLowerCase();
    if (op === 'startswith' || op === 'starts-with') return lower.startsWith(String(value ?? '').toLowerCase());
    if (op === 'endswith' || op === 'ends-with') return lower.endsWith(String(value ?? '').toLowerCase());
    if (op === 'in') {
      const list = Array.isArray(value)
        ? value.map((item) => String(item).toLowerCase())
        : String(value ?? '')
            .split(',')
            .map((item) => item.trim().toLowerCase())
            .filter(Boolean);
      return list.includes(lower);
    }

    if (op === 'gt' || op === 'gte' || op === 'lt' || op === 'lte' || op === 'between') {
      const subject = this._parseComparable(normalized);
      if (typeof subject !== 'number') return false;
      if (op === 'between') {
        const range = Array.isArray(value) ? value : String(value ?? '').split(',');
        const min = Number(range[0]);
        const max = Number(range[1]);
        if (!Number.isFinite(min) || !Number.isFinite(max)) return false;
        return subject >= Math.min(min, max) && subject <= Math.max(min, max);
      }
      const target = Number(value);
      if (!Number.isFinite(target)) return false;
      if (op === 'gt') return subject > target;
      if (op === 'gte') return subject >= target;
      if (op === 'lt') return subject < target;
      return subject <= target;
    }

    return lower.includes(String(value ?? '').toLowerCase());
  }

  private _rowMatchesFilter(
    row: HTMLTableRowElement,
    query: string,
    columnIndex: number,
    rules: Array<{ columnIndex: number; op: string; value: any }>
  ): boolean {
    if (query) {
      const haystack = columnIndex >= 0
        ? getCellText(row.cells[columnIndex])
        : Array.from(row.cells).map((cell) => getCellText(cell)).join(' ');
      if (!haystack) return false;

      const value = haystack.toLowerCase();
      const tokens = query.split(/\s+/).filter(Boolean);
      if (tokens.length && !tokens.every((token) => value.includes(token))) return false;
    }

    if (!rules.length) return true;
    return rules.every((rule) => {
      const cell = row.cells[rule.columnIndex];
      return this._rulePasses(getCellText(cell), rule);
    });
  }

  private _setColumnWidth(columnIndex: number, width: number, emitEvent = true) {
    if (!this._table) return;
    const nextWidth = Math.max(72, Math.round(width));
    this._columnWidths.set(columnIndex, nextWidth);

    const rows = Array.from(this._table.rows).filter((row) => !this._isDetailRow(row as HTMLTableRowElement));
    rows.forEach((row) => {
      const cell = row.cells[columnIndex] as HTMLTableCellElement | undefined;
      if (!cell) return;
      cell.style.width = `${nextWidth}px`;
      cell.style.minWidth = `${nextWidth}px`;
      cell.style.maxWidth = `${nextWidth}px`;
      cell.style.boxSizing = 'border-box';
    });

    if (!emitEvent) return;
    this._applyPinnedColumns();
    const header = this._headerCells()[columnIndex];
    this.dispatchEvent(
      new CustomEvent('column-resize', {
        detail: {
          columnIndex,
          key: header?.getAttribute('data-key') || getCellText(header) || `column-${columnIndex + 1}`,
          width: nextWidth
        },
        bubbles: true
      })
    );
  }

  private _onPointerDown(event: PointerEvent) {
    if (!this.hasAttribute('resizable-columns')) return;
    if (!this._table) return;
    const target = event.target as HTMLElement;
    const handle = target.closest('.resize-handle') as HTMLElement | null;
    if (!handle || !this._table.contains(handle)) return;

    const columnIndex = Number(handle.getAttribute('data-col-index'));
    if (!Number.isInteger(columnIndex) || columnIndex < 0) return;

    const header = this._headerCells()[columnIndex];
    if (!header) return;

    event.preventDefault();
    const startWidth = header.getBoundingClientRect().width;
    this._resizeState = {
      columnIndex,
      startX: event.clientX,
      startWidth
    };

    window.addEventListener('pointermove', this._onPointerMove as EventListener);
    window.addEventListener('pointerup', this._onPointerUp as EventListener);
  }

  private _onPointerMove(event: PointerEvent) {
    if (!this._resizeState) return;
    const delta = event.clientX - this._resizeState.startX;
    const adjustedDelta = this._isRtl() ? -delta : delta;
    this._pendingResizeColumn = this._resizeState.columnIndex;
    this._pendingResizeWidth = this._resizeState.startWidth + adjustedDelta;
    this._setColumnWidth(this._pendingResizeColumn, this._pendingResizeWidth, false);
  }

  private _onPointerUp() {
    if (!this._resizeState) return;
    const state = this._resizeState;
    this._resizeState = null;
    if (this._resizeRaf) {
      cancelAnimationFrame(this._resizeRaf);
      this._resizeRaf = 0;
    }
    if (this._pendingResizeColumn === state.columnIndex && this._pendingResizeWidth != null) {
      this._setColumnWidth(state.columnIndex, this._pendingResizeWidth, false);
    }
    this._pendingResizeColumn = -1;
    this._pendingResizeWidth = null;
    window.removeEventListener('pointermove', this._onPointerMove as EventListener);
    window.removeEventListener('pointerup', this._onPointerUp as EventListener);

    const header = this._headerCells()[state.columnIndex];
    if (!header) return;
    const width = header.getBoundingClientRect().width;
    this._setColumnWidth(state.columnIndex, width, true);
  }

  private _onFrameScroll() {
    if (!this.hasAttribute('virtualize')) return;
    if (this._virtualRaf) return;
    this._virtualRaf = requestAnimationFrame(() => {
      this._virtualRaf = 0;
      this._applyVirtualization(true);
    });
  }

  private _onDragStart(event: DragEvent) {
    if (!this.hasAttribute('draggable-columns') || !this._table) return;
    const target = event.target as HTMLElement;
    if (target.closest('.resize-handle')) {
      event.preventDefault();
      return;
    }

    const th = target.closest('th') as HTMLTableCellElement | null;
    if (!th || !this._table.contains(th)) return;
    const headers = this._headerCells();
    const sourceIndex = headers.indexOf(th);
    if (sourceIndex < 0) return;

    this._dragColumnIndex = sourceIndex;
    this._dragOverColumnIndex = sourceIndex;
    this._clearDragMarkers();
    th.setAttribute('data-dragging', 'true');

    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(sourceIndex));
    }
  }

  private _onDragOver(event: DragEvent) {
    if (!this.hasAttribute('draggable-columns') || !this._table) return;
    if (this._dragColumnIndex < 0) return;
    const target = event.target as HTMLElement;
    const th = target.closest('th') as HTMLTableCellElement | null;
    if (!th || !this._table.contains(th)) return;
    const headers = this._headerCells();
    const overIndex = headers.indexOf(th);
    if (overIndex < 0) return;

    event.preventDefault();
    if (this._dragOverColumnIndex === overIndex) return;
    this._clearDragMarkers();
    this._dragOverColumnIndex = overIndex;
    th.setAttribute('data-drag-over', 'true');
    const dragging = headers[this._dragColumnIndex];
    if (dragging) dragging.setAttribute('data-dragging', 'true');
  }

  private _onDrop(event: DragEvent) {
    if (!this.hasAttribute('draggable-columns') || !this._table) return;
    if (this._dragColumnIndex < 0) return;
    const target = event.target as HTMLElement;
    const th = target.closest('th') as HTMLTableCellElement | null;
    if (!th || !this._table.contains(th)) return;
    const headers = this._headerCells();
    const targetIndex = headers.indexOf(th);
    if (targetIndex < 0) return;

    event.preventDefault();
    const sourceIndex = this._dragColumnIndex;
    const moved = this._moveColumn(sourceIndex, targetIndex);
    this._clearDragMarkers();
    this._dragColumnIndex = -1;
    this._ignoreHeaderClickUntil = Date.now() + 220;

    if (!moved) return;
    this._applyVirtualization(false);
    this._emitColumnOrderChange(sourceIndex, targetIndex);
  }

  private _onDragEnd() {
    this._clearDragMarkers();
    this._dragColumnIndex = -1;
  }

  private _rowValues(row: HTMLTableRowElement): Record<string, string> {
    const headers = this._headerCells();
    const cells = Array.from(row.cells);
    const result: Record<string, string> = {};
    cells.forEach((cell, index) => {
      const header = headers[index];
      result[columnKey(header, index)] = getCellText(cell);
    });
    return result;
  }

  private _syncRowSelectionState() {
    const selectable = this.hasAttribute('selectable');
    const rows = this._bodyRows();

    if (this._isWindowed()) {
      this._selectedRows = new Set(rows.filter((row) => this._windowSelectedIds.has(row.getAttribute('data-id') || '')));
    }
    for (const row of Array.from(this._selectedRows)) {
      if (!rows.includes(row)) this._selectedRows.delete(row);
    }

    rows.forEach((row) => {
      const visible = !row.hidden;
      if (selectable && visible) {
        row.setAttribute('aria-selected', this._selectedRows.has(row) ? 'true' : 'false');
        row.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown Home End Enter Space');
        if (!row.hasAttribute('tabindex')) row.setAttribute('tabindex', '0');
        if (this._selectedRows.has(row)) row.setAttribute('data-selected', 'true');
        else row.removeAttribute('data-selected');
      } else if (visible && row.hasAttribute('data-href')) {
        // A link row is reached with Tab and followed with Enter.
        row.removeAttribute('aria-selected');
        row.removeAttribute('data-selected');
        row.setAttribute('aria-keyshortcuts', 'Enter');
        if (!row.hasAttribute('tabindex')) row.setAttribute('tabindex', '0');
      } else {
        row.removeAttribute('aria-selected');
        row.removeAttribute('aria-keyshortcuts');
        row.removeAttribute('data-selected');
        if (row.getAttribute('tabindex') === '0') row.removeAttribute('tabindex');
      }
    });
    this._syncSelectionControls();
  }

  /** Keeps the app's data-row-select / data-select-all checkboxes in step with the selection. */
  private _syncSelectionControls() {
    if (!this._table) return;
    const setChecked = (control: Element, checked: boolean, indeterminate = false) => {
      if (control instanceof HTMLInputElement) {
        control.checked = checked;
        control.indeterminate = indeterminate;
      } else {
        control.toggleAttribute('checked', checked);
        control.toggleAttribute('indeterminate', indeterminate);
      }
    };
    this._bodyRows().forEach((row) => {
      const control = row.querySelector('[data-row-select]');
      if (control) setChecked(control, this._selectedRows.has(row));
    });
    const all = this._table.querySelector('thead [data-select-all]');
    if (all) {
      const rows = this._selectableRows();
      const count = rows.filter((row) => this._selectedRows.has(row)).length;
      setChecked(all, rows.length > 0 && count === rows.length, count > 0 && count < rows.length);
    }
  }

  private _setRowSelected(row: HTMLTableRowElement, selected: boolean) {
    const id = row.getAttribute('data-id');
    if (selected) this._selectedRows.add(row);
    else this._selectedRows.delete(row);
    if (id && selected) this._windowSelectedIds.add(id);
    else if (id) this._windowSelectedIds.delete(id);
  }

  private _clearSelectedRows() {
    this._selectedRows.clear();
    this._windowSelectedIds.clear();
  }

  /** With `row-offset`, selected rows that are not in the page now count too. */
  private _selectedCount(): number {
    return this._isWindowed() ? this._windowSelectedIds.size : this._selectedRows.size;
  }

  private _toggleRowSelection(row: HTMLTableRowElement, additive = false) {
    const multiSelect = additive || this.hasAttribute('multi-select');
    const wasSelected = this._selectedRows.has(row);

    if (!multiSelect) this._clearSelectedRows();
    this._setRowSelected(row, !(wasSelected && multiSelect));

    this._syncRowSelectionState();
    this._updateBulkActions();
    this._emitRowSelect(row);
  }

  /** The rows a select-all checkbox covers: those shown on this page. */
  private _selectableRows(): HTMLTableRowElement[] {
    return this._bodyRows().filter((row) => !row.hidden && !this._isVirtualSpacerRow(row));
  }

  private _toggleAllRows() {
    const rows = this._selectableRows();
    const allSelected = rows.length > 0 && rows.every((row) => this._selectedRows.has(row));
    rows.forEach((row) => this._setRowSelected(row, !allSelected));
    this._syncRowSelectionState();
    this._updateBulkActions();
    this._emitRowSelect(null);
  }

  private _emitRowSelect(row: HTMLTableRowElement | null) {
    const rows = this._bodyRows();
    const windowed = this._isWindowed();
    const first = windowed ? this._rowOffset() : 0;
    const selectedIndices = rows.flatMap((r, index) => (this._selectedRows.has(r) ? [first + index] : []));
    const selectedRows = rows.filter((r) => this._selectedRows.has(r)).map((r) => this._rowValues(r));
    // The app's own ids (data-id on each row), so it can act on the records, not on cell text.
    const selectedIds = windowed
      ? Array.from(this._windowSelectedIds)
      : rows.filter((r) => this._selectedRows.has(r)).map((r) => r.getAttribute('data-id') || '').filter(Boolean);

    this.dispatchEvent(
      new CustomEvent('row-select', {
        detail: {
          index: row ? first + rows.indexOf(row) : -1,
          selected: row ? this._selectedRows.has(row) : this._selectedCount() > 0,
          indices: selectedIndices,
          rows: selectedRows,
          ids: selectedIds,
          id: row?.getAttribute('data-id') || undefined,
          page: this._page
        },
        bubbles: true
      })
    );
  }

  private _sortByColumn(columnIndex: number, header: HTMLTableCellElement) {
    if (!this._table) return;
    if (header.getAttribute('data-sortable') !== 'true') return;
    const tbody = this._table.tBodies[0];
    if (!tbody) return;

    if (this._sortColumnIndex === columnIndex) {
      this._sortDirection = this._sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      this._sortColumnIndex = columnIndex;
      this._sortDirection = 'asc';
    }

    // Server-side, the server sorts: report the change and leave the rows as they are.
    const details = this._detailRowsByParent();
    const rows = this._isServerSide() ? [] : this._bodyRows();
    const sorted = rows
      .map((row, rowIndex) => ({
        row,
        rowIndex,
        value: normalizeSortValue(getCellText(row.cells[columnIndex]))
      }))
      .sort((a, b) => {
        const av = a.value;
        const bv = b.value;
        let result = 0;
        if (typeof av === 'number' && typeof bv === 'number') result = av - bv;
        else result = String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' });
        if (result === 0) result = a.rowIndex - b.rowIndex;
        return this._sortDirection === 'asc' ? result : -result;
      })
      .map((x) => x.row);

    sorted.forEach((row) => {
      tbody.appendChild(row);
      const detail = details.get(row);
      if (detail) tbody.appendChild(detail);
    });

    this._syncHeaderState();
    this._applyPagination(false);
    this._syncRowSelectionState();
    this._updateSummary();
    this._syncPaginationElement();

    const key = header.getAttribute('data-key') || getCellText(header) || `column-${columnIndex + 1}`;
    this.dispatchEvent(
      new CustomEvent('sort-change', {
        detail: {
          columnIndex,
          key,
          direction: this._sortDirection,
          page: this._page
        },
        bubbles: true
      })
    );
  }

  private _detachPaginationListener() {
    this._paginationWatcher?.disconnect();
    this._paginationWatcher = null;
    if (!this._paginationRoot) return;
    this._paginationRoot.removeEventListener('change', this._onPaginationChange as EventListener, true);
    this._paginationRoot = null;
  }

  /**
   * pagination-id used to be looked up once, when the table connected, so a pager placed after the
   * table (the usual layout) was never found and paging did nothing. The pager is now looked up
   * by id whenever it is needed, and its change events are heard at the shared root.
   */
  private _syncPaginationBinding() {
    this._detachPaginationListener();
    if (!this.getAttribute('pagination-id')) return;
    const root = this.getRootNode() as Document | ShadowRoot;
    if (typeof root?.addEventListener !== 'function') return;
    this._paginationRoot = root;
    // Capture phase: a pager's change event is heard whether or not it bubbles.
    root.addEventListener('change', this._onPaginationChange as EventListener, true);
    this._syncPaginationElement();
  }

  /**
   * The pager may be added after the table (later in the markup, or rendered later): watch the
   * root until it appears, then give it the page and count.
   */
  private _watchForPager() {
    if (this._paginationWatcher || !this._paginationRoot || typeof MutationObserver === 'undefined') return;
    this._paginationWatcher = new MutationObserver(() => {
      if (this._paginationElement()) this._syncPaginationElement();
    });
    this._paginationWatcher.observe(this._paginationRoot, { childList: true, subtree: true, attributes: true, attributeFilter: ['id'] });
  }

  private _paginationElement(): HTMLElement | null {
    const id = this.getAttribute('pagination-id');
    if (!id || !this._paginationRoot) return null;
    const root = this._paginationRoot as Document | (ShadowRoot & { getElementById?: (id: string) => HTMLElement | null });
    return (root.getElementById?.(id) as HTMLElement | null) ?? null;
  }

  private _syncPaginationElement() {
    const pager = this._paginationElement();
    if (!pager) {
      this._watchForPager();
      return;
    }
    this._paginationWatcher?.disconnect();
    this._paginationWatcher = null;
    pager.setAttribute('count', String(this._pageCount || 1));
    pager.setAttribute('page', String(this._page || 1));
  }

  private _onPaginationChange(event: Event) {
    const pager = this._paginationElement();
    if (!pager || event.target !== pager) return;
    const detail = (event as CustomEvent<{ page?: number }>).detail;
    const nextPage = Number(detail?.page);
    if (!Number.isFinite(nextPage)) return;
    if (nextPage === this._page) return;
    this._setPageAttribute(nextPage);
    this._applyPagination(true);
    this._syncRowSelectionState();
    this._updateSummary();
    this._syncPaginationElement();
  }

  private _onClick(event: MouseEvent) {
    if (!this._table) return;
    const pathTarget = event.composedPath().find((node) => node instanceof HTMLElement) as HTMLElement | undefined;
    const target = pathTarget || (event.target as HTMLElement);
    const clearBtn = target.closest('.bulk-clear');
    if (clearBtn) {
      const count = this._selectedCount();
      if (count > 0) {
        this._clearSelectedRows();
        this._syncRowSelectionState();
        this._updateBulkActions();
        this.dispatchEvent(new CustomEvent('bulk-clear', { detail: { count, page: this._page }, bubbles: true }));
      }
      return;
    }

    if (target.closest('.resize-handle')) return;
    if (target.closest('th') && Date.now() < this._ignoreHeaderClickUntil) return;
    if (this._isInteractionBlocked()) return;

    // A row's [data-row-toggle] opens or closes its detail row; clicks inside a detail row belong to its content.
    const toggle = target.closest('[data-row-toggle]') as HTMLElement | null;
    if (toggle && this._table.contains(toggle)) {
      const row = toggle.closest('tbody tr') as HTMLTableRowElement | null;
      if (row && !this._isDetailRow(row)) {
        event.preventDefault();
        this._setRowExpanded(row, row.getAttribute('data-expanded') !== 'true', true);
        return;
      }
    }
    const inDetail = target.closest('tbody tr[data-detail-row]');
    if (inDetail && this._table.contains(inDetail)) return;

    // An editable cell takes the click: it is focused (ready for Enter or a double-click), and the row is neither
    // selected nor followed as a link, so editing never navigates away by accident.
    const editableCell = target.closest('td[data-editable-cell]') as HTMLTableCellElement | null;
    if (editableCell && this._table.contains(editableCell)) {
      if (!this._editing || this._editing.cell !== editableCell) this._focusEditableCell(editableCell);
      return;
    }

    // Checkboxes the app puts in its table: data-row-select in a row toggles that row (adding to
    // the selection), data-select-all in the header selects or clears the rows on the page.
    if (this.hasAttribute('selectable')) {
      const rowCheck = target.closest('[data-row-select]');
      if (rowCheck && this._table.contains(rowCheck)) {
        const row = rowCheck.closest('tbody tr') as HTMLTableRowElement | null;
        if (row && !row.hidden) this._toggleRowSelection(row, true);
        return;
      }
      const allCheck = target.closest('[data-select-all]');
      if (allCheck && this._table.contains(allCheck)) {
        this._toggleAllRows();
        return;
      }
    }

    if (this.hasAttribute('sortable')) {
      const th = target.closest('th');
      if (th && this._table.contains(th)) {
        if (target !== th && this._isInteractiveTarget(target)) return;
        const headers = this._headerCells();
        const columnIndex = headers.indexOf(th as HTMLTableCellElement);
        if (columnIndex >= 0) {
          this._sortByColumn(columnIndex, th as HTMLTableCellElement);
          return;
        }
      }
    }

    if (this.hasAttribute('selectable')) {
      const row = target.closest('tbody tr') as HTMLTableRowElement | null;
      if (row && this._table.contains(row) && !row.hidden && !this._isVirtualSpacerRow(row)) {
        if (target !== row && this._isInteractiveTarget(target)) return;
        this._toggleRowSelection(row);
      }
      return;
    }

    const linkRow = this._linkRowFor(target);
    if (linkRow) {
      // Selecting text in a row is not a click on it.
      if (typeof window !== 'undefined' && String(window.getSelection?.() || '').trim()) return;
      this._followRowLink(linkRow, event);
    }
  }

  /** Middle-click on a link row opens it in a new tab, like a link. */
  private _onAuxClick(event: MouseEvent) {
    if (event.button !== 1 || this.hasAttribute('selectable')) return;
    const pathTarget = event.composedPath().find((node) => node instanceof HTMLElement) as HTMLElement | undefined;
    const row = this._linkRowFor(pathTarget || (event.target as HTMLElement));
    if (row) this._followRowLink(row, event);
  }

  /** The link row (`tbody tr[data-href]`) a click landed on, unless it was on a control inside it. */
  private _linkRowFor(target: HTMLElement | null): HTMLTableRowElement | null {
    if (!target || !this._table) return null;
    const row = target.closest('tbody tr') as HTMLTableRowElement | null;
    if (!row || !this._table.contains(row) || row.hidden || this._isVirtualSpacerRow(row)) return null;
    if (!row.getAttribute('data-href')) return null;
    if (target !== row && this._isInteractiveTarget(target)) return null;
    return row;
  }

  /**
   * Follows a row's `data-href` through the shared navigate contract: a cancelable `navigate` event
   * (detail: href, row values, row id) that a router can take over (React: NavigationProvider or
   * onNavigate); otherwise a full navigation. Modifier or middle clicks open a new tab.
   */
  private _followRowLink(row: HTMLTableRowElement, event?: MouseEvent | KeyboardEvent) {
    const href = row.getAttribute('data-href');
    if (!href) return;
    const mouse = event && 'button' in event ? (event as MouseEvent) : null;
    const newTab = !!event && (event.metaKey || event.ctrlKey || event.shiftKey || (mouse ? mouse.button === 1 : false));
    if (newTab) {
      event?.preventDefault();
      if (typeof window !== 'undefined') window.open(href, '_blank', 'noopener');
      return;
    }
    navigateTo(this, { href, rowId: row.getAttribute('data-id') || undefined, row: this._rowValues(row) });
  }

  private _onKeyDown(event: KeyboardEvent) {
    if (!this._table) return;
    const key = event.key;
    const target = event.target as HTMLElement;

    if (key === 'Escape' && this._selectedCount()) {
      const count = this._selectedCount();
      this._clearSelectedRows();
      this._syncRowSelectionState();
      this._updateBulkActions();
      this.dispatchEvent(new CustomEvent('bulk-clear', { detail: { count, page: this._page }, bubbles: true }));
      return;
    }

    if (this._isInteractionBlocked()) return;

    const editableCell = target.matches?.('td[data-editable-cell]') ? (target as HTMLTableCellElement) : null;
    if (editableCell && this._table.contains(editableCell) && !this._editing) {
      if (key === 'Enter' || key === 'F2') {
        event.preventDefault();
        event.stopPropagation();
        this._startEdit(editableCell);
        return;
      }
      const rtl = this._isRtl();
      const moves: Record<string, 'left' | 'right' | 'up' | 'down'> = {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: rtl ? 'right' : 'left',
        ArrowRight: rtl ? 'left' : 'right',
      };
      if (moves[key]) {
        event.preventDefault();
        event.stopPropagation();
        this._moveEditableFocus(editableCell, moves[key]);
        return;
      }
    }

    const th = target.closest('th') as HTMLTableCellElement | null;
    if (th && this._table.contains(th)) {
      const headers = this._headerCells();
      const columnIndex = headers.indexOf(th);
      if (columnIndex >= 0) {
        const rtl = this._isRtl();
        const rightDelta = rtl ? -1 : 1;
        const leftDelta = -rightDelta;

        if (key === 'ArrowRight' || key === 'ArrowLeft') {
          event.preventDefault();
          const delta = key === 'ArrowRight' ? rightDelta : leftDelta;
          const nextIndex = Math.max(0, Math.min(headers.length - 1, columnIndex + delta));

          if (event.altKey && this.hasAttribute('draggable-columns') && nextIndex !== columnIndex) {
            const moved = this._moveColumn(columnIndex, nextIndex);
            if (moved) {
              this._ignoreHeaderClickUntil = Date.now() + 220;
              this._emitColumnOrderChange(columnIndex, nextIndex);
              this._applyVirtualization(false);
              this._focusHeaderAt(nextIndex);
            }
            return;
          }

          this._focusHeaderAt(nextIndex);
          return;
        }

        if (key === 'Home' || key === 'End') {
          event.preventDefault();
          this._focusHeaderAt(key === 'Home' ? 0 : headers.length - 1);
          return;
        }

        if ((key === 'Enter' || key === ' ') && this.hasAttribute('sortable')) {
          if (target !== th && this._isInteractiveTarget(target)) return;
          event.preventDefault();
          this._sortByColumn(columnIndex, th);
          return;
        }
      }
    }

    if (this.hasAttribute('selectable')) {
      const row = target.closest('tbody tr') as HTMLTableRowElement | null;
      if (row && this._table.contains(row) && !row.hidden && !this._isVirtualSpacerRow(row)) {
        if (target !== row && this._isInteractiveTarget(target)) return;
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          event.preventDefault();
          this._focusSelectableRow(row, key === 'ArrowDown' ? 1 : -1);
          return;
        }
        if (key === 'Home' || key === 'End') {
          event.preventDefault();
          const rows = this._bodyRows().filter((candidate) => !candidate.hidden);
          const focusRow = key === 'Home' ? rows[0] : rows[rows.length - 1];
          if (focusRow) focusRow.focus();
          return;
        }
        if (key === 'Enter' && row.hasAttribute('data-href')) {
          event.preventDefault();
          this._followRowLink(row, event);
          return;
        }
        if (key === 'Enter' || key === ' ') {
          event.preventDefault();
          this._toggleRowSelection(row);
        }
      }
      return;
    }

    if (key === 'Enter') {
      const row = this._linkRowFor(target);
      if (row && (target === row || !this._isInteractiveTarget(target))) {
        event.preventDefault();
        this._followRowLink(row, event);
      }
    }
  }

  private _updateBulkActions() {
    const bulk = this.root.querySelector('.bulk') as HTMLElement | null;
    if (!bulk) return;

    const selectable = this.hasAttribute('selectable');
    const selectedCount = this._selectedCount();
    const shouldShow = selectable && selectedCount > 0;
    if (!shouldShow) {
      bulk.setAttribute('hidden', '');
      return;
    }

    bulk.removeAttribute('hidden');
    const label = this.getAttribute('bulk-actions-label') || '{count} selected';
    const clearLabel = this.getAttribute('bulk-clear-label') || 'Clear selection';

    const countNode = bulk.querySelector('.bulk-count') as HTMLElement | null;
    if (countNode) countNode.textContent = label.replace('{count}', String(selectedCount));

    const clearButton = bulk.querySelector('.bulk-clear') as HTMLButtonElement | null;
    if (clearButton) clearButton.textContent = clearLabel;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Detail rows: a `<tr data-detail-row>` right after a row holds more about it, shown when the row is expanded (a
  // `[data-row-toggle]` button in the row, `data-expanded="true"` on it, or toggleRow()). It follows its row through
  // sorting, filtering and paging, and is not a row of data (not selected, exported, totalled or edited).

  private _detailRowsByParent(): Map<HTMLTableRowElement, HTMLTableRowElement> {
    const map = new Map<HTMLTableRowElement, HTMLTableRowElement>();
    const tbody = this._table?.tBodies[0];
    if (!tbody) return map;
    let parent: HTMLTableRowElement | null = null;
    for (const row of Array.from(tbody.rows)) {
      if (this._isVirtualSpacerRow(row)) continue;
      if (this._isDetailRow(row)) {
        if (parent && !map.has(parent)) map.set(parent, row);
      } else {
        parent = row;
      }
    }
    return map;
  }

  private _syncDetailRows() {
    const details = this._detailRowsByParent();
    if (!details.size) return;
    const span = Math.max(1, this._headerCells().filter((header) => !header.hidden).length);
    details.forEach((detail, parent) => {
      const expanded = parent.getAttribute('data-expanded') === 'true';
      const show = expanded && !parent.hidden;
      if (detail.hidden === show) detail.hidden = !show;
      if (!detail.id) detail.id = `ui-data-table-detail-${++detailIds}`;
      const cell = detail.cells[0];
      if (cell && detail.cells.length === 1 && cell.colSpan !== span) cell.colSpan = span;
      parent.querySelectorAll('[data-row-toggle]').forEach((toggle) => {
        if (toggle.getAttribute('aria-expanded') !== String(expanded)) toggle.setAttribute('aria-expanded', String(expanded));
        if (toggle.getAttribute('aria-controls') !== detail.id) toggle.setAttribute('aria-controls', detail.id);
      });
    });
  }

  private _setRowExpanded(row: HTMLTableRowElement, expanded: boolean, emit: boolean) {
    if ((row.getAttribute('data-expanded') === 'true') === expanded) return;
    if (expanded) row.setAttribute('data-expanded', 'true');
    else row.removeAttribute('data-expanded');
    this._syncDetailRows();
    if (emit) {
      this.dispatchEvent(
        new CustomEvent('row-toggle', {
          bubbles: true,
          detail: {
            rowIndex: this._bodyRows().indexOf(row),
            rowId: row.getAttribute('data-id') ?? row.getAttribute('data-row-id') ?? (row.id || undefined),
            expanded,
          },
        })
      );
    }
  }

  /** Opens or closes a row's detail row (toggles when `open` is left out). Rows are counted as in the markup. */
  toggleRow(rowIndex: number, open?: boolean): boolean {
    const row = this._bodyRows()[rowIndex];
    if (!row || !this._detailRowsByParent().has(row)) return false;
    this._setRowExpanded(row, open ?? row.getAttribute('data-expanded') !== 'true', true);
    return true;
  }

  expandAllRows(): void {
    this._detailRowsByParent().forEach((_detail, row) => this._setRowExpanded(row, true, true));
  }

  collapseAllRows(): void {
    this._detailRowsByParent().forEach((_detail, row) => this._setRowExpanded(row, false, true));
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Editing: `data-editable` on a column's header makes its cells editable. Double-click a cell, or focus it and
  // press Enter or F2; Enter keeps the edit, Escape drops it, Tab keeps it and moves on. A cancelable `cell-edit`
  // event comes first: prevent it to reject the value, or to update the cell yourself (React does).

  private _editableColumns(): boolean[] {
    return this._headerCells().map((header) => {
      const value = header.getAttribute('data-editable');
      return value !== null && value !== 'false';
    });
  }

  private _syncEditableCells() {
    const columns = this._editableColumns();
    const any = columns.some(Boolean);
    let first: HTMLTableCellElement | null = null;
    let activeStillThere = false;
    const editable: HTMLTableCellElement[] = [];
    for (const row of this._bodyRows()) {
      Array.from(row.cells).forEach((cell, index) => {
        const isEditable = any && columns[index] && cell.getAttribute('data-editable') !== 'false' && !cell.hidden;
        if (isEditable) {
          if (!cell.hasAttribute('data-editable-cell')) cell.setAttribute('data-editable-cell', '');
          editable.push(cell);
          if (!row.hidden) {
            if (!first) first = cell;
            if (cell === this._activeEditableCell) activeStillThere = true;
          }
        } else if (cell.hasAttribute('data-editable-cell')) {
          cell.removeAttribute('data-editable-cell');
          cell.removeAttribute('tabindex');
        }
      });
    }
    // One Tab stop for all editable cells (the last one used, else the first on screen); arrow keys move between them.
    const active = activeStillThere ? this._activeEditableCell : first;
    this._activeEditableCell = active;
    for (const cell of editable) {
      const tabIndex = cell === active ? '0' : '-1';
      if (cell.getAttribute('tabindex') !== tabIndex) cell.setAttribute('tabindex', tabIndex);
    }
  }

  private _focusEditableCell(cell: HTMLTableCellElement) {
    if (this._activeEditableCell && this._activeEditableCell !== cell) this._activeEditableCell.setAttribute('tabindex', '-1');
    this._activeEditableCell = cell;
    cell.setAttribute('tabindex', '0');
    cell.focus();
  }

  private _visibleEditableGrid(): HTMLTableCellElement[][] {
    return this._bodyRows()
      .filter((row) => !row.hidden)
      .map((row) => Array.from(row.cells).filter((cell) => cell.hasAttribute('data-editable-cell')) as HTMLTableCellElement[])
      .filter((cells) => cells.length > 0);
  }

  /** Moves focus to the nearest editable cell in a direction ('next' and 'previous' wrap to the next row). */
  private _moveEditableFocus(from: HTMLTableCellElement, direction: 'left' | 'right' | 'up' | 'down' | 'next' | 'previous'): boolean {
    const grid = this._visibleEditableGrid();
    const rowIndex = grid.findIndex((cells) => cells.includes(from));
    if (rowIndex < 0) return false;
    const cells = grid[rowIndex];
    const index = cells.indexOf(from);
    let target: HTMLTableCellElement | undefined;
    if (direction === 'left') target = cells[index - 1];
    else if (direction === 'right') target = cells[index + 1];
    else if (direction === 'next') target = cells[index + 1] ?? grid[rowIndex + 1]?.[0];
    else if (direction === 'previous') target = cells[index - 1] ?? grid[rowIndex - 1]?.at(-1);
    else {
      const next = grid[rowIndex + (direction === 'down' ? 1 : -1)];
      // The same column, by its position among the cells of the row.
      target = next?.find((cell) => cell.cellIndex === from.cellIndex) ?? next?.[Math.min(index, (next?.length ?? 1) - 1)];
    }
    if (!target) return false;
    this._focusEditableCell(target);
    return true;
  }

  private _onDblClick(event: MouseEvent) {
    const target = event.target as HTMLElement | null;
    const cell = target?.closest?.('td[data-editable-cell]') as HTMLTableCellElement | null;
    if (!cell || !this._table?.contains(cell) || this._isInteractionBlocked()) return;
    if (this._editing?.cell === cell) return;
    event.preventDefault();
    this._startEdit(cell);
  }

  /** Starts editing a cell (for code: the cell must be in an editable column). */
  editCell(rowIndex: number, column: string | number): boolean {
    const row = this._bodyRows()[rowIndex];
    const index = this._resolveColumnIndex(this._headerCells(), column);
    const cell = row?.cells[index] as HTMLTableCellElement | undefined;
    if (!cell || !cell.hasAttribute('data-editable-cell')) return false;
    this._startEdit(cell);
    return true;
  }

  private _startEdit(cell: HTMLTableCellElement) {
    if (this._editing) this._finishEdit(true, false);
    const row = cell.parentElement as HTMLTableRowElement;
    const columnIndex = cell.cellIndex;
    const header = this._headerCells()[columnIndex];
    if (!header) return;
    const previous = cell.getAttribute('data-value') ?? getCellText(cell);
    const kind = (header.getAttribute('data-editor') || 'text').toLowerCase();
    let editor: HTMLInputElement | HTMLSelectElement;
    if (kind === 'select') {
      const select = document.createElement('select');
      const options = (header.getAttribute('data-options') || '').split(',').map((option) => option.trim()).filter(Boolean);
      if (!options.includes(previous)) options.unshift(previous);
      for (const value of options) select.add(new Option(value, value));
      select.value = previous;
      editor = select;
    } else {
      const input = document.createElement('input');
      input.type = kind === 'number' ? 'number' : 'text';
      if (kind === 'number') input.step = 'any';
      input.value = previous;
      input.autocomplete = 'off';
      editor = input;
    }
    editor.className = 'ui-data-table-editor';
    editor.setAttribute('aria-label', header.getAttribute('data-export-label') ?? getCellText(header));

    const original = Array.from(cell.childNodes);
    this._editing = { cell, row, header, columnIndex, editor, original, previous };
    cell.setAttribute('data-editing', '');
    cell.replaceChildren(editor);

    editor.addEventListener('keydown', (event) => {
      const keyEvent = event as KeyboardEvent;
      if (keyEvent.isComposing) return;
      if (keyEvent.key === 'Enter' && !(editor instanceof HTMLSelectElement && keyEvent.altKey)) {
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        this._finishEdit(true, true);
      } else if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        this._finishEdit(false, true);
      } else if (keyEvent.key === 'Tab') {
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        this._finishEdit(true, false);
        if (!this._moveEditableFocus(cell, keyEvent.shiftKey ? 'previous' : 'next')) this._focusEditableCell(cell);
      }
    });
    // Clicking elsewhere keeps the edit, as in a spreadsheet.
    editor.addEventListener('blur', () => {
      if (this._editing?.editor === editor) this._finishEdit(true, false);
    });
    editor.focus();
    if (editor instanceof HTMLInputElement) editor.select();
  }

  /** Ends the edit. With `commit`, a changed value goes through `cell-edit` and, unless that is prevented, into the cell. */
  private _finishEdit(commit: boolean, refocus: boolean): boolean {
    const editing = this._editing;
    if (!editing) return false;
    const { cell, row, header, columnIndex, editor, original, previous } = editing;
    const value = editor.value;
    // Clear the edit first: taking the editor out can fire its blur, which must not end the edit twice.
    this._editing = null;
    cell.replaceChildren(...original);
    cell.removeAttribute('data-editing');
    let changed = false;
    if (commit && value !== previous) {
      const accepted = this.dispatchEvent(
        new CustomEvent('cell-edit', {
          bubbles: true,
          cancelable: true,
          detail: {
            rowIndex: this._bodyRows().indexOf(row),
            rowId: row.getAttribute('data-id') ?? row.getAttribute('data-row-id') ?? (row.id || undefined),
            columnIndex,
            key: columnKey(header, columnIndex),
            value,
            previousValue: previous,
            row: this._rowValues(row),
          },
        })
      );
      if (accepted && cell.isConnected) {
        setCellValue(cell, value);
        changed = true;
      }
    }
    if (refocus && cell.isConnected) this._focusEditableCell(cell);
    if (this._syncAfterEdit || changed) {
      this._syncAfterEdit = false;
      this._queueSyncStructure();
    }
    return changed;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Footer totals: `data-aggregate="sum"` (or avg, min, max, count) on a column's header adds a totals row in the
  // footer, computed over the rows that pass the filter, on every page.

  private _aggregateHeaders(): Array<{ header: HTMLTableCellElement; type: DataTableAggregate | null }> {
    return this._headerCells().map((header) => {
      const type = (header.getAttribute('data-aggregate') || '').trim().toLowerCase();
      return { header, type: AGGREGATES.has(type) ? (type as DataTableAggregate) : null };
    });
  }

  /** Builds (or removes) the totals row so its cells line up with the columns, before hiding and pinning apply. */
  private _ensureAggregateRow() {
    const table = this._table;
    if (!table) return;
    const columns = this._aggregateHeaders();
    let row = table.querySelector('tfoot > tr[data-aggregate-row]') as HTMLTableRowElement | null;
    if (!columns.some((column) => column.type)) {
      if (row) {
        const foot = row.parentElement as HTMLTableSectionElement | null;
        row.remove();
        if (foot?.hasAttribute('data-ui-generated') && foot.rows.length === 0) foot.remove();
      }
      return;
    }
    let foot = table.tFoot;
    if (!foot) {
      foot = table.createTFoot();
      foot.setAttribute('data-ui-generated', '');
    }
    if (!row) {
      row = document.createElement('tr');
      row.setAttribute('data-aggregate-row', '');
      foot.appendChild(row);
    }
    // The label goes in the first column without a total that holds data (not the checkbox or actions column).
    const labelIndex = columns.findIndex(
      ({ header, type }) => !type && !header.querySelector('[data-select-all]') && header.getAttribute('data-export') !== 'false'
    );
    // Totals line up as their column does (data-align="end" on a numbers column).
    const layout = columns.map(
      ({ header, type }, index) =>
        `${columnKey(header, index)}:${type || (index === labelIndex ? 'label' : '')}:${header.getAttribute('data-align') || ''}`
    );
    if (row.getAttribute('data-layout') !== layout.join('|') || row.cells.length !== columns.length) {
      const cells = columns.map(({ header, type }, index) => {
        const cell = document.createElement(index === labelIndex ? 'th' : 'td');
        cell.setAttribute('data-key', columnKey(header, index));
        if (index === labelIndex) {
          cell.setAttribute('scope', 'row');
          cell.setAttribute('data-aggregate-label', '');
        }
        if (type) cell.setAttribute('data-aggregate', type);
        const align = header.getAttribute('data-align');
        if (align) cell.setAttribute('data-align', align);
        return cell;
      });
      row.replaceChildren(...cells);
      row.setAttribute('data-layout', layout.join('|'));
    }
    const label = row.querySelector('[data-aggregate-label]');
    const labelText = this.getAttribute('aggregate-label') ?? 'Total';
    if (label && label.textContent !== labelText) label.textContent = labelText;
  }

  private _updateAggregates(rows: HTMLTableRowElement[]) {
    const footRow = this._table?.querySelector('tfoot > tr[data-aggregate-row]') as HTMLTableRowElement | null;
    if (!footRow) return;
    const locale = (this.closest('[lang]') as HTMLElement | null)?.lang || undefined;
    this._aggregateHeaders().forEach(({ header, type }, index) => {
      const cell = footRow.cells[index];
      if (!type || !cell) return;
      const values = rows.map((row) => cellNumber(row.cells[index])).filter((value) => !Number.isNaN(value));
      let value: number | null;
      if (type === 'count') value = rows.filter((row) => getCellText(row.cells[index]) !== '').length;
      else if (!values.length) value = null;
      else if (type === 'sum') value = values.reduce((total, next) => total + next, 0);
      else if (type === 'avg') value = values.reduce((total, next) => total + next, 0) / values.length;
      else if (type === 'min') value = Math.min(...values);
      else value = Math.max(...values);
      // Sums of decimals (0.1 + 0.2): round off the floating-point noise.
      if (value !== null) value = Math.round(value * 1e10) / 1e10;
      const format = type === 'count' ? 'integer' : header.getAttribute('data-aggregate-format') || 'number';
      const text = formatAggregate(value, format, header.getAttribute('data-aggregate-decimals'), locale);
      // Write only what changed: the table watches these, and an unchanged write would start another pass.
      if (cell.textContent !== text) cell.textContent = text;
      if (value === null) {
        if (cell.hasAttribute('data-value')) cell.removeAttribute('data-value');
      } else if (cell.getAttribute('data-value') !== String(value)) {
        cell.setAttribute('data-value', String(value));
      }
    });
  }

  /** The footer totals by column key, as computed for the rows that pass the filter. */
  getAggregates(): Record<string, DataTableAggregateValue> {
    const result: Record<string, DataTableAggregateValue> = {};
    const footRow = this._table?.querySelector('tfoot > tr[data-aggregate-row]') as HTMLTableRowElement | null;
    if (!footRow) return result;
    this._aggregateHeaders().forEach(({ header, type }, index) => {
      if (!type) return;
      const cell = footRow.cells[index];
      const raw = cell?.getAttribute('data-value');
      result[columnKey(header, index)] = { type, value: raw === null || raw === undefined ? null : Number(raw), text: cell?.textContent ?? '' };
    });
    return result;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Export

  /**
   * The table as data, for a CSV, an Excel library or your own exporter: what you see (column order, sort, filter),
   * not the markup. Cells give `data-export-value` if they have one, else their text. Columns with
   * `data-export="false"` on their header (actions, row checkboxes) are left out, and so is the selection column.
   */
  getExportData(options: DataTableExportOptions = {}): DataTableExportData {
    const headers = this._headerCells();
    const columns = headers
      .map((header, index) => ({ header, index }))
      .filter(({ header }) => {
        if (header.getAttribute('data-export') === 'false') return false;
        if (header.querySelector('[data-select-all]')) return false;
        if (options.columns !== 'all' && (header.hidden || header.hasAttribute('data-column-hidden'))) return false;
        return true;
      });
    const rows = this._exportRows(options.rows ?? 'filtered');
    const cellValue = (cell: HTMLTableCellElement | undefined) => {
      if (!cell) return '';
      const explicit = cell.getAttribute('data-export-value');
      return explicit !== null ? explicit : getCellText(cell);
    };
    return {
      keys: columns.map(({ header, index }) => columnKey(header, index)),
      headers: columns.map(({ header }) => header.getAttribute('data-export-label') ?? getCellText(header)),
      rows: rows.map((row) => columns.map(({ index }) => cellValue(row.cells[index]))),
    };
  }

  /** The table as CSV text (RFC 4180: quoted where needed, CRLF line ends). */
  toCsv(options: DataTableCsvOptions = {}): string {
    const delimiter = options.delimiter ?? ',';
    const escapeFormulas = options.escapeFormulas !== false;
    const data = this.getExportData(options);
    const lines = options.header === false ? data.rows : [data.headers, ...data.rows];
    return lines.map((line) => line.map((value) => csvField(value, delimiter, escapeFormulas)).join(delimiter)).join('\r\n');
  }

  /**
   * Downloads the table as a CSV file. The file starts with a byte order mark, so Excel reads accented and non-Latin
   * text correctly. Returns false where there is no browser to download in.
   */
  exportCsv(filename = 'table.csv', options: DataTableCsvOptions = {}): boolean {
    if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
    const blob = new Blob(['\uFEFF', this.toCsv(options)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    return true;
  }

  private _exportRows(scope: DataTableExportRows): HTMLTableRowElement[] {
    const rows = this._bodyRows();
    switch (scope) {
      case 'all':
        return rows;
      case 'selected':
        return rows.filter((row) => this._selectedRows.has(row));
      case 'page':
        return rows.filter((row) => !row.hasAttribute('data-hidden-by-filter') && !row.hasAttribute('data-hidden-by-page'));
      default:
        return rows.filter((row) => !row.hasAttribute('data-hidden-by-filter'));
    }
  }

  protected override shouldRenderOnAttributeChange(
    _name: string,
    _oldValue: string | null,
    _newValue: string | null
  ): boolean {
    return false;
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ui-data-table')) {
  customElements.define('ui-data-table', UIDataTable);
}
