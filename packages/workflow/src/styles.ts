/**
 * The builder's stylesheet, adopted by its shadow root. Every colour is a custom property, so a page can retheme the
 * builder from outside (`editora-workflow { --ewf-accent: #8e4ec6 }`): custom properties cross the shadow boundary.
 */
export const WORKFLOW_CSS = String.raw`
:host { display: block; position: relative; min-height: 480px; }
:host([hidden]) { display: none; }
:host {
  --ewf-font: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --ewf-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --ewf-bg: #ffffff;
  --ewf-text: #202020;
  --ewf-muted: #646464;
  --ewf-faint: #8d8d8d;
  --ewf-border: #e8e8e8;
  --ewf-control: #d9d9d9;
  --ewf-panel: #fcfcfc;
  --ewf-fill: #f0f0f0;
  --ewf-canvas: #f9f9f9;
  --ewf-dot: #d4d4d4;
  --ewf-float-border: #e0e0e0;
  --ewf-float-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
  --ewf-edge: #a8a8a8;
  --ewf-node-bg: #ffffff;
  --ewf-node-border: #d9d9d9;
  --ewf-node-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
  --ewf-node-shadow-selected: 0 0 0 4px rgba(255, 197, 61, 0.25), 0 4px 12px rgba(0, 0, 0, 0.08);
  --ewf-accent: #ffc53d;
  --ewf-accent-text: #9a5800;
  --ewf-accent-contrast: #4f3422;
  --ewf-logo-bg: #202020;
  --ewf-chip-bg: #fff3c4;
  --ewf-chip-text: #6e3d00;
  --ewf-switch-on: #202020;
  --ewf-switch-off: #d9d9d9;
  --ewf-knob: #ffffff;
  --ewf-condition-border: #b499d6;
  --ewf-danger: #ce2c31;
  --ewf-success: #218358;
  --ewf-mini-node: #d9d9d9;
  --ewf-note-bg: #fffbe6;
  --ewf-note-border: #f1dfa0;
  --ewf-menu-shadow: 0 10px 32px rgba(0, 0, 0, 0.14), 0 2px 6px rgba(0, 0, 0, 0.06);
  --ewf-tone-amber-bg: #fff3c4; --ewf-tone-amber: #9a5800;
  --ewf-tone-blue-bg: #e6f4fe; --ewf-tone-blue: #0d74ce;
  --ewf-tone-purple-bg: #f5eefc; --ewf-tone-purple: #8145b5;
  --ewf-tone-green-bg: #e9f6ee; --ewf-tone-green: #218358;
  --ewf-tone-red-bg: #fff0ee; --ewf-tone-red: #ce2c31;
  --ewf-tone-gray-bg: #f0f0f0; --ewf-tone-gray: #646464;
  --ewf-taken: #30a46c;
  --ewf-not-taken: #c4c4c4;
  --ewf-ok-text: #218358;
  --ewf-warn-text: #9a5800;
  --ewf-error-text: #ce2c31;
  --ewf-info-text: #0d74ce;
  --ewf-run-node-border: #c9e6d4;
  --ewf-warn-node-bg: #fffaeb;
  --ewf-error-node-bg: #fff5f5;
  --ewf-skipped-bg: #fafafa;
  --ewf-skipped-border: #d0d0d0;
  --ewf-skipped-text: #6f6f6f;
  --ewf-run-ring: rgba(255, 197, 61, 0.25);
  --ewf-run-panel: #fcfcfc;
  --ewf-run-tab: #f0f0f0;
  --ewf-track: #f0f0f0;
  --ewf-card: #f5f5f5;
  --ewf-row-selected: rgba(255, 197, 61, 0.14);
  --ewf-solid-bg: #202020;
  --ewf-solid-text: #ffffff;
  --ewf-pill-warn-bg: #fff3c4; --ewf-pill-warn: #9a5800;
  --ewf-pill-success-bg: #e9f6ee; --ewf-pill-success: #218358;
  --ewf-pill-danger-bg: #fff0ee; --ewf-pill-danger: #ce2c31;
  --ewf-pill-info-bg: #e6f4fe; --ewf-pill-info: #0d74ce;
  --ewf-pill-neutral-bg: #f0f0f0; --ewf-pill-neutral: #646464;
  --ewf-run-panel-height: 344px;
}
.ewf {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-height: inherit;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--ewf-bg);
  color: var(--ewf-text);
  font-family: var(--ewf-font);
  font-size: 14px;
  line-height: normal;
  container-type: inline-size;
}
:host([data-ewf-theme="dark"]) {
  --ewf-bg: #111113;
  --ewf-text: #ededed;
  --ewf-muted: #a0a0a0;
  --ewf-faint: #6e6e73;
  --ewf-border: #26262a;
  --ewf-control: #3a3a3f;
  --ewf-panel: #161618;
  --ewf-fill: #26262a;
  --ewf-canvas: #111113;
  --ewf-dot: #2a2a2f;
  --ewf-float-border: #2e2e33;
  --ewf-float-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  --ewf-edge: #6e6e73;
  --ewf-node-bg: #1c1c1f;
  --ewf-node-border: #2e2e33;
  --ewf-node-shadow: none;
  --ewf-node-shadow-selected: 0 0 0 4px rgba(255, 197, 61, 0.15);
  --ewf-accent-text: #ffca16;
  --ewf-accent-contrast: #2a1d00;
  --ewf-logo-bg: #ffc53d;
  --ewf-chip-bg: rgba(255, 197, 61, 0.14);
  --ewf-chip-text: #ffca16;
  --ewf-switch-on: #ededed;
  --ewf-switch-off: #3a3a3f;
  --ewf-knob: #111113;
  --ewf-condition-border: #5b4a78;
  --ewf-danger: #ff9592;
  --ewf-success: #3dd68c;
  --ewf-mini-node: #3a3a3f;
  --ewf-note-bg: #2a2410;
  --ewf-note-border: #4a3f1c;
  --ewf-menu-shadow: 0 10px 32px rgba(0, 0, 0, 0.5);
  --ewf-tone-amber-bg: rgba(255, 197, 61, 0.14); --ewf-tone-amber: #ffca16;
  --ewf-tone-blue-bg: rgba(0, 144, 255, 0.16); --ewf-tone-blue: #70b8ff;
  --ewf-tone-purple-bg: rgba(142, 78, 198, 0.22); --ewf-tone-purple: #d19dff;
  --ewf-tone-green-bg: rgba(48, 164, 108, 0.18); --ewf-tone-green: #3dd68c;
  --ewf-tone-red-bg: rgba(229, 72, 77, 0.18); --ewf-tone-red: #ff9592;
  --ewf-tone-gray-bg: #26262a; --ewf-tone-gray: #a0a0a0;
  --ewf-taken: #3dd68c;
  --ewf-not-taken: #55555c;
  --ewf-ok-text: #3dd68c;
  --ewf-warn-text: #ffca16;
  --ewf-error-text: #ff6369;
  --ewf-info-text: #70b8ff;
  --ewf-run-node-border: #2e3b33;
  --ewf-warn-node-bg: #221d10;
  --ewf-error-node-bg: #2a1416;
  --ewf-skipped-bg: #151517;
  --ewf-skipped-border: #3a3a3f;
  --ewf-skipped-text: #8b8b90;
  --ewf-run-ring: rgba(255, 197, 61, 0.15);
  --ewf-run-panel: #161618;
  --ewf-run-tab: #26262a;
  --ewf-track: #1f1f22;
  --ewf-card: #1f1f22;
  --ewf-row-selected: rgba(255, 197, 61, 0.08);
  --ewf-solid-bg: #ededed;
  --ewf-solid-text: #111113;
  --ewf-pill-warn-bg: rgba(255, 197, 61, 0.12); --ewf-pill-warn: #ffca16;
  --ewf-pill-success-bg: rgba(61, 214, 140, 0.12); --ewf-pill-success: #3dd68c;
  --ewf-pill-danger-bg: rgba(255, 99, 105, 0.14); --ewf-pill-danger: #ff9592;
  --ewf-pill-info-bg: rgba(0, 144, 255, 0.16); --ewf-pill-info: #70b8ff;
  --ewf-pill-neutral-bg: #26262a; --ewf-pill-neutral: #a0a0a0;
  color-scheme: dark;
}
.ewf *, .ewf *::before, .ewf *::after { box-sizing: border-box; }
:where(.ewf) :where(button, input, select, textarea) { font: inherit; color: inherit; margin: 0; }
:where(.ewf) :where(p) { margin: 0; }
.ewf-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.ewf button { cursor: pointer; }
.ewf button:disabled { cursor: default; opacity: 0.45; }
.ewf :focus-visible { outline: 2px solid var(--ewf-accent); outline-offset: 2px; }
.ewf-i { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex: none; }
.ewf-live { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* Header */
.ewf-header { flex: none; height: 56px; padding: 0 16px; display: flex; align-items: center; gap: 12px; border-bottom: 1px solid var(--ewf-border); background: var(--ewf-bg); min-width: 0; }
.ewf[data-mode="run"] .ewf-header { padding: 0 20px; }
.ewf-logo { width: 28px; height: 28px; border-radius: 8px; background: var(--ewf-logo-bg); color: var(--ewf-accent); display: flex; align-items: center; justify-content: center; flex: none; }
.ewf[data-theme="dark"] .ewf-logo { color: var(--ewf-accent-contrast); }
.ewf-crumb { font-size: 14px; color: var(--ewf-muted); text-decoration: none; background: none; border: 0; padding: 0; white-space: nowrap; }
.ewf-crumb:hover { color: var(--ewf-text); }
.ewf-sep { color: var(--ewf-faint); }
.ewf-title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.ewf-badge { font-size: 12px; font-weight: 500; padding: 2px 8px; border-radius: 999px; background: var(--ewf-fill); color: var(--ewf-muted); white-space: nowrap; }
.ewf-spacer { flex: 1; min-width: 0; }
.ewf-btn { position: relative; height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--ewf-text); display: flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap; flex: none; }
.ewf-btn--ghost { color: var(--ewf-muted); }
.ewf-btn--ghost:hover { background: var(--ewf-fill); color: var(--ewf-text); }
.ewf-btn--outline { border-color: var(--ewf-control); background: var(--ewf-bg); }
.ewf[data-theme="dark"] .ewf-btn--outline { background: transparent; }
.ewf-btn--outline:hover { background: var(--ewf-fill); }
.ewf-btn--primary { padding: 0 14px; border: 0; background: var(--ewf-accent); color: var(--ewf-accent-contrast); font-weight: 600; }
.ewf-btn--primary:hover { filter: brightness(0.97); }
.ewf-btn--solid { padding: 0 14px; border: 0; background: var(--ewf-solid-bg); color: var(--ewf-solid-text); font-weight: 600; }
.ewf-run-label { font-weight: 600; white-space: nowrap; }
.ewf-pill { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 500; padding: 3px 9px; border-radius: 999px; white-space: nowrap; background: var(--ewf-pill-neutral-bg); color: var(--ewf-pill-neutral); }
.ewf-pill::before { content: ""; width: 6px; height: 6px; border-radius: 3px; background: currentColor; }
.ewf-pill[data-tone="warning"] { background: var(--ewf-pill-warn-bg); color: var(--ewf-pill-warn); }
.ewf-pill[data-tone="warning"]::before { background: var(--ewf-accent); }
.ewf-pill[data-tone="success"] { background: var(--ewf-pill-success-bg); color: var(--ewf-pill-success); }
.ewf-pill[data-tone="danger"] { background: var(--ewf-pill-danger-bg); color: var(--ewf-pill-danger); }
.ewf-pill[data-tone="info"] { background: var(--ewf-pill-info-bg); color: var(--ewf-pill-info); }
.ewf-meta { font-size: 13px; color: var(--ewf-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }

/* Layout */
.ewf-body { flex: 1; min-height: 0; display: flex; position: relative; }
.ewf-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }

/* Palette */
.ewf-palette { width: 248px; flex: none; padding: 16px 12px; border-right: 1px solid var(--ewf-border); background: var(--ewf-panel); display: flex; flex-direction: column; gap: 14px; overflow-y: auto; }
.ewf-search { display: flex; align-items: center; gap: 8px; height: 38px; flex: none; padding: 0 10px; border: 1px solid var(--ewf-control); border-radius: 8px; background: var(--ewf-bg); color: var(--ewf-muted); }
.ewf-search input { border: 0; outline: 0; flex: 1; min-width: 0; background: transparent; color: var(--ewf-text); font-size: 14px; padding: 1px 2px; }
.ewf-search input::placeholder { color: var(--ewf-muted); }
.ewf-search:focus-within { border-color: var(--ewf-accent); box-shadow: 0 0 0 3px var(--ewf-run-ring); }
.ewf-kbd { font-size: 11px; border: 1px solid var(--ewf-control); border-radius: 4px; padding: 0 4px; color: var(--ewf-muted); line-height: normal; }
.ewf-group { display: flex; flex-direction: column; gap: 2px; }
.ewf-group-title { font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ewf-muted); padding: 0 8px 4px; }
.ewf-item { height: 32px; flex: none; padding: 0 8px; border: 0; border-radius: 6px; background: transparent; display: flex; align-items: center; gap: 10px; color: var(--ewf-text); text-align: left; cursor: grab !important; font-size: 14px; touch-action: none; }
.ewf-item:hover, .ewf-item.is-current { background: var(--ewf-fill); }
.ewf-item-icon { display: flex; }
.ewf-hint { margin: auto 0 0; font-size: 12px; line-height: 16px; color: var(--ewf-muted); padding: 0 8px; }
.ewf-empty { font-size: 13px; line-height: 18px; color: var(--ewf-muted); padding: 0 8px; }

/* Canvas */
.ewf-viewport { flex: 1; min-width: 0; min-height: 0; position: relative; overflow: hidden; background-color: var(--ewf-canvas); background-image: radial-gradient(var(--ewf-dot) 1px, transparent 1px); background-size: 16px 16px; touch-action: none; outline: none; cursor: default; user-select: none; -webkit-user-select: none; }
.ewf-viewport:focus-visible { box-shadow: inset 0 0 0 2px var(--ewf-accent); }
.ewf-viewport.is-panning { cursor: grabbing; }
.ewf-viewport.is-placing { cursor: crosshair; }
.ewf-world { position: absolute; left: 0; top: 0; width: 0; height: 0; transform-origin: 0 0; }
.ewf-edges { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: visible; pointer-events: none; }
.ewf-edge-line { fill: none; stroke: var(--ewf-edge); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.ewf-edge-hit { fill: none; stroke: transparent; stroke-width: 14; pointer-events: stroke; cursor: pointer; }
.ewf-edge.is-dashed .ewf-edge-line { stroke-dasharray: 6 6; }
.ewf-edge.is-selected .ewf-edge-line, .ewf-edge.is-drop .ewf-edge-line { stroke: var(--ewf-accent-text); }
.ewf-edge.is-taken .ewf-edge-line { stroke: var(--ewf-taken); }
.ewf-edge.is-muted .ewf-edge-line { stroke: var(--ewf-not-taken); stroke-dasharray: 6 6; }
.ewf-edge-head { fill: var(--ewf-edge); stroke: none; }
.ewf-edge.is-selected .ewf-edge-head, .ewf-edge.is-drop .ewf-edge-head { fill: var(--ewf-accent-text); }
.ewf-edge.is-taken .ewf-edge-head { fill: var(--ewf-taken); }
.ewf-edge.is-muted .ewf-edge-head { fill: var(--ewf-not-taken); }
.ewf-preview { fill: none; stroke: var(--ewf-accent-text); stroke-width: 2; stroke-dasharray: 4 4; stroke-linecap: round; }
.ewf-node { position: absolute; padding: 0 12px; display: flex; align-items: center; gap: 10px; background: var(--ewf-node-bg); border: 1px solid var(--ewf-node-border); border-radius: 12px; box-shadow: var(--ewf-node-shadow); color: var(--ewf-text); text-align: left; font-size: 14px; cursor: pointer !important; touch-action: none; }
.ewf-node:focus-visible { outline: 2px solid var(--ewf-accent); outline-offset: 3px; }
.ewf-node.is-selected { border: 2px solid var(--ewf-accent); box-shadow: var(--ewf-node-shadow-selected); }
.ewf-node--condition { border: 1px dashed var(--ewf-condition-border); }
.ewf-node--condition.is-selected { border: 2px dashed var(--ewf-accent); }
.ewf-node.is-dragging { cursor: grabbing !important; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14); }
.ewf-tile { width: 36px; height: 36px; border-radius: 9px; display: flex; align-items: center; justify-content: center; flex: none; }
.ewf-node--condition .ewf-tile { border-radius: 18px; }
.ewf-node-text { display: flex; flex-direction: column; min-width: 0; }
.ewf-node-title { font-weight: 600; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ewf-node-sub { font-size: 12px; line-height: 16px; color: var(--ewf-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
[data-tone="amber"].ewf-tile { background: var(--ewf-tone-amber-bg); color: var(--ewf-tone-amber); } [data-tone="amber"].ewf-item-icon { color: var(--ewf-tone-amber); }
[data-tone="blue"].ewf-tile { background: var(--ewf-tone-blue-bg); color: var(--ewf-tone-blue); } [data-tone="blue"].ewf-item-icon { color: var(--ewf-tone-blue); }
[data-tone="purple"].ewf-tile { background: var(--ewf-tone-purple-bg); color: var(--ewf-tone-purple); } [data-tone="purple"].ewf-item-icon { color: var(--ewf-tone-purple); }
[data-tone="green"].ewf-tile { background: var(--ewf-tone-green-bg); color: var(--ewf-tone-green); } [data-tone="green"].ewf-item-icon { color: var(--ewf-tone-green); }
[data-tone="red"].ewf-tile { background: var(--ewf-tone-red-bg); color: var(--ewf-tone-red); } [data-tone="red"].ewf-item-icon { color: var(--ewf-tone-red); }
[data-tone="gray"].ewf-tile { background: var(--ewf-tone-gray-bg); color: var(--ewf-tone-gray); } [data-tone="gray"].ewf-item-icon { color: var(--ewf-tone-gray); }

/* Run states on the canvas */
.ewf-node--run { gap: 10px; }
.ewf-node--run .ewf-node-title { font-size: 13px; }
.ewf-node--run .ewf-node-sub { color: var(--ewf-muted); }
.ewf-status { width: 20px; height: 20px; flex: none; }
.ewf-node--run.is-success, .ewf-node--run.is-running { border: 1px solid var(--ewf-run-node-border); box-shadow: none; }
.ewf-node--run.is-success .ewf-status { color: var(--ewf-taken); }
.ewf-node--run.is-running .ewf-status { color: var(--ewf-info-text); animation: ewf-spin 0.9s linear infinite; }
.ewf-node--run.is-warning { background: var(--ewf-warn-node-bg); border: 1px solid var(--ewf-accent); box-shadow: none; }
.ewf-node--run.is-warning .ewf-status { color: var(--ewf-accent); }
.ewf-node--run.is-warning .ewf-node-sub { color: var(--ewf-warn-text); }
.ewf-node--run.is-error { background: var(--ewf-error-node-bg); border: 1px solid var(--ewf-error-text); box-shadow: none; }
.ewf-node--run.is-error .ewf-status, .ewf-node--run.is-error .ewf-node-sub { color: var(--ewf-error-text); }
.ewf-node--run.is-skipped, .ewf-node--run.is-pending { background: var(--ewf-skipped-bg); border: 1px dashed var(--ewf-skipped-border); color: var(--ewf-skipped-text); box-shadow: none; }
.ewf-node--run.is-skipped .ewf-node-sub, .ewf-node--run.is-pending .ewf-node-sub { color: inherit; }
.ewf-node--run.ewf-node--condition.is-success { border: 1px dashed var(--ewf-condition-border); }
.ewf-node--run.is-selected { border-width: 2px; border-style: solid; box-shadow: 0 0 0 4px var(--ewf-run-ring); }
.ewf-node--run.is-selected.is-success, .ewf-node--run.is-selected.is-running { border-color: var(--ewf-taken); }
@keyframes ewf-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .ewf-node--run.is-running .ewf-status { animation: none; } }

.ewf-port { position: absolute; width: 10px; height: 10px; padding: 0; border-radius: 5px; background: var(--ewf-node-bg); border: 2px solid var(--ewf-accent); }
.ewf-port[data-port="out"], .ewf-port[data-port="side"] { cursor: crosshair !important; touch-action: none; }
.ewf-port[data-port="out"]:hover, .ewf-port[data-port="side"]:hover { background: var(--ewf-accent); }
.ewf-port.is-idle { border-color: var(--ewf-edge); }
.ewf-insert { position: absolute; width: 24px; height: 24px; padding: 0; border-radius: 12px; border: 1px solid var(--ewf-edge); background: var(--ewf-node-bg); color: var(--ewf-text); display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12); }
.ewf-insert:hover { border-color: var(--ewf-accent-text); color: var(--ewf-accent-text); }
.ewf-insert .ewf-i { width: 12px; height: 12px; }
.ewf-edge-label { position: absolute; font-size: 13px; line-height: 16px; font-weight: 500; color: var(--ewf-muted); white-space: nowrap; pointer-events: none; }
.ewf-edge-label[data-align="center"] { transform: translateX(-50%); }
.ewf-edge-label[data-align="start"] { padding: 0 3px; }
.ewf-edge-label.is-dashed { padding: 0 4px; }
.ewf-edge-label.is-dashed[data-align="start"] { padding: 0 7.5px; }
.ewf-edge-label[data-tone="danger"] { color: var(--ewf-danger); }
.ewf-edge-label[data-tone="success"] { color: var(--ewf-success); }
.ewf-edge-label.is-taken { color: var(--ewf-taken); }
.ewf-edge-label.is-dashed { font-weight: 400; background: var(--ewf-canvas); }
.ewf-edge-label.is-muted { color: var(--ewf-skipped-text); font-weight: 400; }
.ewf-note { position: absolute; display: flex; flex-direction: column; background: var(--ewf-note-bg); border: 1px solid var(--ewf-note-border); border-radius: 10px; box-shadow: var(--ewf-node-shadow); overflow: hidden; }
.ewf-note-bar { height: 22px; flex: none; display: flex; justify-content: flex-end; align-items: center; padding: 0 4px; cursor: grab; }
.ewf-note-bar button { width: 18px; height: 18px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--ewf-muted); display: flex; align-items: center; justify-content: center; }
.ewf-note-bar .ewf-i { width: 12px; height: 12px; }
.ewf-note textarea { flex: 1; border: 0; resize: none; background: transparent; padding: 0 10px 10px; font-size: 13px; line-height: 18px; outline: none; user-select: text; -webkit-user-select: text; }

.ewf-tools { position: absolute; right: 14px; top: 16px; height: 40px; padding: 4px; display: flex; gap: 4px; background: var(--ewf-bg); border: 1px solid var(--ewf-float-border); border-radius: 10px; box-shadow: var(--ewf-float-shadow); }
.ewf-tool { width: 32px; height: 30px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--ewf-muted); display: flex; align-items: center; justify-content: center; }
.ewf-tool:hover:not(:disabled), .ewf-tool[aria-pressed="true"] { background: var(--ewf-fill); color: var(--ewf-text); }
.ewf-tool--add { display: none; }
.ewf-minimap { position: absolute; left: 16px; bottom: 64px; width: 120px; height: 88px; background: var(--ewf-bg); border: 1px solid var(--ewf-float-border); border-radius: 8px; overflow: hidden; cursor: pointer; }
.ewf-mini-node { position: absolute; border-radius: 2px; background: var(--ewf-mini-node); }
.ewf-mini-node.is-condition { border-radius: 4px; }
.ewf-mini-node.is-selected { background: var(--ewf-accent); }
.ewf-mini-view { position: absolute; border: 1.5px solid var(--ewf-accent-text); border-radius: 4px; }
.ewf-zoom { position: absolute; left: 16px; bottom: 16px; height: 32px; display: flex; align-items: center; background: var(--ewf-bg); border: 1px solid var(--ewf-float-border); border-radius: 8px; }
.ewf[data-mode="run"] .ewf-zoom { left: auto; right: 26px; background: var(--ewf-node-bg); color: var(--ewf-muted); }
.ewf-zoom button { width: 32px; height: 30px; padding: 0; border: 0; background: transparent; color: var(--ewf-muted); display: flex; align-items: center; justify-content: center; }
.ewf-zoom button:hover { color: var(--ewf-text); }
.ewf-zoom .ewf-zoom-fit { border-left: 1px solid var(--ewf-border); }
.ewf[data-mode="run"] .ewf-zoom .ewf-zoom-fit { border-left-color: var(--ewf-float-border); }
.ewf-zoom-value { font-size: 12px; font-variant-numeric: tabular-nums; width: 40px; text-align: center; color: var(--ewf-text); }
.ewf[data-mode="run"] .ewf-zoom-value { font-variant-numeric: normal; }
/* The legend sits on a patch of canvas so steps scrolled under it stay readable; its text keeps the mockup's 28/24 spot. */
.ewf-legend { position: absolute; left: 20px; top: 18px; padding: 6px 8px; border-radius: 8px; background: var(--ewf-canvas); display: flex; flex-wrap: wrap; gap: 4px 16px; max-width: calc(100% - 40px); font-size: 12px; color: var(--ewf-muted); pointer-events: none; }
.ewf-legend span { display: flex; align-items: center; gap: 6px; }
.ewf-legend-taken { width: 16px; height: 2px; background: var(--ewf-taken); }
.ewf-legend-muted { width: 16px; height: 0; border-top: 2px dashed var(--ewf-not-taken); }
.ewf-legend-attention { width: 8px; height: 8px; border-radius: 4px; background: var(--ewf-accent); }
.ewf-ghost { position: fixed; z-index: 10; pointer-events: none; opacity: 0.92; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18); }

/* Inspector */
.ewf-inspector { width: 312px; flex: none; border-left: 1px solid var(--ewf-border); background: var(--ewf-bg); display: flex; flex-direction: column; min-height: 0; }
.ewf-insp-head { padding: 16px 20px 12px; display: flex; align-items: center; gap: 12px; }
.ewf-insp-names { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.ewf-insp-title { font-weight: 600; font-size: 15px; border: 0; padding: 0; background: transparent; color: var(--ewf-text); min-width: 0; width: 100%; outline: none; border-radius: 4px; text-overflow: ellipsis; line-height: 18px; }
.ewf-insp-title:hover { box-shadow: 0 0 0 4px var(--ewf-fill); background: var(--ewf-fill); }
.ewf-insp-title--static { margin: 0; }
.ewf-insp-title--static:hover { box-shadow: none; background: transparent; }
.ewf-group-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.ewf-group-item { width: 100%; height: 34px; padding: 0 8px; border: 0; border-radius: 6px; background: transparent; display: flex; align-items: center; gap: 10px; text-align: left; font-size: 13px; color: var(--ewf-text); }
.ewf-group-item:hover, .ewf-group-item:focus-visible { background: var(--ewf-fill); outline: none; }
.ewf-group-item > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ewf-danger-btn { color: var(--ewf-danger); }
.ewf-insp-foot .ewf-danger-btn { flex: 1; }
.ewf-node.is-disabled { border-style: dashed; }
/* Only the icon fades: the words stay readable (a turned-off step can still be focused and edited). */
.ewf-node.is-disabled .ewf-tile { opacity: 0.5; filter: grayscale(1); }
.ewf-node.is-disabled .ewf-node-title, .ewf-node.is-disabled .ewf-node-sub { color: var(--ewf-muted); }
.ewf-node.is-disabled .ewf-node-title { text-decoration: line-through; }
.ewf-node-retry { position: absolute; right: 8px; top: 6px; display: flex; align-items: center; gap: 2px; font-size: 11px; font-weight: 500; color: var(--ewf-muted); }
.ewf-port[data-port="error"] { cursor: crosshair !important; touch-action: none; border-color: var(--ewf-danger); }
.ewf-port[data-port="error"]:hover { background: var(--ewf-danger); }
.ewf-off-note { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 10px 12px; border-radius: 8px; background: var(--ewf-fill); font-size: 12px; line-height: 16px; color: var(--ewf-muted); }
.ewf-error-section { display: flex; flex-direction: column; gap: 16px; padding-top: 4px; }
.ewf-error-section [hidden] { display: none; }
.ewf-suggest { position: absolute; overflow-x: hidden; z-index: 21; margin: 0; padding: 6px; list-style: none; background: var(--ewf-bg); border: 1px solid var(--ewf-float-border); border-radius: 10px; box-shadow: var(--ewf-menu-shadow); display: flex; flex-direction: column; gap: 1px; }
.ewf-suggest[hidden] { display: none; }
.ewf-suggest-item { min-height: 30px; padding: 4px 8px; border-radius: 6px; display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--ewf-text); cursor: pointer; }
.ewf-suggest-more { padding: 6px 8px 4px; color: var(--ewf-muted); font-size: 12px; }
.ewf-suggest-item .ewf-mono { font-family: var(--ewf-mono); font-size: 12px; flex: none; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ewf-suggest-item .ewf-menu-aside { margin-left: auto; min-width: 0; color: var(--ewf-muted); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ewf-suggest-item.is-active, .ewf-suggest-item:hover { background: var(--ewf-fill); }
.ewf-keys { position: absolute; z-index: 30; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(440px, calc(100% - 32px)); max-height: calc(100% - 32px); overflow-y: auto; padding: 16px 20px 20px; background: var(--ewf-bg); border: 1px solid var(--ewf-float-border); border-radius: 12px; box-shadow: var(--ewf-menu-shadow); }
.ewf-keys-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.ewf-keys-title { margin: 0; font-size: 15px; font-weight: 600; }
.ewf-keys-list { margin: 0; display: grid; grid-template-columns: 1fr auto; gap: 8px 16px; font-size: 13px; }
.ewf-keys-list dt { color: var(--ewf-text); }
.ewf-keys-list dd { margin: 0; text-align: right; white-space: nowrap; }
.ewf-keys-list kbd { display: inline-block; min-width: 20px; padding: 1px 6px; border: 1px solid var(--ewf-control); border-bottom-width: 2px; border-radius: 5px; font-family: var(--ewf-font); font-size: 12px; text-align: center; color: var(--ewf-muted); background: var(--ewf-bg); }
.ewf-marquee { position: absolute; z-index: 3; pointer-events: none; border: 1px solid var(--ewf-accent); background: color-mix(in srgb, var(--ewf-accent) 8%, transparent); border-radius: 2px; }
.ewf-menu-item.is-disabled { color: var(--ewf-muted); opacity: 0.6; cursor: default; }
.ewf-menu-item.is-disabled:hover { background: transparent; }
.ewf-insp-title:focus { box-shadow: 0 0 0 4px var(--ewf-bg), 0 0 0 5px var(--ewf-accent); }
.ewf-insp-sub { font-size: 12px; color: var(--ewf-muted); }
.ewf-icon-btn { width: 28px; height: 28px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--ewf-muted); display: flex; align-items: center; justify-content: center; flex: none; }
.ewf-icon-btn:hover { background: var(--ewf-fill); color: var(--ewf-text); }
.ewf-tabs { display: flex; gap: 16px; padding: 0 20px; border-bottom: 1px solid var(--ewf-border); flex: none; }
.ewf-tab { height: 36px; padding: 0; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--ewf-muted); }
.ewf-tab[aria-selected="true"] { border-bottom-color: var(--ewf-text); font-weight: 500; color: var(--ewf-text); }
.ewf-insp-body { padding: 16px 20px; display: flex; flex-direction: column; gap: 16px; flex: 1; overflow-y: auto; min-height: 0; }
.ewf-field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 500; }
.ewf-control { display: flex; align-items: center; justify-content: space-between; height: 36px; width: 100%; padding: 0 10px; border: 1px solid var(--ewf-control); border-radius: 8px; font-weight: 400; font-size: 13px; background: var(--ewf-bg); color: var(--ewf-text); text-align: left; }
.ewf-control:focus { outline: none; border-color: var(--ewf-accent); box-shadow: 0 0 0 3px var(--ewf-run-ring); }
textarea.ewf-control { height: 76px; padding: 8px 10px; resize: vertical; line-height: 18px; }
.ewf-select { position: relative; display: block; }
.ewf-select select { appearance: none; -webkit-appearance: none; padding-right: 32px; }
.ewf-select .ewf-i { position: absolute; right: 11px; top: 10px; color: var(--ewf-muted); pointer-events: none; }
.ewf-ref { justify-content: flex-start; gap: 6px; font-family: var(--ewf-mono); font-size: 12px; }
.ewf-chip { padding: 1px 6px; border-radius: 4px; background: var(--ewf-chip-bg); color: var(--ewf-chip-text); }
.ewf-placeholder { color: var(--ewf-muted); font-family: var(--ewf-font); font-size: 13px; }
.ewf-switches { display: flex; flex-direction: column; gap: 10px; }
.ewf-section-title { font-size: 13px; font-weight: 500; }
.ewf-switch-row { display: flex; align-items: center; justify-content: space-between; font-size: 13px; }
.ewf-switch { position: relative; width: 34px; height: 20px; padding: 0; border: 0; border-radius: 10px; background: var(--ewf-switch-off); flex: none; }
.ewf-switch::after { content: ""; position: absolute; left: 2px; top: 2px; width: 16px; height: 16px; border-radius: 8px; background: var(--ewf-knob); transition: transform 0.15s ease; }
.ewf-switch[aria-checked="true"] { background: var(--ewf-switch-on); }
.ewf-switch[aria-checked="true"]::after { transform: translateX(14px); }
@media (prefers-reduced-motion: reduce) { .ewf-switch::after { transition: none; } }
.ewf-outputs { display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
.ewf-output-row { display: flex; justify-content: space-between; gap: 12px; color: var(--ewf-muted); font-family: var(--ewf-mono); font-size: 12px; }
.ewf-output-row span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ewf-muted-text { font-size: 13px; line-height: 18px; color: var(--ewf-muted); font-weight: 400; }
.ewf-subhead { font-size: 12px; color: var(--ewf-muted); margin-top: 4px; }
.ewf-conn-row { display: flex; align-items: center; gap: 8px; font-size: 13px; min-height: 28px; }
.ewf-conn-row > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ewf-conn-tag { font-size: 12px; color: var(--ewf-muted); }
.ewf-insp-foot { padding: 12px 20px 16px; border-top: 1px solid var(--ewf-border); display: flex; gap: 8px; flex: none; }
.ewf-insp-foot .ewf-btn { height: 34px; }
.ewf-insp-foot .ewf-test { flex: 1; }
.ewf-insp-foot .ewf-more { width: 34px; padding: 0; }
.ewf-insp-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 24px; text-align: center; font-size: 13px; line-height: 18px; color: var(--ewf-muted); }
.ewf-insp-empty .ewf-tile { color: var(--ewf-muted); background: var(--ewf-fill); }
.ewf-btn--danger { color: var(--ewf-danger); border-color: var(--ewf-control); }

/* Menus */
.ewf-menu { position: absolute; z-index: 20; min-width: 200px; max-width: 280px; max-height: 320px; overflow-y: auto; padding: 6px; background: var(--ewf-bg); border: 1px solid var(--ewf-float-border); border-radius: 10px; box-shadow: var(--ewf-menu-shadow); display: flex; flex-direction: column; gap: 1px; }
.ewf-menu-title { font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ewf-muted); padding: 8px 8px 4px; }
.ewf-menu-item { height: 32px; flex: none; padding: 0 8px; border: 0; border-radius: 6px; background: transparent; display: flex; align-items: center; gap: 10px; text-align: left; font-size: 13px; color: var(--ewf-text); }
.ewf-menu-item:hover, .ewf-menu-item:focus-visible { background: var(--ewf-fill); outline: none; }
.ewf-menu-item.is-danger { color: var(--ewf-danger); }
.ewf-menu-item .ewf-mono { font-family: var(--ewf-mono); font-size: 12px; }
.ewf-menu-item .ewf-menu-aside { margin-left: auto; color: var(--ewf-muted); font-size: 12px; }

/* Run panel */
.ewf-run { flex: none; height: var(--ewf-run-panel-height); border-top: 1px solid var(--ewf-border); background: var(--ewf-run-panel); display: flex; min-height: 0; }
.ewf-run-steps { flex: 0 1 760px; min-width: 0; border-right: 1px solid var(--ewf-border); display: flex; flex-direction: column; }
.ewf-run-head { height: 44px; flex: none; padding: 0 16px; display: flex; align-items: center; gap: 4px; border-bottom: 1px solid var(--ewf-border); }
.ewf-run-tabs { display: flex; gap: 4px; }
.ewf-run-tab { height: 28px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; color: var(--ewf-muted); font-size: 13px; }
.ewf-run-tab[aria-selected="true"] { background: var(--ewf-run-tab); color: var(--ewf-text); font-weight: 500; }
.ewf-run-scale { font-size: 12px; color: var(--ewf-muted); font-family: var(--ewf-mono); }
.ewf-table { display: flex; flex-direction: column; padding: 4px 0; overflow-y: auto; min-height: 0; }
.ewf-tr { position: relative; height: 36px; flex: none; padding: 0 16px; display: flex; align-items: center; font-size: 13px; }
.ewf-tr--head { height: 30px; font-size: 11px; font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: var(--ewf-skipped-text); }
.ewf-tr.is-selected { background: var(--ewf-row-selected); box-shadow: inset 2px 0 0 var(--ewf-accent); }
.ewf-tr.is-selected .ewf-td-step { font-weight: 600; }
.ewf-tr.is-skipped, .ewf-tr.is-pending { color: var(--ewf-skipped-text); }
.ewf-td-step { width: 220px; flex: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-right: 8px; }
.ewf-row-btn { all: unset; cursor: pointer; }
.ewf-row-btn::after { content: ""; position: absolute; inset: 0; }
.ewf-row-btn:focus-visible::after { outline: 2px solid var(--ewf-accent); outline-offset: -2px; }
.ewf-td-status { width: 120px; flex: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-right: 8px; }
.ewf-td-status.is-success { color: var(--ewf-ok-text); }
.ewf-td-status.is-warning { color: var(--ewf-warn-text); }
.ewf-td-status.is-error { color: var(--ewf-error-text); }
.ewf-td-status.is-running { color: var(--ewf-info-text); }
.ewf-td-time { width: 88px; flex: none; text-align: right; padding-right: 16px; font-family: var(--ewf-mono); font-size: 12px; color: var(--ewf-muted); }
.ewf-tr--head .ewf-td-time { font-family: inherit; font-size: inherit; color: inherit; }
.ewf-tr.is-skipped .ewf-td-time { color: inherit; }
.ewf-td-bar { flex: 1; height: 8px; position: relative; border-radius: 4px; background: var(--ewf-track); }
.ewf-tr--head .ewf-td-bar { height: auto; background: none; }
.ewf-bar { position: absolute; top: 0; height: 8px; min-width: 3px; border-radius: 4px; background: var(--ewf-taken); }
.ewf-bar.is-warning { background: var(--ewf-accent); }
.ewf-bar.is-error { background: var(--ewf-error-text); }
.ewf-bar.is-running { background: var(--ewf-info-text); }
.ewf-run-pre { margin: 0; padding: 12px 16px; overflow: auto; font-family: var(--ewf-mono); font-size: 12px; line-height: 18px; color: var(--ewf-text); white-space: pre-wrap; flex: 1; min-height: 0; }
.ewf-run-empty { padding: 16px; font-size: 13px; color: var(--ewf-muted); }
.ewf-run-output { flex: 1; min-width: 0; padding: 14px 20px; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; }
.ewf-run-output-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.ewf-run-output-head > span { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ewf-run-output-head .ewf-btn { height: 28px; padding: 0 10px; border-radius: 7px; font-size: 12px; }
.ewf-issues { display: flex; flex-direction: column; gap: 8px; }
.ewf-issue { padding: 10px 12px; border-radius: 9px; background: var(--ewf-card); display: flex; flex-direction: column; gap: 4px; }
.ewf-issue-title { font-size: 13px; font-weight: 500; }
.ewf-issue-detail { font-size: 12px; color: var(--ewf-muted); font-family: var(--ewf-mono); }
.ewf-run-note { font-size: 12px; color: var(--ewf-muted); }

/* Problems: markers on steps, messages under fields, the header's list */
.ewf-node.has-error:not(.is-selected) { border-color: var(--ewf-error-text); }
.ewf-node-issue { position: absolute; top: -8px; right: -8px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--ewf-error-text); color: #fff; font-size: 11px; font-weight: 700; line-height: 18px; text-align: center; box-shadow: 0 0 0 2px var(--ewf-canvas); }
.ewf-node.has-warning .ewf-node-issue { background: var(--ewf-accent); color: var(--ewf-accent-contrast); }
.ewf-field-wrap { display: contents; }
.ewf-field-msg { margin-top: -10px; font-size: 12px; line-height: 16px; color: var(--ewf-muted); }
.ewf-field-msg.is-error { color: var(--ewf-error-text); }
.ewf-field-wrap.is-invalid .ewf-control { border-color: var(--ewf-error-text); }
.ewf-field-status { margin-top: -10px; font-size: 12px; color: var(--ewf-muted); }
.ewf-field-status.is-failed { color: var(--ewf-error-text); }
.ewf-link { border: 0; background: none; padding: 0; color: var(--ewf-text); font-size: 12px; font-weight: 600; text-decoration: underline; }
.ewf-custom { display: flex; flex-direction: column; gap: 6px; font-weight: 400; }
.ewf-step-issues { margin: 0; padding: 10px 12px 10px 28px; border-radius: 8px; background: var(--ewf-error-node-bg); color: var(--ewf-error-text); font-size: 12px; line-height: 17px; display: flex; flex-direction: column; gap: 4px; }
.ewf-step-issues li.is-warning { color: var(--ewf-warn-text); }
.ewf-step-issues:not(:has(li:not(.is-warning))) { background: var(--ewf-warn-node-bg); }
.ewf-step-issues[hidden] { display: none; }
.ewf-issues-btn { color: var(--ewf-warn-text); }
.ewf-issues-btn.is-error { color: var(--ewf-error-text); }
.ewf-menu-item:has(.ewf-issue-where) { height: auto; padding: 6px 8px; flex-direction: column; align-items: flex-start; gap: 2px; }
.ewf-menu-item:has(.ewf-issue-where) .ewf-menu-aside { margin-left: 0; }
.ewf-issue-where { font-weight: 600; }

/* Narrow containers: the palette gives way to an "Add step" button, the inspector floats over the canvas. */
@container (max-width: 900px) {
  .ewf-palette { display: none; }
  .ewf-tool--add { display: flex; }
}
@container (max-width: 640px) {
  .ewf-inspector { position: absolute; right: 0; top: 0; bottom: 0; width: min(312px, 100%); z-index: 5; box-shadow: var(--ewf-menu-shadow); }
  .ewf-inspector.is-empty { display: none; }
  .ewf-run { flex-direction: column; height: auto; max-height: 60%; }
  .ewf-run-steps { flex: none; border-right: 0; border-bottom: 1px solid var(--ewf-border); }
  .ewf-td-bar { display: none; }
  .ewf-td-step { width: auto; flex: 1 1 0; min-width: 0; }
  .ewf-td-time { width: 72px; padding-right: 0; }
  /* The buttons wrap onto a second row rather than scroll out of sight. */
  .ewf-header { flex-wrap: wrap; height: auto; min-height: 56px; gap: 8px; padding: 10px 12px; }
  .ewf[data-mode="run"] .ewf-header { padding: 10px 12px; }
  .ewf-header .ewf-meta, .ewf-header .ewf-badge, .ewf-header .ewf-crumb, .ewf-header .ewf-sep { display: none; }
  .ewf-header .ewf-btn:has(.ewf-i) { padding: 0 8px; }
  .ewf-header .ewf-btn:has(.ewf-i) .ewf-btn-text { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
`;
