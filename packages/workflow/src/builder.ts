import { WORKFLOW_CSS } from './styles';
import { icon, type UiIconName } from './icons';
import {
  labelPlacement,
  longestSegment,
  routeEdge, routeErrorEdge,
  routePath,
  segmentMiddle,
  tidyLayout,
  unionRect,
  type Point,
  type Rect,
} from './geometry';
import {
  DEFAULT_NODE_SIZE,
  History,
  ancestors,
  canConnect,
  clone,
  descendants,
  findEdge,
  findNode,
  nodeSize,
  normalizeGraph,
  outgoing,
  removeNodes,
  expressionNames,
  uid,
} from './model';
import type {
  WorkflowAction,
  WorkflowActionDetail,
  WorkflowBuilderOptions,
  WorkflowChange,
  WorkflowChangeKind,
  WorkflowEdge,
  WorkflowErrorHandling,
  WorkflowEdgeTone,
  WorkflowField,
  WorkflowFieldContext,
  WorkflowFieldOption,
  WorkflowGraph,
  WorkflowIcon,
  WorkflowIconName,
  WorkflowIssue,
  WorkflowLabels,
  WorkflowMode,
  WorkflowNode,
  WorkflowRun,
  WorkflowRunStep,
  WorkflowStepStatus,
  WorkflowStepType,
  WorkflowTheme,
  WorkflowTone,
} from './types';

export const DEFAULT_LABELS: WorkflowLabels = {
  searchSteps: 'Search steps',
  paletteHint: 'Drag a step onto the canvas, or onto a line to insert it.',
  noStepsMatch: 'No steps match.',
  versions: 'Versions',
  testRun: 'Test run',
  activate: 'Activate',
  settings: 'Settings',
  input: 'Input',
  output: 'Output',
  testStep: 'Test this step',
  moreActions: 'More actions',
  closeInspector: 'Close inspector',
  outputs: 'Outputs',
  emptyInspector: 'Select a step to see its settings.',
  step: 'Step',
  duplicate: 'Duplicate',
  delete: 'Delete',
  select: 'Select',
  addNote: 'Add a note',
  tidy: 'Tidy layout',
  undo: 'Undo',
  redo: 'Redo',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fit: 'Fit to screen',
  minimap: 'Minimap',
  addStep: 'Add step',
  addStepBetween: 'Add a step between {from} and {to}',
  canvas: 'Workflow canvas',
  connection: 'Connection',
  label: 'Label',
  style: 'Style',
  dashed: 'Dashed line',
  removeConnection: 'Remove connection',
  goesTo: 'Goes to',
  addConnection: 'Add a connection…',
  noUpstream: 'No earlier step shares values yet.',
  inputHint: 'Values from earlier steps that this one can use.',
  pathTaken: 'Path taken',
  notTaken: 'Not taken',
  needsAttention: 'Needs attention',
  steps: 'Steps',
  data: 'Data',
  logs: 'Logs',
  stepColumn: 'Step',
  statusColumn: 'Status',
  timeColumn: 'Time',
  timelineColumn: 'Timeline',
  runFrom: 'Run from this step',
  rerun: 'Re-run',
  editWorkflow: 'Edit workflow',
  ran: 'Ran',
  failed: 'Failed',
  running: 'Running',
  skipped: 'Skipped',
  pending: 'Pending',
  noOutput: 'This step produced no output.',
  noLogs: 'No log lines.',
  yes: 'Yes',
  no: 'No',
  note: 'Note',
  stepName: 'Step name',
  styleDefault: 'Default',
  styleSuccess: 'Success',
  styleDanger: 'Danger',
  noRun: 'No run to show.',
  deleteNote: 'Delete note',
  connectFrom: 'Drag to connect {step} to another step',
  loadingOptions: 'Loading options…',
  optionsFailed: 'The options did not load.',
  retry: 'Try again',
  required: '{field} is required',
  belowMin: '{field} must be at least {min}',
  aboveMax: '{field} must be at most {max}',
  noTrigger: 'Add a trigger to start the workflow',
  unreachable: 'Not connected to a trigger',
  conditionLines: 'Needs a line for each answer',
  issues: 'Problems',
  issueOne: '1 problem',
  notAnOption: '{value} is not one of the {field} options',
  issueCount: '{count} problems',
  workflowIssue: 'Workflow',
  stepsSelected: '{count} steps selected',
  stepsPasted: '{count} steps pasted',
  groupHint: 'Drag one to move them all',
  copy: 'Copy',
  cut: 'Cut',
  paste: 'Paste',
  selectAll: 'Select all',
  openSettings: 'Open settings',
  turnOff: 'Turn off',
  turnOn: 'Turn on',
  turnedOff: 'Turned off',
  turnedOffHint: 'This step is turned off: runs pass over it and its settings are not checked.',
  whenFails: 'When this step fails',
  retries: 'Retries',
  retryDelay: 'Seconds between tries',
  thenLabel: 'Then',
  thenStop: 'Stop the workflow',
  thenContinue: 'Carry on with the next step',
  thenBranch: 'Follow the error line',
  onErrorLine: 'On error',
  needsErrorLine: 'Add a line for when this step fails',
  retryCount: 'Tries {count} more times',
  connectError: 'Drag to add the line {step} takes when it fails',
  expressionHint: 'Type {{ to use a value from an earlier step',
  unknownValue: '{name} is not a value an earlier step makes',
  valueSuggestions: 'Values from earlier steps',
  suggestionCount: '{count} values',
  moreSuggestions: '{count} more: keep typing to narrow the list',
  shortcuts: 'Keyboard shortcuts',
  close: 'Close',
  moveStep: 'Move the step (Shift: further)',
  nextStep: 'Go to the next or previous step',
  selectSeveral: 'Select several steps',
  zoomInOut: 'Zoom in or out',
  openMenu: 'Open the menu',
  copyPaste: 'Copy, cut and paste',
};

type Selection = { kind: 'node' | 'edge'; id: string } | null;

/** Marks clipboard text as steps copied from a workflow builder. */
const CLIP_KEY = 'editora-workflow';
const CLIP_MIME = 'application/x-editora-workflow+json';

export interface WorkflowEventMap {
  change: { graph: WorkflowGraph; change: WorkflowChange };
  /** `ids` lists every selected step, when several are. */
  select: { id: string | null; kind: 'node' | 'edge' | null; ids: string[] };
  action: WorkflowActionDetail;
  issues: { issues: WorkflowIssue[] };
}

type Drag =
  | { kind: 'pan'; startX: number; startY: number; viewX: number; viewY: number; moved: boolean }
  | { kind: 'node' | 'note'; id: string; startX: number; startY: number; nodeX: number; nodeY: number; moved: boolean; group?: Array<{ id: string; x: number; y: number }> }
  | { kind: 'marquee'; start: Point; base: string[]; moved: boolean }
  | { kind: 'connect'; from: string; start: Point; error?: boolean }
  | { kind: 'minimap'; scale: number; ox: number; oy: number };

interface PaletteDrag {
  type: string;
  startX: number;
  startY: number;
  moved: boolean;
  ghost: HTMLElement | null;
  dropEdge: string | null;
}

type Child = Node | string | null | undefined | false;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key === 'text') el.textContent = String(value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value as EventListener);
    else if (key === 'value' && 'value' in el) (el as HTMLInputElement).value = String(value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children) if (child !== null && child !== undefined && child !== false) el.append(child);
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function s(tag: string, attrs: Record<string, string> = {}): SVGElement {
  const el = document.createElementNS(SVG_NS, tag) as SVGElement;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

const RAN: ReadonlySet<WorkflowStepStatus> = new Set(['success', 'warning', 'error', 'running']);

let sharedSheet: CSSStyleSheet | null = null;
function canAdopt(root: ShadowRoot): boolean {
  return typeof CSSStyleSheet !== 'undefined' && 'replaceSync' in CSSStyleSheet.prototype && 'adoptedStyleSheets' in root;
}

/**
 * Wraps the words of each header button in a span, so a narrow container can
 * hide them visually and keep the icon, with the words still read out.
 */
function wrapButtonText(header: HTMLElement): HTMLElement {
  header.querySelectorAll('.ewf-btn').forEach((btn) => {
    btn.childNodes.forEach((node) => {
      if (node.nodeType === 3 && node.textContent?.trim()) {
        const span = document.createElement('span');
        span.className = 'ewf-btn-text';
        node.replaceWith(span);
        span.append(node);
      }
    });
  });
  return header;
}

/** Duration as the run view writes it: "12 ms", "2.31 s". */
export function formatDuration(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) return '—';
  if (ms < 100) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

/**
 * The workflow builder: a step palette, a canvas you can pan and zoom, a settings panel, and a run view that shows
 * which path a run took and how long each step took. It renders into the host element's shadow root.
 */
export class WorkflowBuilder {
  readonly host: HTMLElement;
  readonly shadowRoot: ShadowRoot;

  private opts: WorkflowBuilderOptions;
  private labels: WorkflowLabels;
  private graph: WorkflowGraph;
  private saved: string;
  private history = new History();
  private historyTimer: ReturnType<typeof setTimeout> | null = null;
  private types = new Map<string, WorkflowStepType>();
  private selection: Selection = null;
  /** Every selected step, when two or more are; `selection` is the one the keyboard and the panel follow. */
  private picked = new Set<string>();
  /** The last steps copied, for the menu's Paste when the system clipboard cannot be read. */
  private clip: string | null = null;
  private pasteCount = 0;
  private runSelection: string | null = null;
  private view = { x: 0, y: 0, zoom: 1 };
  private inspectorTab: 'settings' | 'input' | 'output' = 'settings';
  private runTab: 'steps' | 'data' | 'logs' = 'steps';
  private query = '';
  private tool: 'select' | 'note' = 'select';
  private hoverEdge: string | null = null;
  private hoverNode: string | null = null;
  private hoverTimer: ReturnType<typeof setTimeout> | null = null;
  private drag: Drag | null = null;
  private paletteDrag: PaletteDrag | null = null;
  private suppressPaletteClick = false;
  private routes = new Map<string, Point[]>();
  private nodeEls = new Map<string, HTMLButtonElement>();
  private edgeEls = new Map<string, { key: string; g: SVGElement; label: HTMLElement | null }>();
  private miniSize: { width: number; height: number } | null = null;
  /** The canvas size, read once per resize: reading it after DOM changes forces a layout of every card. */
  private vpSize: { width: number; height: number } | null = null;
  private miniObserver: ResizeObserver | null = null;
  private noteEls = new Map<string, HTMLElement>();
  private menu: { el: HTMLElement; anchor: HTMLElement | null } | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private styleEl: HTMLStyleElement | null = null;
  private focusAfterRender: string | null = null;
  private destroyed = false;
  private readonly prefix = uid('ewf');
  private listeners: { [K in keyof WorkflowEventMap]: Set<(detail: WorkflowEventMap[K]) => void> } = {
    change: new Set(),
    select: new Set(),
    action: new Set(),
    issues: new Set(),
  };
  private issues: WorkflowIssue[] = [];
  private issueKey = '';
  /** Options fetched by `loadOptions`, per step, field and the settings it depends on. */
  private optionCache = new Map<string, { status: 'loading' | 'ready' | 'error'; options: Array<string | WorkflowFieldOption> }>();
  /** Fields of the step open in the inspector, so messages update without rebuilding it (keeps focus and caret). */
  private fieldEls = new Map<string, { wrap: HTMLElement; msg: HTMLElement; control?: HTMLElement; field: WorkflowField; nodeId: string }>();
  private stepIssueBox: HTMLElement | null = null;
  private fieldCleanups: Array<() => void> = [];
  private el: {
    root: HTMLDivElement;
    live?: HTMLElement;
    header?: HTMLElement;
    palette?: HTMLElement;
    groups?: HTMLElement;
    search?: HTMLInputElement;
    viewport?: HTMLElement;
    world?: HTMLElement;
    edges?: SVGElement;
    preview?: SVGElement;
    labels?: HTMLElement;
    notes?: HTMLElement;
    nodes?: HTMLElement;
    overlay?: HTMLElement;
    minimap?: HTMLElement;
    marquee?: HTMLElement;
    shortcuts?: HTMLElement;
    zoomValue?: HTMLElement;
    undo?: HTMLButtonElement;
    toolSelect?: HTMLButtonElement;
    toolNote?: HTMLButtonElement;
    inspector?: HTMLElement;
    run?: HTMLElement;
    runFrom?: HTMLButtonElement;
  };

  constructor(host: HTMLElement, options: WorkflowBuilderOptions = {}) {
    this.host = host;
    this.shadowRoot = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    this.opts = { ...options };
    this.labels = { ...DEFAULT_LABELS, ...options.labels };
    this.registerTypes(options.stepTypes);
    this.graph = normalizeGraph(options.value);
    this.saved = this.serialize();
    if (options.selected && findNode(this.graph, options.selected)) this.selection = { kind: 'node', id: options.selected };
    this.adoptStyles();
    const root = document.createElement('div');
    this.el = { root };
    this.shadowRoot.append(root);
    root.addEventListener('keydown', this.onKeyDown);
    // Browsers send copy, cut and paste to the page, not to a focused element in a shadow root: listen there.
    const doc = host.ownerDocument;
    doc.addEventListener('copy', this.onCopy);
    doc.addEventListener('cut', this.onCut);
    doc.addEventListener('paste', this.onPaste);
    root.addEventListener('pointerdown', this.onRootPointerDown, true);
    this.ensureRunSelection();
    this.refreshIssues(false);
    this.renderAll();
    this.revealRunSelection();
  }

  // ---------------------------------------------------------------- public API

  /** A copy of the workflow. */
  getValue(): WorkflowGraph {
    return clone(this.graph);
  }

  /** Replaces the workflow without sending `change`. Undo history starts again. */
  setValue(value: WorkflowGraph): void {
    this.graph = normalizeGraph(value);
    this.saved = this.serialize();
    this.history.clear();
    if (this.selection && !this.selectionExists(this.selection)) this.selection = null;
    this.ensureRunSelection();
    this.refreshIssues(false);
    this.renderCanvas();
    this.renderInspector();
    this.renderRunPanel();
  }

  setOptions(partial: Partial<WorkflowBuilderOptions>): void {
    const before = this.opts;
    this.opts = { ...this.opts, ...partial };
    if ('labels' in partial) this.labels = { ...DEFAULT_LABELS, ...partial.labels };
    if ('stepTypes' in partial) this.registerTypes(partial.stepTypes);
    if (partial.value) this.setValue(partial.value);
    if ('selected' in partial) this.select(partial.selected ?? null);
    const layout: Array<keyof WorkflowBuilderOptions> = [
      'mode', 'theme', 'header', 'palette', 'inspector', 'minimap', 'readOnly', 'labels', 'stepTypes', 'nodeSize',
    ];
    // A different run opens on its own first step that needs attention.
    if ('run' in partial && partial.run?.id !== before.run?.id) this.runSelection = null;
    const modeChanged = 'mode' in partial && partial.mode !== before.mode;
    const runChanged = 'run' in partial && !same(partial.run, before.run);
    const changed = layout.filter((k) => k in partial && !same(partial[k], before[k]));
    if (changed.length === 1 && changed[0] === 'header' && this.el.header && this.opts.header) {
      // A new title or status redraws only the bar, so typing in the settings panel goes on undisturbed.
      const header = this.buildHeader();
      this.el.header.replaceWith(header);
      this.el.header = header;
      if (runChanged) this.refreshRun();
    } else if (changed.length) {
      this.ensureRunSelection();
      this.renderAll();
    } else if (runChanged) {
      this.ensureRunSelection();
      this.refreshRun();
    }
    if (modeChanged || runChanged) this.revealRunSelection();
    // These change the settings panel and the ports, not the layout.
    const panel: Array<keyof WorkflowBuilderOptions> = ['errorHandling', 'expressions', 'values'];
    const panelChanged = panel.some((k) => k in partial && !same(partial[k], before[k]));
    if (['issues', 'validation', 'stepTypes', 'labels', ...panel].some((k) => k in partial)) this.refreshIssues(true);
    if (panelChanged && !changed.length) {
      const restore = this.keepFocus();
      this.renderCanvas();
      this.renderInspector();
      restore();
    }
  }

  setMode(mode: WorkflowMode): void {
    this.setOptions({ mode });
  }

  setRun(run: WorkflowRun | null): void {
    this.setOptions({ run });
  }

  setTheme(theme: WorkflowTheme): void {
    this.setOptions({ theme });
  }

  setStepTypes(stepTypes: WorkflowStepType[]): void {
    this.setOptions({ stepTypes });
  }

  get mode(): WorkflowMode {
    return this.opts.mode ?? 'edit';
  }

  /** The selected step or line (edit mode), or the step shown in the run panel (run mode). */
  getSelection(): { kind: 'node' | 'edge'; id: string } | null {
    if (this.mode === 'run') return this.runSelection ? { kind: 'node', id: this.runSelection } : null;
    return this.selection ? { ...this.selection } : null;
  }

  select(id: string | null): void {
    if (this.mode === 'run') {
      if (!id || findNode(this.graph, id)) this.selectRunStep(id);
      return;
    }
    if (id && findNode(this.graph, id)) this.setSelection({ kind: 'node', id });
    else if (id && findEdge(this.graph, id)) this.setSelection({ kind: 'edge', id });
    else this.setSelection(null);
  }

  /** Turns steps off (or on again) in one undo step. */
  setStepsDisabled(ids: string[], disabled: boolean): void {
    this.setDisabledInternal(ids.filter((id) => findNode(this.graph, id)), disabled);
  }

  /** The ids of the selected steps: several after Shift-click or a selection box, one, or none. */
  getSelectedSteps(): string[] {
    return this.selectedSteps();
  }

  /** Selects these steps (unknown ids are left out). */
  selectSteps(ids: string[]): void {
    if (this.mode === 'run') return;
    this.pickSteps(ids.filter((id) => findNode(this.graph, id)));
  }

  /** Removes several steps and their lines in one undo step. */
  removeSteps(ids: string[]): void {
    this.removeStepsInternal(ids.filter((id) => findNode(this.graph, id)));
  }

  /**
   * The given steps (by default the selected ones) and the lines between them, as the text Copy puts on the
   * clipboard. Returns null when there is nothing to copy.
   */
  copySteps(ids: string[] = this.selectedSteps()): string | null {
    const keep = new Set(ids.filter((id) => findNode(this.graph, id)));
    if (!keep.size) return null;
    const nodes = this.graph.nodes.filter((n) => keep.has(n.id)).map((n) => clone(n));
    const edges = this.graph.edges.filter((e) => keep.has(e.from) && keep.has(e.to)).map((e) => clone(e));
    return JSON.stringify({ [CLIP_KEY]: 1, nodes, edges });
  }

  /**
   * Adds steps from `copySteps` text, with new ids, and selects them: next to the originals when they are in this
   * workflow, otherwise in the middle of the view, or with their top-left corner at `at`. Steps of a type this
   * builder does not know are left out. Returns the new ids.
   */
  pasteSteps(text: string, at?: Point): string[] {
    return this.pasteInternal(text, at);
  }

  /** Adds a step: below `after` (connected to it), at `x`/`y`, or in the middle of the view. Returns its id. */
  addStep(type: string, at: { after?: string; x?: number; y?: number } = {}): string {
    if (at.x !== undefined && at.y !== undefined) return this.addAt(type, { x: at.x, y: at.y }, false);
    return this.addAfter(type, at.after);
  }

  removeStep(id: string): void {
    this.removeNodeInternal(id);
  }

  /** Joins two steps. Returns the new line's id, or null when they are already joined (or the same). */
  connect(from: string, to: string, edge: Partial<Omit<WorkflowEdge, 'id' | 'from' | 'to'>> = {}): string | null {
    return this.connectInternal(from, to, edge);
  }

  disconnect(edgeId: string): void {
    const edge = findEdge(this.graph, edgeId);
    if (!edge) return;
    this.mutate('disconnect', [edgeId], () => {
      this.graph.edges = this.graph.edges.filter((e) => e.id !== edgeId);
    });
    if (this.selection?.id === edgeId) this.setSelection(null);
  }

  undo(): boolean {
    return this.travel('undo');
  }

  redo(): boolean {
    return this.travel('redo');
  }

  get canUndo(): boolean {
    return this.history.canUndo || this.historyTimer !== null;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  get zoom(): number {
    return this.view.zoom;
  }

  setZoom(zoom: number): void {
    const vp = this.el.viewport;
    this.zoomAt({ x: (vp?.clientWidth ?? 0) / 2, y: (vp?.clientHeight ?? 0) / 2 }, zoom);
  }

  zoomIn(): void {
    this.setZoom(this.view.zoom * 1.2);
  }

  zoomOut(): void {
    this.setZoom(this.view.zoom / 1.2);
  }

  /** Zooms and pans so every step is in view (never past 100 %). */
  fitView(): void {
    const vp = this.el.viewport;
    const bounds = unionRect([
      ...this.graph.nodes.map((n) => this.rectOf(n)),
      ...(this.graph.notes ?? []).map((n) => ({ x: n.x, y: n.y, width: n.width ?? 200, height: n.height ?? 120 })),
    ]);
    if (!vp || !bounds) return;
    const pad = 48;
    const w = vp.clientWidth;
    const hgt = vp.clientHeight;
    if (!w || !hgt) return;
    const zoom = clamp(Math.min((w - pad * 2) / bounds.width, (hgt - pad * 2) / bounds.height), 0.25, 1);
    this.view = {
      zoom,
      x: Math.round((w - bounds.width * zoom) / 2 - bounds.x * zoom),
      y: Math.round((hgt - bounds.height * zoom) / 2 - bounds.y * zoom),
    };
    this.applyView();
  }

  /** Lays the steps out again, top to bottom. */
  tidy(): void {
    if (!this.graph.nodes.length) return;
    const originX = Math.min(...this.graph.nodes.map((n) => n.x));
    const originY = Math.min(...this.graph.nodes.map((n) => n.y));
    const positions = tidyLayout(
      this.graph.nodes.map((n) => ({ id: n.id, ...this.sizeOf(n) })),
      this.graph.edges,
      { originX, originY },
    );
    this.mutate('layout', this.graph.nodes.map((n) => n.id), () => {
      for (const n of this.graph.nodes) {
        n.x = positions[n.id].x;
        n.y = positions[n.id].y;
      }
    });
  }

  on<K extends keyof WorkflowEventMap>(type: K, fn: (detail: WorkflowEventMap[K]) => void): () => void {
    this.listeners[type].add(fn);
    return () => this.listeners[type].delete(fn);
  }

  /** The problems found now: the builder's checks (unless `validation: false`) and the `issues` you gave. */
  getIssues(): WorkflowIssue[] {
    return clone(this.issues);
  }

  /** Forgets the options `loadOptions` fetched, so they load again (after your data changed). */
  reloadOptions(): void {
    this.optionCache.clear();
    this.renderInspector();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.runFieldCleanups();
    this.destroyed = true;
    this.flushHistory();
    this.closeMenu();
    this.resizeObserver?.disconnect();
    this.miniObserver?.disconnect();
    const doc = this.host.ownerDocument;
    doc.removeEventListener('copy', this.onCopy);
    doc.removeEventListener('cut', this.onCut);
    doc.removeEventListener('paste', this.onPaste);
    if (this.hoverTimer) clearTimeout(this.hoverTimer);
    this.el.root.remove();
    this.styleEl?.remove();
    this.host.removeAttribute('data-ewf-theme');
    if (sharedSheet && canAdopt(this.shadowRoot)) {
      this.shadowRoot.adoptedStyleSheets = this.shadowRoot.adoptedStyleSheets.filter((sheet) => sheet !== sharedSheet);
    }
    for (const set of Object.values(this.listeners)) set.clear();
  }

  // ---------------------------------------------------------------- setup

  private adoptStyles(): void {
    if (canAdopt(this.shadowRoot)) {
      try {
        if (!sharedSheet) {
          sharedSheet = new CSSStyleSheet();
          sharedSheet.replaceSync(WORKFLOW_CSS);
        }
        if (!this.shadowRoot.adoptedStyleSheets.includes(sharedSheet)) {
          this.shadowRoot.adoptedStyleSheets = [...this.shadowRoot.adoptedStyleSheets, sharedSheet];
        }
        return;
      } catch {
        // Fall through to a <style> element.
      }
    }
    const style = document.createElement('style');
    const nonce =
      this.opts.nonce ?? document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]')?.content ?? undefined;
    if (nonce) style.setAttribute('nonce', nonce);
    style.textContent = WORKFLOW_CSS;
    this.shadowRoot.prepend(style);
    this.styleEl = style;
  }

  private registerTypes(list: WorkflowStepType[] | undefined): void {
    this.types = new Map((list ?? []).map((t) => [t.type, t]));
    this.optionCache.clear();
  }

  private serialize(): string {
    return JSON.stringify(this.graph);
  }

  // ---------------------------------------------------------------- helpers

  private typeOf(node: WorkflowNode): WorkflowStepType | undefined {
    return this.types.get(node.type);
  }

  private sizeOf(node: WorkflowNode): { width: number; height: number } {
    return nodeSize(node, this.opts.nodeSize ?? DEFAULT_NODE_SIZE);
  }

  private rectOf(node: WorkflowNode): Rect {
    return { x: node.x, y: node.y, ...this.sizeOf(node) };
  }

  private titleOf(node: WorkflowNode): string {
    return node.label ?? this.typeOf(node)?.label ?? node.type;
  }

  private toneOf(node: WorkflowNode): WorkflowTone {
    return node.tone ?? this.typeOf(node)?.tone ?? 'gray';
  }

  private iconOf(node: WorkflowNode): WorkflowIcon {
    return node.icon ?? this.typeOf(node)?.icon ?? 'bolt';
  }

  private isCondition(node: WorkflowNode): boolean {
    return this.typeOf(node)?.kind === 'condition';
  }

  private get readOnly(): boolean {
    return !!this.opts.readOnly || this.mode === 'run';
  }

  private hasErrorHandling(node: WorkflowNode): boolean {
    const type = this.typeOf(node);
    if (type?.kind === 'trigger') return false;
    return type?.errorHandling ?? !!this.opts.errorHandling;
  }

  private branchesOnError(node: WorkflowNode): boolean {
    return this.hasErrorHandling(node) && node.onError?.then === 'branch' && !this.isCondition(node);
  }

  private setDisabledInternal(ids: string[], disabled: boolean): void {
    if (this.opts.readOnly || !ids.length) return;
    this.mutate('update', ids, () => {
      for (const id of ids) {
        const n = findNode(this.graph, id)!;
        if (disabled) n.disabled = true;
        else delete n.disabled;
      }
    });
    this.announce(`${disabled ? this.labels.turnOff : this.labels.turnOn}: ${ids.map((id) => this.titleOf(findNode(this.graph, id)!)).join(', ')}`);
  }

  private snap(n: number): number {
    const step = this.opts.snap ?? 4;
    return step > 0 ? Math.round(n / step) * step : Math.round(n);
  }

  private format(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));
  }

  private selectionExists(sel: NonNullable<Selection>): boolean {
    return sel.kind === 'node' ? !!findNode(this.graph, sel.id) : !!findEdge(this.graph, sel.id);
  }

  private announce(message: string): void {
    const live = this.el.live;
    if (!live) return;
    live.textContent = '';
    setTimeout(() => {
      if (!this.destroyed) live.textContent = message;
    }, 30);
  }

  private emit<K extends keyof WorkflowEventMap>(type: K, detail: WorkflowEventMap[K]): void {
    for (const fn of this.listeners[type]) fn(detail);
    if (type === 'change') {
      const d = detail as WorkflowEventMap['change'];
      this.opts.onChange?.(d.graph, d.change);
    } else if (type === 'select') this.opts.onSelect?.((detail as WorkflowEventMap['select']).id);
    else if (type === 'issues') this.opts.onIssues?.((detail as WorkflowEventMap['issues']).issues);
    else this.opts.onAction?.(detail as WorkflowActionDetail);
  }

  private action(action: WorkflowAction, extra: Partial<WorkflowActionDetail> = {}): void {
    const withIssues = action === 'activate' || action === 'test-run' ? { issues: clone(this.issues) } : {};
    this.emit('action', { action, ...withIssues, ...extra });
    if (action === 'edit') this.setMode('edit');
  }

  /** Changes the workflow, records one undo step and tells listeners. */
  private mutate(kind: WorkflowChangeKind, ids: string[], fn: () => void, render = true): void {
    if (this.opts.readOnly) return;
    this.flushHistory();
    fn();
    this.refreshIssues(!render);
    this.recordHistory();
    if (render) {
      this.renderCanvas();
      this.renderInspector();
    }
    this.emit('change', { graph: this.getValue(), change: { kind, ids } });
  }

  /** A small edit (typing, a switch, a nudge): one undo step per pause. */
  private edit(kind: WorkflowChangeKind, ids: string[]): void {
    if (this.historyTimer) clearTimeout(this.historyTimer);
    this.historyTimer = setTimeout(() => this.recordHistory(), 400);
    this.updateUndo();
    this.refreshIssues(true);
    this.emit('change', { graph: this.getValue(), change: { kind, ids } });
  }

  private recordHistory(): void {
    if (this.historyTimer) clearTimeout(this.historyTimer);
    this.historyTimer = null;
    const now = this.serialize();
    this.history.record(this.saved, now);
    this.saved = now;
    this.updateUndo();
  }

  private flushHistory(): void {
    if (this.historyTimer) this.recordHistory();
  }

  private travel(dir: 'undo' | 'redo'): boolean {
    if (this.opts.readOnly) return false;
    this.flushHistory();
    const next = dir === 'undo' ? this.history.undo(this.serialize()) : this.history.redo(this.serialize());
    if (next === null) return false;
    this.graph = JSON.parse(next);
    this.saved = next;
    if (this.selection && !this.selectionExists(this.selection)) this.selection = null;
    this.refreshIssues(false);
    this.renderCanvas();
    this.renderInspector();
    this.updateUndo();
    this.emit('change', { graph: this.getValue(), change: { kind: dir } });
    this.announce(dir === 'undo' ? this.labels.undo : this.labels.redo);
    return true;
  }

  private updateUndo(): void {
    if (this.el.undo) this.el.undo.disabled = !this.canUndo;
  }

  private selectedSteps(): string[] {
    if (this.picked.size) return this.graph.nodes.filter((n) => this.picked.has(n.id)).map((n) => n.id);
    return this.selection?.kind === 'node' ? [this.selection.id] : [];
  }

  /** Selects several steps (one or none falls back to a plain selection). */
  private pickSteps(ids: string[], primary?: string, focus = false): void {
    const unique = [...new Set(ids)];
    if (unique.length < 2) {
      this.setSelection(unique.length ? { kind: 'node', id: unique[0] } : null, focus);
      return;
    }
    const lead = primary && unique.includes(primary) ? primary : unique[unique.length - 1];
    const same = unique.length === this.picked.size && unique.every((id) => this.picked.has(id)) && this.selection?.id === lead;
    this.picked = new Set(unique);
    this.selection = { kind: 'node', id: lead };
    if (!same) {
      this.flushHistory();
      this.renderNodes();
      this.renderEdges();
      this.renderOverlay();
      this.renderMinimap();
      this.renderInspector();
      this.emit('select', { id: lead, kind: 'node', ids: this.selectedSteps() });
      this.announce(this.format(this.labels.stepsSelected, { count: unique.length }));
    }
    if (focus) this.nodeEls.get(lead)?.focus();
  }

  private setSelection(sel: Selection, focus = false): void {
    const same = sel?.kind === this.selection?.kind && sel?.id === this.selection?.id && !this.picked.size;
    this.selection = sel;
    this.picked.clear();
    if (!same) {
      this.inspectorTab = 'settings';
      this.flushHistory();
      this.renderNodes();
      this.renderEdges();
      this.renderOverlay();
      this.renderMinimap();
      this.renderInspector();
      this.emit('select', { id: sel?.id ?? null, kind: sel?.kind ?? null, ids: sel?.kind === 'node' ? [sel.id] : [] });
    }
    if (focus && sel?.kind === 'node') this.nodeEls.get(sel.id)?.focus();
  }

  private stepOf(id: string): WorkflowRunStep | undefined {
    return this.opts.run?.steps?.[id];
  }

  private statusOf(id: string): WorkflowStepStatus {
    return this.stepOf(id)?.status ?? 'skipped';
  }

  private ensureRunSelection(): void {
    const run = this.opts.run;
    if (!run) return;
    if (this.runSelection && findNode(this.graph, this.runSelection)) return;
    const ordered = this.runOrder();
    const attention = ordered.find((n) => ['warning', 'error'].includes(this.statusOf(n.id)));
    this.runSelection = (attention ?? ordered[0])?.id ?? null;
  }

  /** Steps in the order they ran, then the ones that did not run, in workflow order. */
  private runOrder(): WorkflowNode[] {
    const ran = this.graph.nodes
      .filter((n) => this.stepOf(n.id)?.startedAt !== undefined)
      .sort((a, b) => (this.stepOf(a.id)!.startedAt ?? 0) - (this.stepOf(b.id)!.startedAt ?? 0));
    const rest = this.graph.nodes.filter((n) => this.stepOf(n.id)?.startedAt === undefined);
    return [...ran, ...rest];
  }

  private runTotal(): number {
    const run = this.opts.run;
    if (!run) return 0;
    if (run.duration) return run.duration;
    let end = 0;
    for (const step of Object.values(run.steps ?? {})) end = Math.max(end, (step.startedAt ?? 0) + (step.duration ?? 0));
    return end;
  }

  private statusText(step: WorkflowRunStep | undefined): string {
    if (step?.statusLabel) return step.statusLabel;
    switch (step?.status ?? 'skipped') {
      case 'success':
        return this.labels.ran;
      case 'warning':
        return this.labels.needsAttention;
      case 'error':
        return this.labels.failed;
      case 'running':
        return this.labels.running;
      case 'pending':
        return this.labels.pending;
      default:
        return this.labels.skipped;
    }
  }

  private edgeTaken(edge: WorkflowEdge): boolean {
    // Both ends of a line can run although the run took another way between them.
    const known = this.opts.run?.edges?.[edge.id];
    if (known) return known === 'taken';
    if (!RAN.has(this.statusOf(edge.from)) || !RAN.has(this.statusOf(edge.to))) return false;
    // A line back to a step that ran earlier (a loop) was not taken just because both ends ran.
    const from = this.stepOf(edge.from)?.startedAt;
    const to = this.stepOf(edge.to)?.startedAt;
    return from === undefined || to === undefined || to >= from;
  }

  // ---------------------------------------------------------------- rendering

  private renderAll(): void {
    const restore = this.keepFocus();
    const root = this.el.root;
    this.closeMenu();
    this.resizeObserver?.disconnect();
    root.className = 'ewf';
    root.dataset.theme = this.opts.theme ?? 'light';
    this.host.setAttribute('data-ewf-theme', this.opts.theme ?? 'light');
    root.dataset.mode = this.mode;
    root.replaceChildren();
    this.nodeEls.clear();
    this.noteEls.clear();
    this.el = { root };

    if (this.opts.header !== false) {
      this.el.header = this.buildHeader();
      root.append(this.el.header);
    }
    const body = h('div', { class: 'ewf-body' });
    root.append(body);
    if (this.mode === 'edit') {
      if (this.opts.palette !== false) body.append(this.buildPalette());
      body.append(this.buildViewport());
      if (this.opts.inspector !== false) {
        this.el.inspector = h('aside', { class: 'ewf-inspector', 'aria-label': this.labels.settings });
        body.append(this.el.inspector);
      }
    } else {
      this.el.run = h('section', { class: 'ewf-run', 'aria-label': this.labels.steps });
      body.append(h('div', { class: 'ewf-main' }, this.buildViewport(), this.el.run));
    }
    this.el.live = h('div', { class: 'ewf-live', 'aria-live': 'polite' });
    root.append(this.el.live);

    this.renderCanvas();
    this.applyView();
    this.renderInspector();
    this.renderRunPanel();
    if (typeof ResizeObserver !== 'undefined' && this.el.viewport) {
      this.vpSize = null;
      this.resizeObserver = new ResizeObserver(() => {
        this.vpSize = null;
        this.renderMinimap();
      });
      this.resizeObserver.observe(this.el.viewport);
    }
    restore();
  }

  /**
   * Notes where focus is (a settings field, by its key, with the caret; or a step) and returns a function that puts
   * it back after a redraw, so new labels or options never take focus from a field being typed in.
   */
  private keepFocus(): () => void {
    const active = this.shadowRoot.activeElement as HTMLElement | null;
    if (!active) return () => {};
    const selection = this.selection ? `${this.selection.kind}:${this.selection.id}` : '';
    const scroll = this.el.inspector?.scrollTop ?? 0;
    const wrap = active.closest<HTMLElement>('[data-field-wrap]');
    const focusables = (el: Element) => [...el.querySelectorAll<HTMLElement>('input, textarea, select, button, [tabindex]')];
    const key = wrap?.dataset.fieldWrap;
    const index = wrap ? focusables(wrap).indexOf(active) : -1;
    const nodeId = active.matches('[data-node-id]') ? active.dataset.nodeId : undefined;
    const field = active as HTMLInputElement;
    let range: [number, number, 'forward' | 'backward' | 'none'] | null = null;
    try {
      if (typeof field.selectionStart === 'number') range = [field.selectionStart, field.selectionEnd ?? field.selectionStart, field.selectionDirection ?? 'none'];
    } catch {
      range = null; // inputs such as number fields have no caret to read
    }
    return () => {
      if (this.destroyed || this.shadowRoot.activeElement && this.shadowRoot.activeElement !== active && this.shadowRoot.activeElement.isConnected) return;
      const now = this.selection ? `${this.selection.kind}:${this.selection.id}` : '';
      let target: HTMLElement | null | undefined = null;
      if (key && now === selection) {
        const again = [...(this.el.inspector?.querySelectorAll<HTMLElement>('[data-field-wrap]') ?? [])].find((w) => w.dataset.fieldWrap === key);
        target = again ? focusables(again)[Math.max(index, 0)] : null;
      } else if (nodeId) {
        target = this.nodeEls.get(nodeId);
      }
      if (!target) return;
      if (this.el.inspector) this.el.inspector.scrollTop = scroll;
      target.focus({ preventScroll: true });
      if (range && 'setSelectionRange' in target) {
        try {
          (target as HTMLInputElement).setSelectionRange(...range);
        } catch {
          /* not a text field after the redraw */
        }
      }
    };
  }

  private refreshRun(): void {
    if (this.mode !== 'run') return;
    if (this.el.header) {
      const header = this.buildHeader();
      this.el.header.replaceWith(header);
      this.el.header = header;
    }
    this.renderCanvas();
    this.renderRunPanel();
  }

  private buildHeader(): HTMLElement {
    return wrapButtonText(this.buildHeaderContent());
  }

  private buildHeaderContent(): HTMLElement {
    const header = h('header', { class: 'ewf-header' });
    const cfg = this.opts.header || {};
    if (this.mode === 'edit') {
      if (cfg.logo !== false) header.append(h('span', { class: 'ewf-logo', 'aria-hidden': 'true' }, icon('bolt')));
      (cfg.breadcrumb ?? []).forEach((crumb, index) => {
        const link = crumb.href
          ? h('a', { class: 'ewf-crumb', href: crumb.href, text: crumb.label })
          : h('button', { class: 'ewf-crumb', type: 'button', text: crumb.label });
        link.addEventListener('click', () => this.action('breadcrumb', { index }));
        header.append(link, h('span', { class: 'ewf-sep', 'aria-hidden': 'true', text: '/' }));
      });
      if (cfg.title) header.append(h('span', { class: 'ewf-title', text: cfg.title }));
      if (cfg.status) header.append(h('span', { class: 'ewf-badge', text: cfg.status }));
      header.append(h('div', { class: 'ewf-spacer' }));
      if (this.issues.length) {
        const count = this.issues.length;
        const errors = this.issues.some((i) => i.severity !== 'warning');
        const button: HTMLButtonElement = h(
          'button',
          {
            type: 'button',
            class: `ewf-btn ewf-btn--ghost ewf-issues-btn${errors ? ' is-error' : ''}`,
            'aria-haspopup': 'menu',
            onclick: () =>
              this.openMenu(button, (menu) => {
                menu.append(h('div', { class: 'ewf-menu-title', role: 'presentation', text: this.labels.issues }));
                for (const issue of this.issues) {
                  const node = issue.nodeId ? findNode(this.graph, issue.nodeId) : undefined;
                  menu.append(
                    this.menuItem(
                      [h('span', { class: 'ewf-issue-where', text: node ? this.titleOf(node) : this.labels.workflowIssue }), h('span', { class: 'ewf-menu-aside', text: issue.message })],
                      () => {
                        if (!node) return;
                        this.inspectorTab = 'settings';
                        this.setSelection({ kind: 'node', id: node.id });
                        this.scrollIntoView(node.id);
                        const field = issue.key ? this.fieldEls.get(issue.key)?.control : undefined;
                        (field ?? this.nodeEls.get(node.id))?.focus();
                      },
                      issue.severity !== 'warning',
                    ),
                  );
                }
              }),
          },
          icon('statusWarning'),
          count === 1 ? this.labels.issueOne : this.format(this.labels.issueCount, { count: String(count) }),
        );
        header.append(button);
      }
      const actions = cfg.actions ?? ['versions', 'test-run', 'activate'];
      if (actions.includes('versions')) {
        header.append(
          h('button', { class: 'ewf-btn ewf-btn--ghost', type: 'button', onclick: () => this.action('versions') }, icon('clock'), this.labels.versions),
        );
      }
      if (actions.includes('test-run')) {
        header.append(
          h('button', { class: 'ewf-btn ewf-btn--outline', type: 'button', onclick: () => this.action('test-run') }, icon('play'), this.labels.testRun),
        );
      }
      if (actions.includes('activate')) {
        header.append(
          h('button', { class: 'ewf-btn ewf-btn--primary', type: 'button', onclick: () => this.action('activate') }, this.labels.activate),
        );
      }
      return header;
    }
    const run = this.opts.run;
    if (cfg.title) {
      header.append(
        h('button', { class: 'ewf-crumb', type: 'button', text: cfg.title, onclick: () => this.action('edit') }),
        h('span', { class: 'ewf-sep', 'aria-hidden': 'true', text: '/' }),
      );
    }
    header.append(h('span', { class: 'ewf-run-label', text: run?.label ?? run?.id ?? '' }));
    if (run?.status) header.append(h('span', { class: 'ewf-pill', 'data-tone': run.status.tone ?? 'neutral', text: run.status.label }));
    if (run?.meta) header.append(h('span', { class: 'ewf-meta', text: run.meta }));
    header.append(h('div', { class: 'ewf-spacer' }));
    this.el.runFrom = h('button', {
      class: 'ewf-btn ewf-btn--outline',
      type: 'button',
      disabled: !this.runSelection,
      text: this.labels.runFrom,
      onclick: () => this.action('run-from', { nodeId: this.runSelection }),
    });
    header.append(
      this.el.runFrom,
      h('button', { class: 'ewf-btn ewf-btn--outline', type: 'button', onclick: () => this.action('rerun') }, icon('rerun'), this.labels.rerun),
      h('button', { class: 'ewf-btn ewf-btn--solid', type: 'button', text: this.labels.editWorkflow, onclick: () => this.action('edit') }),
    );
    return header;
  }

  // ---------------------------------------------------------------- palette

  private buildPalette(): HTMLElement {
    const search = h('input', {
      type: 'search',
      placeholder: this.labels.searchSteps,
      'aria-label': this.labels.searchSteps,
      value: this.query,
    });
    search.addEventListener('input', () => {
      this.query = search.value;
      this.renderPaletteGroups();
    });
    search.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        const first = this.el.groups?.querySelector<HTMLElement>('.ewf-item');
        if (first) this.addAfter(first.dataset.type!);
      }
    });
    this.el.search = search;
    const groups = h('div');
    groups.style.display = 'contents';
    this.el.groups = groups;
    const palette = h(
      'aside',
      { class: 'ewf-palette', 'aria-label': this.labels.steps },
      h('label', { class: 'ewf-search' }, icon('search'), search, h('span', { class: 'ewf-kbd', 'aria-hidden': 'true', text: '/' })),
      groups,
      this.opts.readOnly ? null : h('p', { class: 'ewf-hint', text: this.labels.paletteHint }),
    );
    palette.addEventListener('pointerdown', this.onPalettePointerDown);
    palette.addEventListener('click', this.onPaletteClick);
    this.el.palette = palette;
    this.renderPaletteGroups();
    return palette;
  }

  private paletteTypes(): WorkflowStepType[] {
    const q = this.query.trim().toLowerCase();
    return [...this.types.values()].filter(
      (t) => !t.hidden && (!q || t.label.toLowerCase().includes(q) || (t.group ?? '').toLowerCase().includes(q)),
    );
  }

  private grouped(list: WorkflowStepType[]): Array<[string, WorkflowStepType[]]> {
    const groups = new Map<string, WorkflowStepType[]>();
    for (const t of list) {
      const g = t.group ?? '';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(t);
    }
    return [...groups.entries()];
  }

  private renderPaletteGroups(): void {
    const box = this.el.groups;
    if (!box) return;
    box.replaceChildren();
    const list = this.paletteTypes();
    if (!list.length) {
      box.append(h('p', { class: 'ewf-empty', text: this.labels.noStepsMatch }));
      return;
    }
    for (const [name, types] of this.grouped(list)) {
      const titleId = uid(`${name || 'steps'}`.replace(/\W+/g, '-'));
      box.append(
        h(
          'div',
          { class: 'ewf-group', role: 'group', 'aria-labelledby': name ? titleId : undefined },
          name ? h('div', { class: 'ewf-group-title', id: titleId, text: name }) : null,
          ...types.map((t) =>
            h(
              'button',
              { class: 'ewf-item', type: 'button', 'data-type': t.type, disabled: !!this.opts.readOnly },
              h('span', { class: 'ewf-item-icon', 'data-tone': t.tone ?? 'gray' }, icon(t.icon ?? 'bolt')),
              t.label,
            ),
          ),
        ),
      );
    }
    this.updatePaletteCurrent();
  }

  private updatePaletteCurrent(): void {
    const node = this.selection?.kind === 'node' ? findNode(this.graph, this.selection.id) : undefined;
    this.el.groups?.querySelectorAll<HTMLElement>('.ewf-item').forEach((item) => {
      item.classList.toggle('is-current', !!node && item.dataset.type === node.type);
    });
  }

  private onPaletteClick = (ev: MouseEvent): void => {
    const item = (ev.target as Element).closest<HTMLElement>('.ewf-item');
    if (!item) return;
    if (this.suppressPaletteClick) {
      this.suppressPaletteClick = false;
      return;
    }
    this.addAfter(item.dataset.type!);
  };

  private onPalettePointerDown = (ev: PointerEvent): void => {
    const item = (ev.target as Element).closest<HTMLElement>('.ewf-item');
    if (!item || this.opts.readOnly || ev.button !== 0) return;
    this.paletteDrag = { type: item.dataset.type!, startX: ev.clientX, startY: ev.clientY, moved: false, ghost: null, dropEdge: null };
    try {
      item.setPointerCapture(ev.pointerId);
    } catch {
      // Synthetic events have no active pointer.
    }
    const move = (e: PointerEvent) => this.onPaletteMove(e);
    const up = (e: PointerEvent) => {
      item.removeEventListener('pointermove', move);
      item.removeEventListener('pointerup', up);
      item.removeEventListener('pointercancel', up);
      this.onPaletteUp(e, e.type === 'pointercancel');
    };
    item.addEventListener('pointermove', move);
    item.addEventListener('pointerup', up);
    item.addEventListener('pointercancel', up);
  };

  private onPaletteMove(ev: PointerEvent): void {
    const d = this.paletteDrag;
    if (!d) return;
    if (!d.moved && Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) < 4) return;
    if (!d.moved) {
      d.moved = true;
      const type = this.types.get(d.type);
      const size = this.opts.nodeSize ?? DEFAULT_NODE_SIZE;
      const ghost = h(
        'div',
        { class: `ewf-node ewf-ghost${type?.kind === 'condition' ? ' ewf-node--condition' : ''}`, 'aria-hidden': 'true' },
        h('span', { class: 'ewf-tile', 'data-tone': type?.tone ?? 'gray' }, icon(type?.icon ?? 'bolt')),
        h('span', { class: 'ewf-node-text' }, h('span', { class: 'ewf-node-title', text: type?.label ?? d.type })),
      );
      ghost.style.width = `${size.width}px`;
      ghost.style.height = `${size.height}px`;
      this.el.root.append(ghost);
      d.ghost = ghost;
    }
    const size = this.opts.nodeSize ?? DEFAULT_NODE_SIZE;
    if (d.ghost) {
      d.ghost.style.left = `${ev.clientX - size.width / 2}px`;
      d.ghost.style.top = `${ev.clientY - size.height / 2}px`;
    }
    const world = this.clientToWorld(ev.clientX, ev.clientY);
    const edge = world ? this.edgeAt(world) : null;
    if (edge !== d.dropEdge) {
      d.dropEdge = edge;
      this.el.edges?.querySelectorAll('.ewf-edge').forEach((g) => {
        g.classList.toggle('is-drop', g.getAttribute('data-edge-id') === edge);
      });
    }
  }

  private onPaletteUp(ev: PointerEvent, cancelled: boolean): void {
    const d = this.paletteDrag;
    this.paletteDrag = null;
    if (!d) return;
    d.ghost?.remove();
    this.el.edges?.querySelectorAll('.is-drop').forEach((g) => g.classList.remove('is-drop'));
    if (!d.moved) return;
    this.suppressPaletteClick = true;
    setTimeout(() => (this.suppressPaletteClick = false), 0);
    if (cancelled) return;
    const world = this.clientToWorld(ev.clientX, ev.clientY);
    if (!world) return;
    if (d.dropEdge) this.insertOnEdge(d.dropEdge, d.type);
    else this.addAt(d.type, world, true);
  }

  // ---------------------------------------------------------------- canvas

  private buildViewport(): HTMLElement {
    const vp = h('div', { class: 'ewf-viewport', role: 'region', 'aria-label': this.labels.canvas, tabindex: '-1' });
    const world = h('div', { class: 'ewf-world' });
    const svg = s('svg', { class: 'ewf-edges', 'aria-hidden': 'true' });
    const preview = s('path', { class: 'ewf-preview', d: '' });
    svg.append(preview);
    this.el.preview = preview;
    this.el.edges = svg;
    this.el.labels = h('div');
    this.el.notes = h('div');
    this.el.nodes = h('div', { role: 'group', 'aria-label': this.labels.steps });
    this.el.overlay = h('div');
    world.append(svg, this.el.labels, this.el.notes, this.el.nodes, this.el.overlay);
    vp.append(world);
    this.el.viewport = vp;
    this.el.world = world;

    if (this.mode === 'edit') {
      if (!this.opts.readOnly) vp.append(this.buildTools());
      if (this.opts.minimap !== false) {
        const mm = h('div', { class: 'ewf-minimap', role: 'img', 'aria-label': this.labels.minimap });
        this.el.minimap = mm;
        vp.append(mm);
        this.miniObserver?.disconnect();
        if (typeof ResizeObserver !== 'undefined') {
          this.miniObserver = new ResizeObserver(() => {
            const size = { width: mm.clientWidth, height: mm.clientHeight };
            if (size.width === this.miniSize?.width && size.height === this.miniSize?.height) return;
            this.miniSize = size;
            this.renderMinimap();
          });
          this.miniObserver.observe(mm);
        }
      }
    } else {
      vp.append(
        h(
          'div',
          { class: 'ewf-legend' },
          h('span', {}, h('span', { class: 'ewf-legend-taken' }), this.labels.pathTaken),
          h('span', {}, h('span', { class: 'ewf-legend-muted' }), this.labels.notTaken),
          h('span', {}, h('span', { class: 'ewf-legend-attention' }), this.labels.needsAttention),
        ),
      );
    }
    this.el.zoomValue = h('span', { class: 'ewf-zoom-value', 'aria-live': 'off' });
    vp.append(
      h(
        'div',
        { class: 'ewf-zoom' },
        this.toolButton('minus', this.labels.zoomOut, () => this.zoomOut()),
        this.el.zoomValue,
        this.toolButton('plus', this.labels.zoomIn, () => this.zoomIn()),
        this.toolButton('fit', this.labels.fit, () => this.fitView(), 'ewf-zoom-fit'),
      ),
    );

    vp.addEventListener('pointerdown', this.onPointerDown);
    vp.addEventListener('contextmenu', this.onContextMenu);
    vp.addEventListener('pointermove', this.onPointerMove);
    vp.addEventListener('pointerup', this.onPointerUp);
    vp.addEventListener('pointercancel', this.onPointerUp);
    vp.addEventListener('pointerover', this.onPointerOver);
    vp.addEventListener('wheel', this.onWheel, { passive: false });
    vp.addEventListener('focusin', this.onFocusIn);
    vp.addEventListener('dblclick', this.onDoubleClick);
    return vp;
  }

  private toolButton(name: UiIconName | WorkflowIconName, label: string, fn: () => void, cls?: string): HTMLButtonElement {
    return h('button', { type: 'button', class: cls, 'aria-label': label, title: label, onclick: fn }, icon(name));
  }

  private buildTools(): HTMLElement {
    const tool = (name: UiIconName | WorkflowIconName, label: string, fn: () => void, extra = '') =>
      h('button', { type: 'button', class: `ewf-tool${extra}`, 'aria-label': label, title: label, onclick: fn }, icon(name));
    const add = tool('plus', this.labels.addStep, () => this.openStepPicker(add, (t) => this.addAfter(t)), ' ewf-tool--add');
    this.el.toolSelect = tool('cursor', this.labels.select, () => this.setTool('select'));
    this.el.toolNote = tool('note', this.labels.addNote, () => this.setTool(this.tool === 'note' ? 'select' : 'note'));
    this.el.undo = tool('undo', this.labels.undo, () => this.undo());
    const bar = h(
      'div',
      { class: 'ewf-tools', role: 'toolbar', 'aria-label': this.labels.canvas },
      add,
      this.el.toolSelect,
      this.el.toolNote,
      tool('grid', this.labels.tidy, () => this.tidy()),
      this.el.undo,
    );
    this.setTool(this.tool);
    this.updateUndo();
    return bar;
  }

  private setTool(tool: 'select' | 'note'): void {
    this.tool = tool;
    this.el.toolSelect?.setAttribute('aria-pressed', String(tool === 'select'));
    this.el.toolNote?.setAttribute('aria-pressed', String(tool === 'note'));
    this.el.viewport?.classList.toggle('is-placing', tool === 'note');
  }

  private renderCanvas(): void {
    if (!this.el.world) return;
    this.renderNodes();
    this.renderNotes();
    this.renderEdges();
    this.renderOverlay();
    this.renderMinimap();
    this.updateUndo();
  }

  private renderNodes(): void {
    const layer = this.el.nodes;
    if (!layer) return;
    const seen = new Set<string>();
    this.graph.nodes.forEach((node, index) => {
      seen.add(node.id);
      let el = this.nodeEls.get(node.id);
      if (!el) {
        el = h('button', { type: 'button' });
        el.dataset.nodeId = node.id;
        this.nodeEls.set(node.id, el);
      }
      if (el.parentNode !== layer || layer.children[index] !== el) layer.insertBefore(el, layer.children[index] ?? null);
      this.paintNode(el, node, index);
    });
    for (const [id, el] of this.nodeEls) {
      if (!seen.has(id)) {
        el.remove();
        this.nodeEls.delete(id);
      }
    }
  }

  private paintNode(el: HTMLButtonElement, node: WorkflowNode, index: number): void {
    const size = this.sizeOf(node);
    const condition = this.isCondition(node);
    const title = this.titleOf(node);
    const type = this.typeOf(node);
    const run = this.mode === 'run';
    const selected = run ? this.runSelection === node.id : this.picked.has(node.id) || (this.selection?.kind === 'node' && this.selection.id === node.id);
    const classes = ['ewf-node'];
    if (condition) classes.push('ewf-node--condition');
    if (selected) classes.push('is-selected');
    if (this.drag?.kind === 'node' && this.drag.moved && (this.drag.id === node.id || this.drag.group?.some((g) => g.id === node.id))) classes.push('is-dragging');
    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;
    el.style.width = `${size.width}px`;
    el.style.height = `${size.height}px`;
    el.style.borderRadius = condition ? `${size.height / 2}px` : '';
    el.setAttribute('aria-pressed', String(selected));

    let sub = node.description ?? type?.description ?? '';
    let makeLead: () => Node;
    let leadKey: unknown;
    if (run) {
      const step = this.stepOf(node.id);
      const status = step?.status ?? 'skipped';
      classes.push('ewf-node--run', `is-${status}`);
      const statusIcon: UiIconName =
        status === 'success' ? 'statusSuccess'
          : status === 'warning' ? 'statusWarning'
            : status === 'error' ? 'statusError'
              : status === 'running' ? 'statusRunning'
                : status === 'pending' ? 'statusPending'
                  : 'statusSkipped';
      const statusLabel = this.statusText(step);
      leadKey = [statusIcon, statusLabel];
      makeLead = () => {
        const svg = icon(statusIcon, 20, statusLabel);
        svg.classList.add('ewf-status');
        return svg;
      };
      if (status === 'skipped' || status === 'pending') sub = status === 'skipped' ? this.labels.skipped : this.labels.pending;
      else {
        sub = [step?.summary ?? this.statusText(step), step?.duration !== undefined ? formatDuration(step.duration) : '']
          .filter(Boolean)
          .join(' · ');
      }
    } else {
      const tone = this.toneOf(node);
      const iconName = this.iconOf(node);
      leadKey = [tone, iconName];
      makeLead = () => h('span', { class: 'ewf-tile', 'data-tone': tone }, icon(iconName));
    }
    const problems = run ? [] : this.issuesOf(node.id);
    const hasError = problems.some((i) => i.severity !== 'warning');
    if (problems.length) classes.push(hasError ? 'has-error' : 'has-warning');
    if (node.disabled) {
      classes.push('is-disabled');
      if (!run) sub = this.labels.turnedOff;
    }
    const retries = !run && this.hasErrorHandling(node) ? Math.max(0, Math.floor(node.onError?.retries ?? 0)) : 0;
    el.className = classes.join(' ');
    const retryText = retries ? this.format(this.labels.retryCount, { count: retries }) : '';
    const srText = `. ${this.labels.step} ${index + 1}${type?.group ? `, ${type.group}` : ''}${retryText ? `. ${retryText}` : ''}${problems.length ? `. ${problems.map((i) => i.message).join('. ')}` : ''}`;
    // Rebuilding every card's icon and text on each nudge made moving a step O(steps) in DOM work: skip unchanged cards.
    const key = JSON.stringify([leadKey, title, sub, srText, problems.length, hasError, retries]);
    const painted = el as HTMLButtonElement & { _ewfKey?: string };
    if (painted._ewfKey === key) return;
    painted._ewfKey = key;
    el.replaceChildren(
      makeLead(),
      h(
        'span',
        { class: 'ewf-node-text' },
        h('span', { class: 'ewf-node-title', text: title }),
        // The name is the visible text (so voice control can say what it sees), then where the step sits.
        sub ? document.createTextNode(' ') : null,
        sub ? h('span', { class: 'ewf-node-sub', text: sub }) : null,
      ),
      h('span', { class: 'ewf-sr', text: srText }),
    );
    if (problems.length) el.append(h('span', { class: 'ewf-node-issue', 'aria-hidden': 'true', text: hasError ? '!' : String(problems.length) }));
    else if (retries) el.append(h('span', { class: 'ewf-node-retry', 'aria-hidden': 'true', title: retryText }, icon('rerun', 12), String(retries)));
  }

  private renderNotes(): void {
    const layer = this.el.notes;
    if (!layer) return;
    const notes = this.graph.notes ?? [];
    const seen = new Set<string>();
    for (const note of notes) {
      seen.add(note.id);
      let el = this.noteEls.get(note.id);
      if (!el) {
        const area = h('textarea', { 'aria-label': this.labels.note, value: note.text, readonly: this.readOnly });
        area.addEventListener('input', () => {
          const current = (this.graph.notes ?? []).find((n) => n.id === note.id);
          if (!current) return;
          current.text = area.value;
          this.edit('update', [note.id]);
        });
        const del = this.readOnly
          ? null
          : h('button', { type: 'button', 'aria-label': this.labels.deleteNote, onclick: () => this.removeNote(note.id) }, icon('close'));
        el = h('div', { class: 'ewf-note', 'data-note-id': note.id }, h('div', { class: 'ewf-note-bar', 'data-note-drag': note.id }, del), area);
        this.noteEls.set(note.id, el);
        layer.append(el);
      }
      const area = el.querySelector('textarea')!;
      if (area.value !== note.text && this.shadowRoot.activeElement !== area) area.value = note.text;
      el.style.left = `${note.x}px`;
      el.style.top = `${note.y}px`;
      el.style.width = `${note.width ?? 200}px`;
      el.style.height = `${note.height ?? 120}px`;
    }
    for (const [id, el] of this.noteEls) {
      if (!seen.has(id)) {
        el.remove();
        this.noteEls.delete(id);
      }
    }
  }

  private renderEdges(): void {
    const svg = this.el.edges;
    const labels = this.el.labels;
    if (!svg || !labels) return;
    // A layer rebuilt elsewhere (renderAll) starts empty: forget elements that are no longer in it.
    for (const [id, cached] of this.edgeEls) if (cached.g.parentNode !== svg || (cached.label && cached.label.parentNode !== labels)) this.edgeEls.delete(id);
    this.routes.clear();
    const run = this.mode === 'run';
    const byId = new Map(this.graph.nodes.map((n) => [n.id, n]));
    const seen = new Set<string>();
    for (const edge of this.graph.edges) {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) continue;
      const points = (edge.onError ? routeErrorEdge : routeEdge)(this.rectOf(from), this.rectOf(to));
      this.routes.set(edge.id, points);
      const classes = ['ewf-edge'];
      const taken = run && this.edgeTaken(edge);
      if (run) classes.push(taken ? 'is-taken' : 'is-muted');
      else {
        if (edge.dashed) classes.push('is-dashed');
        if (this.selection?.kind === 'edge' && this.selection.id === edge.id) classes.push('is-selected');
      }
      if (run && edge.dashed && taken) classes.push('is-dashed');
      const hit = run ? '' : routePath(points, 0);
      const line = routePath(points, 4, !!edge.dashed || (run && !taken));
      const head = arrowHead(points);
      let label: { text: string; cls: string; tone: string; x: number; y: number; align: string } | null = null;
      if (edge.label) {
        const at = labelPlacement(points, !!edge.onError);
        const state = run ? (taken ? ' is-taken' : ' is-muted') : '';
        label = { text: edge.label, cls: `ewf-edge-label${edge.dashed ? ' is-dashed' : ''}${state}`, tone: !run && edge.tone && edge.tone !== 'neutral' ? edge.tone : '', x: at.x, y: at.y, align: at.align };
      }
      const key = JSON.stringify([classes, hit, line, head, label]);
      seen.add(edge.id);
      const cached = this.edgeEls.get(edge.id);
      if (cached && cached.key === key) continue;
      const g = s('g', { class: classes.join(' '), 'data-edge-id': edge.id });
      if (!run) g.append(s('path', { class: 'ewf-edge-hit', d: hit }));
      g.append(s('path', { class: 'ewf-edge-line', d: line }), s('path', { class: 'ewf-edge-head', d: head }));
      let labelEl: HTMLElement | null = null;
      if (label) {
        labelEl = h('div', { class: label.cls, 'data-align': label.align, text: label.text });
        if (label.tone) labelEl.dataset.tone = label.tone;
        labelEl.style.left = `${label.x}px`;
        labelEl.style.top = `${label.y}px`;
      }
      if (cached) {
        cached.g.replaceWith(g);
        if (cached.label && labelEl) cached.label.replaceWith(labelEl);
        else cached.label?.remove();
        if (labelEl && !cached.label) labels.append(labelEl);
      } else {
        svg.insertBefore(g, this.el.preview!);
        if (labelEl) labels.append(labelEl);
      }
      this.edgeEls.set(edge.id, { key, g, label: labelEl });
    }
    for (const [id, cached] of this.edgeEls) {
      if (seen.has(id)) continue;
      cached.g.remove();
      cached.label?.remove();
      this.edgeEls.delete(id);
    }
  }

  private renderOverlay(): void {
    const layer = this.el.overlay;
    if (!layer) return;
    layer.replaceChildren();
    if (this.mode !== 'edit' || this.opts.readOnly) return;
    const selectedId = this.selection?.kind === 'node' ? this.selection.id : null;
    const ids = [selectedId, this.hoverNode].filter((id, i, all): id is string => !!id && all.indexOf(id) === i);
    for (const id of ids) {
      const node = findNode(this.graph, id);
      if (!node) continue;
      const r = this.rectOf(node);
      const selected = id === selectedId;
      const port = (kind: 'in' | 'out' | 'side' | 'error', x: number, y: number) => {
        const el =
          kind === 'in'
            ? h('span', { class: 'ewf-port', 'data-port': kind, 'aria-hidden': 'true' })
            : h('button', {
              type: 'button',
              class: 'ewf-port',
              'data-port': kind,
              'data-port-for': id,
              tabindex: '-1',
              'aria-label': this.format(kind === 'error' ? this.labels.connectError : this.labels.connectFrom, { step: this.titleOf(node) }),
            });
        if (!selected) el.classList.add('is-idle');
        el.style.left = `${x - 5}px`;
        el.style.top = `${y - 5}px`;
        layer.append(el);
      };
      if (selected) port('in', r.x + r.width / 2, r.y);
      port('out', r.x + r.width / 2, r.y + r.height);
      if (this.isCondition(node)) port('side', r.x + r.width, r.y + r.height / 2);
      else if (this.branchesOnError(node)) port('error', r.x + r.width, r.y + r.height / 2);
    }
    if (this.drag) return;
    // The hovered line and every line leaving the selected step get an
    // insert button, so the selected step always shows where to add next.
    const edgeIds = [this.hoverEdge, ...(selectedId ? outgoing(this.graph, selectedId).map((e) => e.id) : [])];
    for (const edgeId of edgeIds.filter((id, i, all): id is string => !!id && all.indexOf(id) === i)) {
      const points = this.routes.get(edgeId);
      const edge = findEdge(this.graph, edgeId);
      if (!edge || !points) continue;
      const mid = segmentMiddle(longestSegment(points));
      const from = findNode(this.graph, edge.from);
      const to = findNode(this.graph, edge.to);
      const label = this.format(this.labels.addStepBetween, {
        from: from ? this.titleOf(from) : '',
        to: to ? this.titleOf(to) : '',
      });
      const btn = h('button', { type: 'button', class: 'ewf-insert', 'data-insert': edge.id, 'aria-label': label, title: label }, icon('plus', 12));
      btn.style.left = `${Math.round(mid.x - 12)}px`;
      btn.style.top = `${Math.round(mid.y - 12)}px`;
      btn.addEventListener('click', () => this.openStepPicker(btn, (t) => this.insertOnEdge(edge.id, t)));
      layer.append(btn);
    }
  }

  private renderMinimap(): void {
    const mm = this.el.minimap;
    const vp = this.el.viewport;
    if (!mm || !vp) return;
    // Reading clientWidth here forced a layout of the whole canvas on every nudge; the size is cached instead.
    const W = this.miniSize?.width || 118;
    const H = this.miniSize?.height || 86;
    const z = this.view.zoom;
    const viewRect: Rect = { x: -this.view.x / z, y: -this.view.y / z, width: this.viewportSize().width / z, height: this.viewportSize().height / z };
    const rects = this.graph.nodes.map((n) => this.rectOf(n));
    const bounds = unionRect([...rects, ...(viewRect.width > 0 ? [viewRect] : [])]);
    if (!bounds) {
      mm.replaceChildren();
      return;
    }
    const pad = 6;
    const scale = Math.min((W - pad * 2) / bounds.width, (H - pad * 2) / bounds.height);
    const ox = (W - bounds.width * scale) / 2 - bounds.x * scale;
    const oy = (H - bounds.height * scale) / 2 - bounds.y * scale;
    (mm as HTMLElement & { _map?: { scale: number; ox: number; oy: number } })._map = { scale, ox, oy };
    const selected = this.selection?.kind === 'node' ? this.selection.id : null;
    // Reuse the dots: only their position and classes change between paints.
    const dots = [...mm.querySelectorAll<HTMLElement>('.ewf-mini-node')];
    let view = mm.querySelector<HTMLElement>('.ewf-mini-view');
    this.graph.nodes.forEach((n, i) => {
      const r = rects[i];
      let d = dots[i];
      if (!d) {
        d = h('div', {});
        mm.insertBefore(d, view);
      }
      const cls = `ewf-mini-node${this.isCondition(n) ? ' is-condition' : ''}${n.id === selected ? ' is-selected' : ''}`;
      if (d.className !== cls) d.className = cls;
      d.style.left = `${r.x * scale + ox}px`;
      d.style.top = `${r.y * scale + oy}px`;
      d.style.width = `${Math.max(2, r.width * scale)}px`;
      d.style.height = `${Math.max(2, r.height * scale)}px`;
    });
    for (const extra of dots.slice(this.graph.nodes.length)) extra.remove();
    if (viewRect.width > 0) {
      if (!view) {
        view = h('div', { class: 'ewf-mini-view' });
        mm.append(view);
      }
      view.style.left = `${viewRect.x * scale + ox}px`;
      view.style.top = `${viewRect.y * scale + oy}px`;
      view.style.width = `${viewRect.width * scale}px`;
      view.style.height = `${viewRect.height * scale}px`;
    } else view?.remove();
  }

  private viewportSize(): { width: number; height: number } {
    const vp = this.el.viewport;
    if (!vp) return { width: 0, height: 0 };
    if (!this.vpSize || !this.vpSize.width) this.vpSize = { width: vp.clientWidth, height: vp.clientHeight };
    return this.vpSize;
  }

  private applyView(): void {
    const { x, y, zoom } = this.view;
    if (this.el.world) this.el.world.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    const vp = this.el.viewport;
    if (vp) {
      const gap = (this.opts.theme === 'dark' ? 18 : 16) * zoom;
      vp.style.backgroundSize = `${gap}px ${gap}px`;
      vp.style.backgroundPosition = `${x}px ${y}px`;
    }
    if (this.el.zoomValue) this.el.zoomValue.textContent = `${Math.round(zoom * 100)}%`;
    this.renderMinimap();
  }

  private zoomAt(p: Point, zoom: number): void {
    const z = clamp(zoom, 0.25, 2);
    const wx = (p.x - this.view.x) / this.view.zoom;
    const wy = (p.y - this.view.y) / this.view.zoom;
    this.view = { zoom: z, x: p.x - wx * z, y: p.y - wy * z };
    this.applyView();
  }

  private clientToWorld(clientX: number, clientY: number, inside = true): Point | null {
    const vp = this.el.viewport;
    if (!vp) return null;
    const r = vp.getBoundingClientRect();
    if (inside && (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom)) return null;
    return { x: (clientX - r.left - this.view.x) / this.view.zoom, y: (clientY - r.top - this.view.y) / this.view.zoom };
  }

  private nodeAt(p: Point): WorkflowNode | undefined {
    for (let i = this.graph.nodes.length - 1; i >= 0; i--) {
      const r = this.rectOf(this.graph.nodes[i]);
      if (p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height) return this.graph.nodes[i];
    }
    return undefined;
  }

  private edgeAt(p: Point): string | null {
    const tolerance = 10 / this.view.zoom;
    let best: string | null = null;
    let bestDist = tolerance;
    for (const [id, pts] of this.routes) {
      for (let i = 1; i < pts.length; i++) {
        const d = distToSegment(p, pts[i - 1], pts[i]);
        if (d <= bestDist) {
          bestDist = d;
          best = id;
        }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- canvas input

  private onRootPointerDown = (ev: PointerEvent): void => {
    if (this.menu && !this.menu.el.contains(ev.target as Node) && !this.menu.anchor?.contains(ev.target as Node)) this.closeMenu();
  };

  private onPointerDown = (ev: PointerEvent): void => {
    if (ev.button !== 0) return;
    const target = ev.target as Element;
    const vp = this.el.viewport!;
    if (target.closest('.ewf-minimap')) {
      const map = (this.el.minimap as HTMLElement & { _map?: { scale: number; ox: number; oy: number } })._map;
      if (map) {
        this.drag = { kind: 'minimap', ...map };
        this.capture(vp, ev);
        this.panToMinimap(ev);
      }
      return;
    }
    if (target.closest('.ewf-tools, .ewf-zoom, .ewf-legend, .ewf-insert, textarea, .ewf-note-bar button')) return;
    const port = target.closest<HTMLElement>('[data-port-for]');
    if (port && this.mode === 'edit' && !this.opts.readOnly) {
      const from = findNode(this.graph, port.dataset.portFor!);
      if (!from) return;
      const r = this.rectOf(from);
      const side = port.dataset.port === 'side' || port.dataset.port === 'error';
      const start = side ? { x: r.x + r.width, y: r.y + r.height / 2 } : { x: r.x + r.width / 2, y: r.y + r.height };
      this.drag = { kind: 'connect', from: from.id, start, error: port.dataset.port === 'error' };
      this.capture(vp, ev);
      ev.preventDefault();
      return;
    }
    const nodeEl = target.closest<HTMLElement>('[data-node-id]');
    if (nodeEl) {
      const id = nodeEl.dataset.nodeId!;
      if (this.mode === 'run') {
        this.selectRunStep(id);
        return;
      }
      if (ev.shiftKey || ev.metaKey || ev.ctrlKey) {
        // Shift- or ⌘-click adds a step to the selection, or takes it out.
        const ids = this.selectedSteps();
        this.pickSteps(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id], id);
        ev.preventDefault();
        return;
      }
      const inGroup = this.picked.has(id);
      if (inGroup) this.selection = { kind: 'node', id };
      else this.setSelection({ kind: 'node', id });
      const node = findNode(this.graph, id)!;
      if (!this.opts.readOnly) {
        const group = inGroup ? this.selectedSteps().map((gid) => findNode(this.graph, gid)!).map((n) => ({ id: n.id, x: n.x, y: n.y })) : undefined;
        this.drag = { kind: 'node', id, startX: ev.clientX, startY: ev.clientY, nodeX: node.x, nodeY: node.y, moved: false, group };
        this.capture(vp, ev);
      }
      return;
    }
    const noteBar = target.closest<HTMLElement>('[data-note-drag]');
    if (noteBar && !this.readOnly) {
      const note = (this.graph.notes ?? []).find((n) => n.id === noteBar.dataset.noteDrag);
      if (note) {
        this.drag = { kind: 'note', id: note.id, startX: ev.clientX, startY: ev.clientY, nodeX: note.x, nodeY: note.y, moved: false };
        this.capture(vp, ev);
      }
      return;
    }
    if (target.closest('.ewf-note')) return;
    const edgeEl = target.closest('[data-edge-id]');
    if (edgeEl && this.mode === 'edit') {
      this.setSelection({ kind: 'edge', id: edgeEl.getAttribute('data-edge-id')! });
      return;
    }
    if (this.tool === 'note' && this.mode === 'edit' && !this.opts.readOnly) {
      const p = this.clientToWorld(ev.clientX, ev.clientY);
      if (p) this.addNote(p);
      this.setTool('select');
      return;
    }
    if (ev.shiftKey && this.mode === 'edit') {
      // Shift-drag on the canvas draws a selection box; a plain drag still pans.
      const start = this.clientToWorld(ev.clientX, ev.clientY, false);
      if (start) {
        this.drag = { kind: 'marquee', start, base: this.selectedSteps(), moved: false };
        this.capture(vp, ev);
        ev.preventDefault();
        return;
      }
    }
    this.drag = { kind: 'pan', startX: ev.clientX, startY: ev.clientY, viewX: this.view.x, viewY: this.view.y, moved: false };
    this.capture(vp, ev);
  };

  private marqueeRect(d: Extract<Drag, { kind: 'marquee' }>, ev: PointerEvent): Rect | null {
    const p = this.clientToWorld(ev.clientX, ev.clientY, false);
    if (!p) return null;
    return { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), width: Math.abs(p.x - d.start.x), height: Math.abs(p.y - d.start.y) };
  }

  private marqueeHits(r: Rect): string[] {
    return this.graph.nodes
      .filter((n) => {
        const b = this.rectOf(n);
        return b.x < r.x + r.width && b.x + b.width > r.x && b.y < r.y + r.height && b.y + b.height > r.y;
      })
      .map((n) => n.id);
  }

  private capture(el: HTMLElement, ev: PointerEvent): void {
    try {
      el.setPointerCapture(ev.pointerId);
    } catch {
      // Synthetic events have no active pointer.
    }
  }

  private onPointerMove = (ev: PointerEvent): void => {
    const d = this.drag;
    if (!d) return;
    if (d.kind === 'minimap') {
      this.panToMinimap(ev);
      return;
    }
    if (d.kind === 'connect') {
      const p = this.clientToWorld(ev.clientX, ev.clientY, false);
      if (p) this.el.preview?.setAttribute('d', `M ${d.start.x} ${d.start.y} L ${p.x} ${p.y}`);
      return;
    }
    if (d.kind === 'marquee') {
      const r = this.marqueeRect(d, ev);
      if (!r || (!d.moved && Math.hypot(r.width, r.height) * this.view.zoom < 3)) return;
      d.moved = true;
      let box = this.el.marquee;
      if (!box?.isConnected) {
        box = h('div', { class: 'ewf-marquee', 'aria-hidden': 'true' });
        this.el.world?.append(box);
        this.el.marquee = box;
      }
      box.style.left = `${r.x}px`;
      box.style.top = `${r.y}px`;
      box.style.width = `${r.width}px`;
      box.style.height = `${r.height}px`;
      const hits = new Set([...d.base, ...this.marqueeHits(r)]);
      for (const [id, el] of this.nodeEls) el.classList.toggle('is-selected', hits.has(id));
      return;
    }
    const dx = ev.clientX - d.startX;
    const dy = ev.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    if (!d.moved) {
      d.moved = true;
      this.hoverEdge = null;
      if (d.kind === 'pan') this.el.viewport?.classList.add('is-panning');
    }
    if (d.kind === 'pan') {
      this.view.x = d.viewX + dx;
      this.view.y = d.viewY + dy;
      this.applyView();
      return;
    }
    const x = this.snap(d.nodeX + dx / this.view.zoom);
    const y = this.snap(d.nodeY + dy / this.view.zoom);
    if (d.kind === 'note') {
      const note = (this.graph.notes ?? []).find((n) => n.id === d.id);
      if (!note) return;
      note.x = x;
      note.y = y;
      this.renderNotes();
      return;
    }
    const moves = d.group
      ? d.group.map((g) => ({ id: g.id, x: this.snap(g.x + dx / this.view.zoom), y: this.snap(g.y + dy / this.view.zoom) }))
      : [{ id: d.id, x, y }];
    for (const m of moves) {
      const node = findNode(this.graph, m.id);
      if (!node) continue;
      node.x = m.x;
      node.y = m.y;
      const el = this.nodeEls.get(m.id);
      if (el) {
        el.style.left = `${m.x}px`;
        el.style.top = `${m.y}px`;
        el.classList.add('is-dragging');
      }
    }
    this.renderEdges();
    this.renderOverlay();
    this.renderMinimap();
  };

  private onPointerUp = (ev: PointerEvent): void => {
    const d = this.drag;
    this.drag = null;
    this.el.viewport?.classList.remove('is-panning');
    if (!d) return;
    if (d.kind === 'pan') {
      if (!d.moved && this.mode === 'edit') this.setSelection(null);
      return;
    }
    if (d.kind === 'marquee') {
      this.el.marquee?.remove();
      if (!d.moved) return;
      const r = this.marqueeRect(d, ev);
      this.pickSteps([...d.base, ...(r ? this.marqueeHits(r) : [])]);
      this.renderNodes();
      return;
    }
    if (d.kind === 'connect') {
      this.el.preview?.setAttribute('d', '');
      const p = this.clientToWorld(ev.clientX, ev.clientY, false);
      const target = p ? this.nodeAt(p) : undefined;
      if (target && target.id !== d.from && ev.type === 'pointerup') {
        this.connectInternal(d.from, target.id, d.error ? { onError: true, tone: 'danger', label: this.labels.onErrorLine } : {});
      }
      return;
    }
    if (d.kind === 'node' || d.kind === 'note') {
      const ids = d.kind === 'node' && d.group ? d.group.map((g) => g.id) : [d.id];
      for (const id of ids) this.nodeEls.get(id)?.classList.remove('is-dragging');
      if (d.moved) {
        this.mutate('move', ids, () => undefined, false);
        this.renderOverlay();
      } else if (d.kind === 'node' && d.group) {
        // A plain click on one of several selected steps selects just that one.
        this.setSelection({ kind: 'node', id: d.id });
      }
    }
  };

  private panToMinimap(ev: PointerEvent): void {
    const d = this.drag;
    const mm = this.el.minimap;
    const vp = this.el.viewport;
    if (!d || d.kind !== 'minimap' || !mm || !vp) return;
    const r = mm.getBoundingClientRect();
    const wx = (ev.clientX - r.left - 1 - d.ox) / d.scale;
    const wy = (ev.clientY - r.top - 1 - d.oy) / d.scale;
    this.view.x = vp.clientWidth / 2 - wx * this.view.zoom;
    this.view.y = vp.clientHeight / 2 - wy * this.view.zoom;
    this.applyView();
  }

  private onPointerOver = (ev: PointerEvent): void => {
    if (this.drag || this.mode !== 'edit' || this.opts.readOnly) return;
    const target = ev.target as Element;
    const inOverlay = target.closest('.ewf-insert, .ewf-port');
    if (inOverlay) {
      if (this.hoverTimer) clearTimeout(this.hoverTimer);
      this.hoverTimer = null;
      return;
    }
    const node = target.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId ?? null;
    const edge = target.closest('[data-edge-id]')?.getAttribute('data-edge-id') ?? null;
    if (node || edge) {
      if (this.hoverTimer) clearTimeout(this.hoverTimer);
      this.hoverTimer = null;
      const nextNode = node ?? (edge ? null : this.hoverNode);
      const nextEdge = edge ?? (node ? null : this.hoverEdge);
      if (nextNode !== this.hoverNode || nextEdge !== this.hoverEdge) {
        this.hoverNode = nextNode;
        this.hoverEdge = nextEdge;
        this.renderOverlay();
      }
      return;
    }
    if ((this.hoverNode || this.hoverEdge) && !this.hoverTimer) {
      this.hoverTimer = setTimeout(() => {
        this.hoverTimer = null;
        this.hoverNode = null;
        this.hoverEdge = null;
        this.renderOverlay();
      }, 160);
    }
  };

  private onWheel = (ev: WheelEvent): void => {
    if ((ev.target as Element).closest('.ewf-note textarea')) return;
    ev.preventDefault();
    const r = this.el.viewport!.getBoundingClientRect();
    if (ev.ctrlKey || ev.metaKey) {
      this.zoomAt({ x: ev.clientX - r.left, y: ev.clientY - r.top }, this.view.zoom * Math.exp(-Math.max(-60, Math.min(60, ev.deltaY)) * 0.005));
    } else {
      this.view.x -= ev.deltaX;
      this.view.y -= ev.deltaY;
      this.applyView();
    }
  };

  private onFocusIn = (ev: FocusEvent): void => {
    const nodeEl = (ev.target as Element).closest<HTMLElement>('[data-node-id]');
    if (!nodeEl || this.drag) return;
    const id = nodeEl.dataset.nodeId!;
    if (this.mode === 'run') {
      if (this.runSelection !== id) this.selectRunStep(id);
    } else if (this.picked.has(id)) {
      // Moving focus within a multi-selection keeps it: the focused step leads.
      this.selection = { kind: 'node', id };
    } else if (this.selection?.id !== id) this.setSelection({ kind: 'node', id });
    this.scrollIntoView(id);
  };

  private onDoubleClick = (ev: MouseEvent): void => {
    if (this.mode !== 'edit' || !(ev.target as Element).closest('[data-node-id]')) return;
    const name = this.el.inspector?.querySelector<HTMLInputElement>('.ewf-insp-title');
    name?.focus();
    name?.select();
  };

  /** Pans just enough to show a step that keyboard focus moved to. */
  private scrollIntoView(id: string): void {
    const node = findNode(this.graph, id);
    const vp = this.el.viewport;
    if (!node || !vp) return;
    const r = this.rectOf(node);
    const z = this.view.zoom;
    const left = r.x * z + this.view.x;
    const top = r.y * z + this.view.y;
    const right = left + r.width * z;
    const bottom = top + r.height * z;
    const m = 24;
    let dx = 0;
    let dy = 0;
    const size = this.viewportSize();
    if (left < m) dx = m - left;
    else if (right > size.width - m) dx = size.width - m - right;
    if (top < m) dy = m - top;
    else if (bottom > size.height - m) dy = size.height - m - bottom;
    if (dx || dy) {
      this.view.x += dx;
      this.view.y += dy;
      this.applyView();
    }
  }

  private onKeyDown = (ev: KeyboardEvent): void => {
    this.handleKey(ev);
    // A shortcut that re-rendered or removed the focused element (undo,
    // delete) would drop focus to the page and end keyboard use: put it back
    // on the selected step, or on the canvas.
    if (!this.destroyed && !this.shadowRoot.activeElement) this.refocus();
  };

  private refocus(): void {
    const id = this.selection?.kind === 'node' ? this.selection.id : null;
    const node = id ? [...(this.el.nodes?.querySelectorAll<HTMLElement>('[data-node-id]') ?? [])].find((el) => el.dataset.nodeId === id) : null;
    const target = node ?? this.el.viewport;
    target?.focus({ preventScroll: true });
  }

  private handleKey(ev: KeyboardEvent): void {
    const target = (ev.composedPath()[0] ?? ev.target) as HTMLElement;
    const typing = !!target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable);
    if (ev.key === 'Escape') {
      if (this.menu) {
        const anchor = this.menu.anchor;
        this.closeMenu();
        anchor?.focus();
        ev.preventDefault();
      } else if (this.drag?.kind === 'connect') {
        this.drag = null;
        this.el.preview?.setAttribute('d', '');
      } else if (this.tool === 'note') this.setTool('select');
      else if (!typing && this.mode === 'edit' && this.selection) this.setSelection(null);
      return;
    }
    if (typing) return;
    const mod = ev.metaKey || ev.ctrlKey;
    const key = ev.key.toLowerCase();
    if (mod && key === 'z') {
      ev.preventDefault();
      if (ev.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if (mod && key === 'y') {
      ev.preventDefault();
      this.redo();
      return;
    }
    const nodeId = target.closest?.<HTMLElement>('[data-node-id]')?.dataset.nodeId;
    const inCanvas = !!target.closest?.('.ewf-viewport');
    if (inCanvas && !mod && (ev.key === '+' || ev.key === '=')) {
      this.zoomIn();
      ev.preventDefault();
      return;
    }
    if (inCanvas && !mod && ev.key === '-') {
      this.zoomOut();
      ev.preventDefault();
      return;
    }
    if (this.mode === 'run') {
      if (nodeId && /^Arrow/.test(ev.key)) {
        this.focusNeighbour(nodeId, ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : -1);
        ev.preventDefault();
      }
      return;
    }
    if (ev.key === '/' && this.el.search) {
      ev.preventDefault();
      this.el.search.focus();
      return;
    }
    if ((ev.key === 'ContextMenu' || (ev.shiftKey && ev.key === 'F10')) && (nodeId || inCanvas)) {
      ev.preventDefault();
      const edgeId = target.closest?.('[data-edge-id]')?.getAttribute('data-edge-id') ?? undefined;
      this.openContextMenu(target, { nodeId, edgeId });
      return;
    }
    if (ev.key === '?' && (nodeId || inCanvas || target === this.el.root)) {
      ev.preventDefault();
      this.openShortcuts(target);
      return;
    }
    if (mod && key === 'a' && (nodeId || inCanvas || target === this.el.root)) {
      ev.preventDefault();
      this.pickSteps(this.graph.nodes.map((n) => n.id), this.selection?.kind === 'node' ? this.selection.id : undefined);
      return;
    }
    if (this.opts.readOnly) return;
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && this.selection && (nodeId || inCanvas || target === this.el.root)) {
      ev.preventDefault();
      if (this.picked.size) this.removeStepsInternal(this.selectedSteps(), true);
      else if (this.selection.kind === 'node') this.removeNodeInternal(this.selection.id, true);
      else this.disconnect(this.selection.id);
      return;
    }
    if (mod && key === 'd' && this.selection?.kind === 'node') {
      ev.preventDefault();
      this.duplicateSteps(this.selectedSteps());
      return;
    }
    if (nodeId && /^Arrow/.test(ev.key)) {
      ev.preventDefault();
      if (ev.altKey) {
        this.focusNeighbour(nodeId, ev.key === 'ArrowDown' || ev.key === 'ArrowRight' ? 1 : -1);
        return;
      }
      const step = ev.shiftKey ? 16 : Math.max(this.opts.snap ?? 4, 1);
      const ids = this.picked.has(nodeId) ? this.selectedSteps() : [nodeId];
      for (const id of ids) {
        const node = findNode(this.graph, id)!;
        if (ev.key === 'ArrowLeft') node.x -= step;
        if (ev.key === 'ArrowRight') node.x += step;
        if (ev.key === 'ArrowUp') node.y -= step;
        if (ev.key === 'ArrowDown') node.y += step;
      }
      this.renderNodes();
      this.renderEdges();
      this.renderOverlay();
      this.renderMinimap();
      this.scrollIntoView(nodeId);
      this.edit('move', ids);
      return;
    }
    if (nodeId && ev.key === 'Enter') {
      ev.preventDefault();
      this.el.inspector?.querySelector<HTMLElement>('.ewf-insp-title')?.focus();
    }
  }

  private focusNeighbour(id: string, dir: 1 | -1): void {
    const list = this.mode === 'run' ? this.runOrder() : this.graph.nodes;
    const i = list.findIndex((n) => n.id === id);
    const next = list[i + dir];
    if (next) this.nodeEls.get(next.id)?.focus();
  }

  // ---------------------------------------------------------------- validation

  /** Finds the problems again; when they changed, tells listeners and, with `paint`, updates what shows them. */
  private refreshIssues(paint: boolean): void {
    this.issues = this.computeIssues();
    const key = JSON.stringify(this.issues);
    if (key === this.issueKey) return;
    this.issueKey = key;
    if (paint) {
      this.renderNodes();
      this.updateFieldMessages();
    }
    // Paths that redraw the canvas and panel themselves still leave the bar, with its Problems button, to this.
    if (this.mode === 'edit' && this.el.header?.isConnected) {
      const header = this.buildHeader();
      this.el.header.replaceWith(header);
      this.el.header = header;
    }
    this.emit('issues', { issues: clone(this.issues) });
  }

  private computeIssues(): WorkflowIssue[] {
    const out: WorkflowIssue[] = [];
    if (this.opts.validation !== false) {
      const nodes = this.graph.nodes;
      // Only workflows whose step types name a trigger can be checked for one.
      const hasTriggerTypes = [...this.types.values()].some((t) => t.kind === 'trigger');
      const triggers = nodes.filter((n) => this.typeOf(n)?.kind === 'trigger');
      if (hasTriggerTypes && nodes.length && !triggers.length) out.push({ message: this.labels.noTrigger });
      if (triggers.length) {
        const reached = new Set<string>();
        const stack = triggers.map((t) => t.id);
        while (stack.length) {
          const id = stack.pop()!;
          if (reached.has(id)) continue;
          reached.add(id);
          for (const e of outgoing(this.graph, id)) stack.push(e.to);
        }
        for (const n of nodes) if (!reached.has(n.id)) out.push({ nodeId: n.id, message: this.labels.unreachable, severity: 'warning' });
      }
      const shared: { graph?: WorkflowGraph } = {};
      for (const n of nodes) {
        if (this.isCondition(n) && outgoing(this.graph, n.id).filter((e) => !e.onError).length < 2) {
          out.push({ nodeId: n.id, message: this.labels.conditionLines, severity: 'warning' });
        }
        if (this.branchesOnError(n) && !outgoing(this.graph, n.id).some((e) => e.onError)) {
          out.push({ nodeId: n.id, key: 'onError.then', message: this.labels.needsErrorLine, severity: 'warning' });
        }
        // A turned-off step's settings need not be complete.
        if (n.disabled) continue;
        const type = this.typeOf(n);
        if (!type) continue;
        const context = this.fieldContext(n, shared);
        for (const f of type.fields ?? []) {
          if (f.kind === 'switches') continue;
          const message = this.fieldProblem(n, f, context);
          if (message) out.push({ nodeId: n.id, key: f.key, message });
        }
        if (type.validate) {
          let result: ReturnType<NonNullable<WorkflowStepType['validate']>>;
          try {
            result = type.validate(context);
          } catch (error) {
            console.error(error);
          }
          const list = result == null ? [] : Array.isArray(result) ? result : [result];
          for (const item of list) {
            if (!item) continue;
            out.push(typeof item === 'string' ? { nodeId: n.id, message: item } : { nodeId: n.id, key: item.key, message: item.message });
          }
        }
      }
    }
    for (const issue of this.opts.issues ?? []) out.push({ ...issue });
    return out;
  }

  /**
   * What a field's or step's own code gets. `graph` is copied on first read only, and one pass over every step
   * shares a single copy through `shared`: copying the graph for each step made each keystroke O(steps²).
   */
  private fieldContext(node: WorkflowNode, shared: { graph?: WorkflowGraph } = {}): WorkflowFieldContext {
    const copy = () => (shared.graph ??= this.getValue());
    return {
      node: clone(node),
      config: { ...(node.config ?? {}) },
      get graph() {
        return copy();
      },
    };
  }

  private fieldProblem(node: WorkflowNode, f: Exclude<WorkflowField, { kind: 'switches' }>, context: WorkflowFieldContext): string | null {
    const value = this.configValue(node, f.key, f.default);
    const empty = value === undefined || value === null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length);
    if (f.required && empty) return this.format(this.labels.required, { field: f.label });
    if (f.kind === 'select' && !empty) {
      // Known options: the static ones, plus fetched ones once they arrived. Not known yet: no verdict.
      let known: Array<string | WorkflowFieldOption> | null = f.options?.length && !f.loadOptions ? f.options : null;
      if (f.loadOptions) {
        const cached = this.optionCache.get(this.optionKey(node, f));
        known = cached?.status === 'ready' ? [...(f.options ?? []), ...cached.options] : null;
      }
      if (known && !known.some((o) => optionValue(o) === String(value))) {
        return this.format(this.labels.notAnOption, { value: String(value), field: f.label });
      }
    }
    if ((f.kind === 'text' || f.kind === 'textarea') && this.takesExpressions(f)) {
      const names = expressionNames(value);
      if (names.length) {
        const known = new Set(this.upstreamOutputs(node).map((o) => o.name));
        const prefixes = (this.opts.values ?? []).filter((v) => v.name.endsWith('.*')).map((v) => v.name.slice(0, -1));
        const unknown = names.find((n) => !known.has(n) && !prefixes.some((pre) => n.startsWith(pre)));
        if (unknown) return this.format(this.labels.unknownValue, { name: `{{ ${unknown} }}` });
      }
    }
    if (f.kind === 'number' && typeof value === 'number') {
      if (f.min !== undefined && value < f.min) return this.format(this.labels.belowMin, { field: f.label, min: String(f.min) });
      if (f.max !== undefined && value > f.max) return this.format(this.labels.aboveMax, { field: f.label, max: String(f.max) });
    }
    if (f.validate) {
      try {
        return f.validate(value, context) || null;
      } catch (error) {
        console.error(error);
      }
    }
    return null;
  }

  private takesExpressions(f: { expressions?: boolean }): boolean {
    return f.expressions ?? !!this.opts.expressions;
  }

  /** What earlier steps make, nearest first, then the builder's own `values`: the names `{{ }}` can use here. */
  private upstreamOutputs(node: WorkflowNode): Array<{ name: string; type: string; from: string }> {
    const out: Array<{ name: string; type: string; from: string }> = [];
    const seen = new Set<string>();
    const tail = (this.opts.values ?? []).map((v) => ({ name: v.name.endsWith('.*') ? v.name.slice(0, -1) : v.name, type: v.type ?? '', from: v.description ?? '' }));
    for (const src of ancestors(this.graph, node.id)) {
      for (const o of this.typeOf(src)?.outputs ?? []) {
        if (seen.has(o.name)) continue;
        seen.add(o.name);
        out.push({ name: o.name, type: o.type, from: this.titleOf(src) });
      }
    }
    for (const v of tail) if (!seen.has(v.name)) out.push(v);
    return out;
  }

  /**
   * `{{` suggestions for a text field: a list under it that follows the caret's `{{ query`. The field keeps its
   * textbox role and points at the active option with aria-activedescendant, as a list autocomplete.
   */
  private attachExpressions(input: HTMLInputElement | HTMLTextAreaElement, node: WorkflowNode): void {
    const listId = `${this.prefix}-values-${uid('l')}`;
    // The list never scrolls: it shows the first matches and typing narrows them.
    const list = h('ul', { class: 'ewf-suggest', role: 'listbox', id: listId, 'aria-label': this.labels.valueSuggestions });
    const SHOWN = 8;
    let more = 0;
    list.hidden = true;
    this.el.root.append(list);
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', listId);
    let items: Array<{ name: string; type: string; from: string }> = [];
    let active = 0;
    let token: { start: number; end: number } | null = null;
    const close = () => {
      list.hidden = true;
      token = null;
      input.removeAttribute('aria-activedescendant');
    };
    const paint = () => {
      list.replaceChildren(
        ...items.map((o, i) =>
          h(
            'li',
            {
              id: `${listId}-${i}`,
              role: 'option',
              class: `ewf-suggest-item${i === active ? ' is-active' : ''}`,
              'aria-selected': String(i === active),
              onpointerdown: (ev: Event) => {
                ev.preventDefault();
                active = i;
                pick();
              },
            },
            h('span', { class: 'ewf-mono', text: o.name }),
            h('span', { class: 'ewf-menu-aside', text: [o.from, o.type].filter(Boolean).join(' · ') }),
          ),
        ),
        ...(more ? [h('li', { class: 'ewf-suggest-more', role: 'presentation', text: this.format(this.labels.moreSuggestions, { count: more }) })] : []),
      );
      input.setAttribute('aria-activedescendant', `${listId}-${active}`);
    };
    const place = () => {
      const root = this.el.root.getBoundingClientRect();
      const r = input.getBoundingClientRect();
      list.style.left = `${r.left - root.left}px`;
      list.style.top = `${r.bottom - root.top + 4}px`;
      list.style.width = `${Math.max(220, r.width)}px`;
    };
    const update = () => {
      const caret = input.selectionStart ?? input.value.length;
      const before = input.value.slice(0, caret);
      const m = /\{\{\s*([^{}\s]*)$/.exec(before);
      if (!m) return close();
      const query = m[1].toLowerCase();
      const all = this.upstreamOutputs(node).filter((o) => o.name.toLowerCase().includes(query));
      if (!all.length) return close();
      items = all.slice(0, SHOWN);
      more = all.length - items.length;
      const opening = list.hidden;
      token = { start: m.index, end: caret };
      active = Math.min(active, items.length - 1);
      if (opening) active = 0;
      paint();
      place();
      list.hidden = false;
      if (opening) this.announce(this.format(this.labels.suggestionCount, { count: all.length }));
    };
    const pick = () => {
      const o = items[active];
      if (!o || !token) return;
      const after = input.value.slice(token.end);
      // A closing }} the person already typed is used, not doubled.
      const rest = after.replace(/^\s*\}\}/, '');
      const text = `{{ ${o.name} }}`;
      input.value = input.value.slice(0, token.start) + text + rest;
      const caret = token.start + text.length;
      input.setSelectionRange(caret, caret);
      close();
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    input.addEventListener('input', update);
    input.addEventListener('click', update);
    input.addEventListener('blur', close);
    input.addEventListener('keydown', (ev) => {
      const e = ev as KeyboardEvent;
      if (list.hidden) {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') queueMicrotask(update);
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        paint();
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        pick();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    });
    this.fieldCleanups.push(() => list.remove());
  }

  private optionKey(node: WorkflowNode, field: { key: string; dependsOn?: string[] }): string {
    const deps = (field.dependsOn ?? []).map((k) => node.config?.[k]);
    return `${node.id}\u0000${field.key}\u0000${JSON.stringify(deps)}`;
  }

  private issuesOf(nodeId: string): WorkflowIssue[] {
    return this.issues.filter((i) => i.nodeId === nodeId);
  }

  /** Shows the open step's problems under its fields and at the top of its settings, in place. */
  private updateFieldMessages(): void {
    for (const [key, entry] of this.fieldEls) {
      const problem = this.issues.find((i) => i.nodeId === entry.nodeId && i.key === key)?.message;
      const own = 'help' in entry.field ? entry.field.help : undefined;
      const f = entry.field;
      const help = own ?? ((f.kind === 'text' || f.kind === 'textarea') && this.takesExpressions(f) && !this.opts.readOnly ? this.labels.expressionHint : undefined);
      entry.msg.textContent = problem ?? help ?? '';
      entry.msg.classList.toggle('is-error', !!problem);
      entry.msg.hidden = !entry.msg.textContent;
      entry.wrap.classList.toggle('is-invalid', !!problem);
      if (entry.control) {
        if (problem) entry.control.setAttribute('aria-invalid', 'true');
        else entry.control.removeAttribute('aria-invalid');
      }
    }
    const box = this.stepIssueBox;
    const sel = this.selection;
    if (box && sel?.kind === 'node') {
      const keys = new Set(this.fieldEls.keys());
      const general = this.issuesOf(sel.id).filter((i) => !i.key || !keys.has(i.key));
      box.replaceChildren(...general.map((i) => h('li', { class: i.severity === 'warning' ? 'is-warning' : '', text: i.message })));
      box.hidden = !general.length;
    }
  }

  private runFieldCleanups(): void {
    for (const fn of this.fieldCleanups.splice(0)) {
      try {
        fn();
      } catch (error) {
        console.error(error);
      }
    }
  }

  /** Builds one field of the open step again (its options arrived, or a setting it depends on changed). */
  private refreshField(nodeId: string, key: string): void {
    const entry = this.fieldEls.get(key);
    const node = findNode(this.graph, nodeId);
    if (!entry || entry.nodeId !== nodeId || !node || !entry.wrap.isConnected) return;
    const hadFocus = entry.wrap.contains(this.shadowRoot.activeElement);
    const next = this.buildField(node, entry.field);
    entry.wrap.replaceWith(next);
    this.updateFieldMessages();
    if (hadFocus) this.fieldEls.get(key)?.control?.focus();
  }

  // ---------------------------------------------------------------- changes

  private initialConfig(type: WorkflowStepType | undefined): Record<string, unknown> | undefined {
    if (!type?.fields?.length) return undefined;
    const config: Record<string, unknown> = {};
    for (const f of type.fields) {
      if (f.kind === 'switches') for (const item of f.items) config[item.key] = item.default ?? false;
      else if (f.default !== undefined) config[f.key] = f.default;
      else if (f.kind === 'select' && f.options?.length) config[f.key] = optionValue(f.options[0]);
      else if (f.kind === 'switch') config[f.key] = false;
    }
    return config;
  }

  private newNode(typeName: string, x: number, y: number): WorkflowNode {
    const type = this.types.get(typeName);
    const node: WorkflowNode = {
      id: uid('step', this.graph.nodes.map((n) => n.id)),
      type: typeName,
      x: this.snap(x),
      y: this.snap(y),
    };
    if (this.opts.nodeSize) {
      node.width = this.opts.nodeSize.width;
      node.height = this.opts.nodeSize.height;
    }
    const config = this.initialConfig(type);
    if (config) node.config = config;
    return node;
  }

  private overlaps(x: number, y: number, w: number, hgt: number, ignore?: string): boolean {
    return this.graph.nodes.some((n) => {
      if (n.id === ignore) return false;
      const r = this.rectOf(n);
      return x < r.x + r.width + 16 && x + w + 16 > r.x && y < r.y + r.height + 16 && y + hgt + 16 > r.y;
    });
  }

  private edgeDefaults(from: WorkflowNode): Partial<WorkflowEdge> {
    if (!this.isCondition(from)) return {};
    const count = outgoing(this.graph, from.id).filter((e) => !e.onError).length;
    if (count === 0) return { label: this.labels.yes };
    if (count === 1) return { label: this.labels.no };
    return {};
  }

  private addAfter(typeName: string, afterId?: string): string {
    if (this.opts.readOnly) return '';
    const after = findNode(this.graph, afterId ?? (this.selection?.kind === 'node' ? this.selection.id : null));
    // After a step with one way out, the new step goes into that line, as
    // if dropped on it; branches and dead ends get a new line instead.
    const out = after && !this.isCondition(after) ? outgoing(this.graph, after.id) : [];
    if (after && out.length === 1) {
      const id = this.insertOnEdge(out[0].id, typeName);
      if (id) this.scrollIntoView(id);
      return id;
    }
    const size = this.opts.nodeSize ?? DEFAULT_NODE_SIZE;
    let x: number;
    let y: number;
    if (after) {
      const r = this.rectOf(after);
      x = r.x + (r.width - size.width) / 2;
      y = r.y + r.height + 48;
      for (let i = 0; i < 20 && this.overlaps(x, y, size.width, size.height); i++) x += size.width + 88;
    } else {
      const vp = this.el.viewport;
      x = ((vp?.clientWidth ?? 720) / 2 - this.view.x) / this.view.zoom - size.width / 2;
      y = ((vp?.clientHeight ?? 480) / 2 - this.view.y) / this.view.zoom - size.height / 2;
      for (let i = 0; i < 20 && this.overlaps(x, y, size.width, size.height); i++) y += size.height + 48;
    }
    const node = this.newNode(typeName, x, y);
    this.mutate('add', [node.id], () => {
      this.graph.nodes.push(node);
      if (after) {
        this.graph.edges.push({
          id: uid('line', this.graph.edges.map((e) => e.id)),
          from: after.id,
          to: node.id,
          ...this.edgeDefaults(after),
        });
      }
    });
    this.setSelection({ kind: 'node', id: node.id }, true);
    this.scrollIntoView(node.id);
    this.announce(this.titleOf(node));
    return node.id;
  }

  private addAt(typeName: string, p: Point, centred: boolean): string {
    if (this.opts.readOnly) return '';
    const size = this.opts.nodeSize ?? DEFAULT_NODE_SIZE;
    const node = this.newNode(typeName, centred ? p.x - size.width / 2 : p.x, centred ? p.y - size.height / 2 : p.y);
    this.mutate('add', [node.id], () => {
      this.graph.nodes.push(node);
    });
    this.setSelection({ kind: 'node', id: node.id }, true);
    this.announce(this.titleOf(node));
    return node.id;
  }

  private insertOnEdge(edgeId: string, typeName: string): string {
    const edge = findEdge(this.graph, edgeId);
    if (!edge || this.opts.readOnly) return '';
    const a = findNode(this.graph, edge.from)!;
    const b = findNode(this.graph, edge.to)!;
    const ra = this.rectOf(a);
    const rb = this.rectOf(b);
    const size = this.opts.nodeSize ?? DEFAULT_NODE_SIZE;
    let x: number;
    let y: number;
    let shift: { dx: number; dy: number } | null = null;
    if (rb.y >= ra.y + ra.height + 16) {
      x = ra.x + (ra.width - size.width) / 2;
      y = ra.y + ra.height + 48;
      shift = { dx: 0, dy: size.height + 48 };
    } else if (rb.x >= ra.x + ra.width + 16) {
      x = ra.x + ra.width + 88;
      y = ra.y + (ra.height - size.height) / 2;
      shift = { dx: size.width + 88, dy: 0 };
    } else {
      const mid = segmentMiddle(longestSegment(this.routes.get(edgeId) ?? routeEdge(ra, rb)));
      x = mid.x - size.width / 2;
      y = mid.y - size.height / 2;
    }
    const node = this.newNode(typeName, x, y);
    this.mutate('add', [node.id], () => {
      if (shift) {
        const moving = new Set([b.id, ...descendants(this.graph, b.id)]);
        moving.delete(a.id);
        for (const n of this.graph.nodes) {
          if (!moving.has(n.id)) continue;
          if (shift.dy && n.y >= node.y - 1) n.y += shift.dy;
          if (shift.dx && n.x >= node.x - 1) n.x += shift.dx;
        }
      }
      this.graph.nodes.push(node);
      const current = findEdge(this.graph, edgeId)!;
      current.to = node.id;
      this.graph.edges.push({ id: uid('line', this.graph.edges.map((e) => e.id)), from: node.id, to: b.id });
    });
    this.setSelection({ kind: 'node', id: node.id }, true);
    this.announce(this.titleOf(node));
    return node.id;
  }

  private connectInternal(from: string, to: string, extra: Partial<WorkflowEdge> = {}): string | null {
    if (this.opts.readOnly || !canConnect(this.graph, from, to)) return null;
    const source = findNode(this.graph, from)!;
    const id = uid('line', this.graph.edges.map((e) => e.id));
    this.mutate('connect', [id], () => {
      this.graph.edges.push({ ...this.edgeDefaults(source), ...extra, id, from, to });
    });
    const target = findNode(this.graph, to);
    this.announce(`${this.titleOf(source)} → ${target ? this.titleOf(target) : ''}`);
    return id;
  }

  private removeNodeInternal(id: string, focusNext = false): void {
    const node = findNode(this.graph, id);
    if (!node || this.opts.readOnly) return;
    const index = this.graph.nodes.indexOf(node);
    const ins = this.graph.edges.filter((e) => e.to === id);
    const outs = this.graph.edges.filter((e) => e.from === id);
    this.mutate('remove', [id], () => {
      removeNodes(this.graph, [id]);
      // A step taken out of a chain joins its neighbours, so the flow does not break.
      if (ins.length === 1 && outs.length === 1 && canConnect(this.graph, ins[0].from, outs[0].to)) {
        const { label, tone, dashed } = ins[0];
        this.graph.edges.push({
          id: uid('line', this.graph.edges.map((e) => e.id)),
          from: ins[0].from,
          to: outs[0].to,
          ...(label ? { label } : {}),
          ...(tone ? { tone } : {}),
          ...(dashed ? { dashed } : {}),
        });
      }
    });
    if (this.selection?.id === id) this.setSelection(null);
    this.announce(`${this.labels.delete}: ${this.titleOf(node)}`);
    if (focusNext) {
      const next = this.graph.nodes[Math.min(index, this.graph.nodes.length - 1)];
      if (next) this.setSelection({ kind: 'node', id: next.id }, true);
      else this.el.viewport?.focus();
    }
  }

  private removeStepsInternal(ids: string[], focusNext = false): void {
    if (this.opts.readOnly || !ids.length) return;
    if (ids.length === 1) {
      this.removeNodeInternal(ids[0], focusNext);
      return;
    }
    const first = Math.min(...ids.map((id) => this.graph.nodes.findIndex((n) => n.id === id)));
    this.picked.clear();
    this.selection = null;
    this.mutate('remove', ids, () => removeNodes(this.graph, ids));
    this.emit('select', { id: null, kind: null, ids: [] });
    this.announce(`${this.labels.delete}: ${this.format(this.labels.stepsSelected, { count: ids.length })}`);
    if (focusNext) {
      const next = this.graph.nodes[Math.min(first, this.graph.nodes.length - 1)];
      if (next) this.setSelection({ kind: 'node', id: next.id }, true);
      else this.el.viewport?.focus();
    }
  }

  private duplicate(id: string): void {
    this.duplicateSteps([id]);
  }

  /** Copies of the steps (and the lines between them) just below and right of them, selected. */
  private duplicateSteps(ids: string[]): void {
    const text = this.copySteps(ids);
    if (!text || this.opts.readOnly) return;
    const ids2 = this.pasteInternal(text, undefined, 24);
    if (ids2.length === 1) this.nodeEls.get(ids2[0])?.focus();
  }

  private pasteInternal(text: string, at?: Point, offset?: number): string[] {
    if (this.opts.readOnly || this.mode === 'run') return [];
    let data: { nodes?: unknown; edges?: unknown };
    try {
      data = JSON.parse(text);
    } catch {
      return [];
    }
    if (!data || typeof data !== 'object' || !(CLIP_KEY in data) || !Array.isArray(data.nodes)) return [];
    const nodes = (data.nodes as WorkflowNode[]).filter((n) => n && typeof n.id === 'string' && this.types.has(n.type));
    if (!nodes.length) return [];
    const taken = new Set(this.graph.nodes.map((n) => n.id));
    const map = new Map<string, string>();
    const fresh: WorkflowNode[] = [];
    // Next to the originals when they are here (each paste a little further), else in the middle of the view.
    const box = unionRect(nodes.map((n) => this.rectOf(n)))!;
    let dx = 0;
    let dy = 0;
    if (at) {
      dx = at.x - box.x;
      dy = at.y - box.y;
    } else if (offset !== undefined || nodes.some((n) => taken.has(n.id))) {
      this.pasteCount = offset !== undefined ? 0 : this.pasteCount + 1;
      dx = dy = offset ?? 32 * this.pasteCount;
    } else {
      const size = this.viewportSize();
      dx = (size.width / 2 - this.view.x) / this.view.zoom - (box.x + box.width / 2);
      dy = (size.height / 2 - this.view.y) / this.view.zoom - (box.y + box.height / 2);
    }
    for (const n of nodes) {
      const id = uid('step', taken);
      taken.add(id);
      map.set(n.id, id);
      fresh.push({ ...clone(n), id, x: this.snap(n.x + dx), y: this.snap(n.y + dy) });
    }
    const edgeIds = new Set(this.graph.edges.map((e) => e.id));
    const lines = (Array.isArray(data.edges) ? (data.edges as WorkflowEdge[]) : [])
      .filter((e) => e && map.has(e.from) && map.has(e.to))
      .map((e) => {
        const id = uid('line', edgeIds);
        edgeIds.add(id);
        return { ...clone(e), id, from: map.get(e.from)!, to: map.get(e.to)! };
      });
    const ids = fresh.map((n) => n.id);
    this.mutate('add', ids, () => {
      this.graph.nodes.push(...fresh);
      this.graph.edges.push(...lines);
    });
    this.pickSteps(ids, undefined, true);
    this.announce(this.format(this.labels.stepsPasted, { count: ids.length }));
    return ids;
  }

  private onCopy = (ev: ClipboardEvent): void => this.clipboardEvent(ev, 'copy');
  private onCut = (ev: ClipboardEvent): void => this.clipboardEvent(ev, 'cut');
  private onPaste = (ev: ClipboardEvent): void => this.clipboardEvent(ev, 'paste');

  private clipboardEvent(ev: ClipboardEvent, kind: 'copy' | 'cut' | 'paste'): void {
    if (ev.defaultPrevented || this.destroyed) return;
    // Only while focus is on this builder's canvas or a step; text fields and notes keep their own copy and paste.
    const target = this.shadowRoot.activeElement as HTMLElement | null;
    if (!target || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable) return;
    if (!target.closest('.ewf-viewport, [data-node-id]') && target !== this.el.root) return;
    if (this.mode === 'run') return;
    if (kind === 'paste') {
      const text = ev.clipboardData?.getData(CLIP_MIME) || ev.clipboardData?.getData('text/plain') || '';
      if (this.pasteInternal(text).length) ev.preventDefault();
      return;
    }
    const ids = this.selectedSteps();
    const text = this.copySteps(ids);
    if (!text || !ev.clipboardData) return;
    ev.clipboardData.setData('text/plain', text);
    ev.clipboardData.setData(CLIP_MIME, text);
    ev.preventDefault();
    this.clip = text;
    this.pasteCount = 0;
    if (kind === 'cut' && !this.opts.readOnly) this.removeStepsInternal(ids);
  }

  /** Copy from a menu: the system clipboard when the page may write to it, and the builder's own either way. */
  private copyToClipboard(ids: string[]): void {
    const text = this.copySteps(ids);
    if (!text) return;
    this.clip = text;
    this.pasteCount = 0;
    void globalThis.navigator?.clipboard?.writeText?.(text).catch(() => undefined);
  }

  private addNote(p: Point): void {
    const notes = (this.graph.notes ??= []);
    const id = uid('note', notes.map((n) => n.id));
    this.mutate('add', [id], () => notes.push({ id, x: this.snap(p.x), y: this.snap(p.y), width: 200, height: 120, text: '' }));
    this.noteEls.get(id)?.querySelector('textarea')?.focus();
  }

  private removeNote(id: string): void {
    this.mutate('remove', [id], () => {
      this.graph.notes = (this.graph.notes ?? []).filter((n) => n.id !== id);
    });
  }

  // ---------------------------------------------------------------- menus

  private onContextMenu = (ev: MouseEvent): void => {
    if (this.mode !== 'edit') return;
    const target = ev.target as HTMLElement;
    if (target.closest('textarea, input, .ewf-tools, .ewf-zoom, .ewf-minimap')) return;
    ev.preventDefault();
    const nodeId = target.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
    const edgeId = nodeId ? undefined : target.closest('[data-edge-id]')?.getAttribute('data-edge-id') ?? undefined;
    if (nodeId && !this.picked.has(nodeId)) this.setSelection({ kind: 'node', id: nodeId });
    else if (edgeId) this.setSelection({ kind: 'edge', id: edgeId });
    const focus = (nodeId && this.nodeEls.get(nodeId)) || this.el.viewport!;
    this.openContextMenu(focus, { nodeId, edgeId, point: { x: ev.clientX, y: ev.clientY } });
  };

  /** The right-click menu (also Shift+F10 or the menu key) for a step, a line or the canvas. */
  private openContextMenu(anchor: HTMLElement, at: { nodeId?: string; edgeId?: string; point?: Point }): void {
    const ro = !!this.opts.readOnly;
    const mac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '');
    const keys = (k: string) => h('span', { class: 'ewf-menu-aside', text: mac ? k.replace('Mod+', '⌘') : k.replace('Mod+', 'Ctrl+') });
    const item = (label: string, shortcut: string | null, fn: () => void, opts: { danger?: boolean; disabled?: boolean } = {}) => {
      const el = this.menuItem([label, shortcut ? keys(shortcut) : null], fn, opts.danger);
      if (opts.disabled) {
        el.setAttribute('aria-disabled', 'true');
        el.classList.add('is-disabled');
        el.onclick = (e) => e.preventDefault();
      }
      return el;
    };
    const world = at.point ? this.clientToWorld(at.point.x, at.point.y, false) ?? undefined : undefined;
    this.openMenu(at.point ? { x: at.point.x, y: at.point.y, focus: anchor } : anchor, (menu) => {
      if (at.nodeId && findNode(this.graph, at.nodeId)) {
        const ids = this.picked.has(at.nodeId) ? this.selectedSteps() : [at.nodeId];
        if (ids.length > 1) menu.append(h('div', { class: 'ewf-menu-title', role: 'presentation', text: this.format(this.labels.stepsSelected, { count: ids.length }) }));
        else
          menu.append(item(this.labels.openSettings, 'Enter', () => {
            this.setSelection({ kind: 'node', id: ids[0] });
            this.el.inspector?.querySelector<HTMLElement>('.ewf-insp-title')?.focus();
          }));
        const allOff = ids.every((id) => findNode(this.graph, id)?.disabled);
        menu.append(
          item(this.labels.duplicate, 'Mod+D', () => this.duplicateSteps(ids), { disabled: ro }),
          item(allOff ? this.labels.turnOn : this.labels.turnOff, null, () => this.setDisabledInternal(ids, !allOff), { disabled: ro }),
          item(this.labels.copy, 'Mod+C', () => this.copyToClipboard(ids)),
          item(this.labels.cut, 'Mod+X', () => {
            this.copyToClipboard(ids);
            this.removeStepsInternal(ids);
          }, { disabled: ro }),
          item(this.labels.delete, 'Del', () => this.removeStepsInternal(ids, true), { danger: true, disabled: ro }),
        );
        return;
      }
      if (at.edgeId && findEdge(this.graph, at.edgeId)) {
        menu.append(
          item(this.labels.openSettings, null, () => {
            this.setSelection({ kind: 'edge', id: at.edgeId! });
            this.el.inspector?.querySelector<HTMLElement>('input, select, button:not(.ewf-icon-btn)')?.focus();
          }),
          item(this.labels.removeConnection, 'Del', () => this.disconnect(at.edgeId!), { danger: true, disabled: ro }),
        );
        return;
      }
      menu.append(
        item(this.labels.paste, 'Mod+V', () => this.clip && this.pasteInternal(this.clip, world), { disabled: ro || !this.clip }),
        item(this.labels.addNote, null, () => this.addNote(world ?? this.viewCenter()), { disabled: ro }),
        item(this.labels.selectAll, 'Mod+A', () => this.pickSteps(this.graph.nodes.map((n) => n.id)), { disabled: !this.graph.nodes.length }),
        item(this.labels.tidy, null, () => this.tidy(), { disabled: ro }),
        item(this.labels.fit, null, () => this.fitView()),
        item(this.labels.shortcuts, '?', () => this.openShortcuts(anchor)),
      );
    });
  }

  /** A dialog listing the keyboard shortcuts; Escape or Close returns focus to where it was. */
  private openShortcuts(returnTo: HTMLElement): void {
    this.closeMenu();
    this.el.shortcuts?.remove();
    const mac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '');
    const mod = mac ? '⌘' : 'Ctrl';
    const alt = mac ? '⌥' : 'Alt';
    const rows: Array<[string, string[]]> = [
      [this.labels.moveStep, ['←', '↑', '→', '↓']],
      [this.labels.nextStep, [`${alt} ↓`, `${alt} ↑`]],
      [this.labels.openSettings, ['Enter']],
      [this.labels.selectSeveral, ['Shift click', 'Shift drag']],
      [this.labels.selectAll, [`${mod} A`]],
      [this.labels.copyPaste, [`${mod} C`, `${mod} X`, `${mod} V`]],
      [this.labels.duplicate, [`${mod} D`]],
      [this.labels.delete, ['Del']],
      [this.labels.undo, [`${mod} Z`]],
      [this.labels.redo, [`${mod} Shift Z`]],
      [this.labels.zoomInOut, ['+', '−']],
      [this.labels.searchSteps, ['/']],
      [this.labels.openMenu, ['Shift F10']],
      [this.labels.shortcuts, ['?']],
    ];
    const titleId = `${this.prefix}-keys-title`;
    const done = () => {
      dialog.remove();
      this.el.shortcuts = undefined;
      if (returnTo.isConnected) returnTo.focus();
    };
    const closeBtn = h('button', { type: 'button', class: 'ewf-icon-btn', 'aria-label': this.labels.close, title: this.labels.close, onclick: done }, icon('close'));
    const dialog = h(
      'div',
      { class: 'ewf-keys', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
      h('div', { class: 'ewf-keys-head' }, h('h2', { id: titleId, class: 'ewf-keys-title', text: this.labels.shortcuts }), closeBtn),
      h(
        'dl',
        { class: 'ewf-keys-list' },
        ...rows.flatMap(([label, keys]) => [
          h('dt', { text: label }),
          h('dd', {}, ...keys.flatMap((k, i) => [i ? document.createTextNode(' ') : null, h('kbd', { text: k })])),
        ]),
      ),
    );
    dialog.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        done();
      } else if (ev.key === 'Tab') {
        // The close button is the only stop: keep focus in the dialog.
        ev.preventDefault();
        closeBtn.focus();
      }
    });
    this.el.root.append(dialog);
    this.el.shortcuts = dialog;
    closeBtn.focus();
  }

  private viewCenter(): Point {
    const size = this.viewportSize();
    return { x: (size.width / 2 - this.view.x) / this.view.zoom, y: (size.height / 2 - this.view.y) / this.view.zoom };
  }

  private openMenu(target: HTMLElement | { x: number; y: number; focus: HTMLElement }, build: (menu: HTMLElement) => void): void {
    this.closeMenu();
    const anchor = target instanceof HTMLElement ? target : target.focus;
    const menu = h('div', { class: 'ewf-menu', role: 'menu' });
    build(menu);
    this.el.root.append(menu);
    this.menu = { el: menu, anchor };
    const root = this.el.root.getBoundingClientRect();
    const a = target instanceof HTMLElement ? target.getBoundingClientRect() : { left: target.x, right: target.x, top: target.y, bottom: target.y };
    const mw = menu.offsetWidth;
    const mh = menu.offsetHeight;
    let left = a.left - root.left;
    let top = a.bottom - root.top + 4;
    if (left + mw > root.width - 8) left = Math.max(8, a.right - root.left - mw);
    if (top + mh > root.height - 8) top = Math.max(8, a.top - root.top - mh - 4);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.addEventListener('keydown', (ev) => {
      const items = [...menu.querySelectorAll<HTMLElement>('.ewf-menu-item:not(.is-disabled)')];
      const i = items.indexOf(this.shadowRoot.activeElement as HTMLElement);
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        const next = items[(i + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
        next?.focus();
      } else if (ev.key === 'Home' || ev.key === 'End') {
        ev.preventDefault();
        (ev.key === 'Home' ? items[0] : items[items.length - 1])?.focus();
      } else if (ev.key === 'Tab') this.closeMenu();
    });
    menu.querySelector<HTMLElement>('.ewf-menu-item:not(.is-disabled)')?.focus();
  }

  private closeMenu(): void {
    this.menu?.el.remove();
    this.menu = null;
  }

  private menuItem(content: Child[], fn: () => void, danger = false): HTMLButtonElement {
    return h(
      'button',
      {
        type: 'button',
        role: 'menuitem',
        tabindex: '-1',
        class: `ewf-menu-item${danger ? ' is-danger' : ''}`,
        onclick: () => {
          const anchor = this.menu?.anchor;
          this.closeMenu();
          fn();
          if (anchor?.isConnected && this.shadowRoot.activeElement === null) anchor.focus();
        },
      },
      ...content,
    );
  }

  private openStepPicker(anchor: HTMLElement, pick: (type: string) => void): void {
    this.openMenu(anchor, (menu) => {
      for (const [group, types] of this.grouped([...this.types.values()].filter((t) => !t.hidden))) {
        if (group) menu.append(h('div', { class: 'ewf-menu-title', role: 'presentation', text: group }));
        for (const t of types) {
          menu.append(
            this.menuItem(
              [h('span', { class: 'ewf-item-icon', 'data-tone': t.tone ?? 'gray' }, icon(t.icon ?? 'bolt')), t.label],
              () => pick(t.type),
            ),
          );
        }
      }
    });
  }

  // ---------------------------------------------------------------- inspector

  private renderInspector(): void {
    this.updatePaletteCurrent();
    const box = this.el.inspector;
    if (!box) return;
    this.runFieldCleanups();
    this.fieldEls.clear();
    this.stepIssueBox = null;
    box.replaceChildren();
    const sel = this.selection;
    box.classList.toggle('is-empty', !sel);
    const node = sel?.kind === 'node' ? findNode(this.graph, sel.id) : undefined;
    const edge = sel?.kind === 'edge' ? findEdge(this.graph, sel.id) : undefined;
    if (this.picked.size > 1) this.buildGroupInspector(box);
    else if (node) this.buildNodeInspector(box, node);
    else if (edge) this.buildEdgeInspector(box, edge);
    else {
      box.append(
        h(
          'div',
          { class: 'ewf-insp-empty' },
          h('span', { class: 'ewf-tile' }, icon('cursor')),
          h('span', { text: this.labels.emptyInspector }),
        ),
      );
    }
    this.updateFieldMessages();
    if (this.focusAfterRender) {
      box.querySelector<HTMLElement>(this.focusAfterRender)?.focus();
      this.focusAfterRender = null;
    }
  }

  /** Several steps selected: what they are, and what can be done to all of them. */
  private buildGroupInspector(box: HTMLElement): void {
    const ids = this.selectedSteps();
    const ro = !!this.opts.readOnly;
    const title = h('h2', { class: 'ewf-insp-title ewf-insp-title--static', tabindex: '-1', text: this.format(this.labels.stepsSelected, { count: ids.length }) });
    box.append(this.inspectorHead(h('span', { class: 'ewf-tile' }, icon('cursor')), title, this.labels.groupHint));
    const list = h('ul', { class: 'ewf-group-list' });
    for (const id of ids) {
      const n = findNode(this.graph, id)!;
      list.append(
        h(
          'li',
          {},
          h(
            'button',
            { type: 'button', class: 'ewf-group-item', onclick: () => this.setSelection({ kind: 'node', id }, true) },
            h('span', { class: 'ewf-item-icon', 'data-tone': this.toneOf(n) }, icon(this.iconOf(n))),
            h('span', { text: this.titleOf(n) }),
          ),
        ),
      );
    }
    box.append(h('div', { class: 'ewf-insp-body' }, list));
    if (!ro) {
      box.append(
        h(
          'div',
          { class: 'ewf-insp-foot' },
          h('button', { type: 'button', class: 'ewf-btn ewf-btn--outline ewf-test', onclick: () => this.duplicateSteps(ids) }, icon('copy'), this.labels.duplicate),
          h('button', { type: 'button', class: 'ewf-btn ewf-btn--outline ewf-danger-btn', onclick: () => this.removeStepsInternal(ids, true) }, icon('trash'), this.labels.delete),
        ),
      );
    }
  }

  private inspectorHead(lead: Node, nameEl: HTMLElement, sub: string): HTMLElement {
    return h(
      'div',
      { class: 'ewf-insp-head' },
      lead,
      h('div', { class: 'ewf-insp-names' }, nameEl, h('span', { class: 'ewf-insp-sub', text: sub })),
      h(
        'button',
        { type: 'button', class: 'ewf-icon-btn', 'aria-label': this.labels.closeInspector, title: this.labels.closeInspector, onclick: () => this.setSelection(null) },
        icon('close'),
      ),
    );
  }

  private buildNodeInspector(box: HTMLElement, node: WorkflowNode): void {
    const type = this.typeOf(node);
    const index = this.graph.nodes.indexOf(node) + 1;
    const ro = !!this.opts.readOnly;
    const name = h('input', { class: 'ewf-insp-title', value: this.titleOf(node), 'aria-label': this.labels.stepName, readonly: ro });
    name.addEventListener('input', () => {
      const value = name.value;
      node.label = value === (type?.label ?? node.type) ? undefined : value;
      if (node.label === undefined) delete node.label;
      this.renderNodes();
      this.edit('update', [node.id]);
    });
    name.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') this.nodeEls.get(node.id)?.focus();
    });
    box.append(
      this.inspectorHead(
        h('span', { class: 'ewf-tile', 'data-tone': this.toneOf(node) }, icon(this.iconOf(node))),
        name,
        `${this.labels.step} ${index}${type?.group ? ` · ${type.group}` : ''}`,
      ),
    );

    const tabs: Array<['settings' | 'input' | 'output', string]> = [
      ['settings', this.labels.settings],
      ['input', this.labels.input],
      ['output', this.labels.output],
    ];
    const panelId = `${this.prefix}-panel`;
    const tablist = h('div', { class: 'ewf-tabs', role: 'tablist' });
    for (const [key, label] of tabs) {
      const selected = this.inspectorTab === key;
      const tab = h('button', {
        type: 'button',
        class: 'ewf-tab',
        role: 'tab',
        id: `${this.prefix}-tab-${key}`,
        'aria-selected': String(selected),
        'aria-controls': panelId,
        tabindex: selected ? '0' : '-1',
        text: label,
        onclick: () => {
          this.inspectorTab = key;
          this.focusAfterRender = `#${this.prefix}-tab-${key}`;
          this.renderInspector();
        },
      });
      tab.addEventListener('keydown', (ev) => {
        if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
        const i = tabs.findIndex(([k]) => k === key);
        const next = tabs[(i + (ev.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length][0];
        this.inspectorTab = next;
        this.focusAfterRender = `#${this.prefix}-tab-${next}`;
        this.renderInspector();
      });
      tablist.append(tab);
    }
    box.append(tablist);
    const body = h('div', { class: 'ewf-insp-body', role: 'tabpanel', id: panelId, 'aria-labelledby': `${this.prefix}-tab-${this.inspectorTab}` });
    box.append(body);
    if (this.inspectorTab === 'settings') {
      // Problems of the whole step (not of one field) are listed above the fields.
      this.stepIssueBox = h('ul', { class: 'ewf-step-issues' });
      this.stepIssueBox.hidden = true;
      body.append(this.stepIssueBox);
      if (node.disabled) {
        body.append(
          h(
            'div',
            { class: 'ewf-off-note' },
            h('span', { text: this.labels.turnedOffHint }),
            ro ? null : h('button', { type: 'button', class: 'ewf-link', onclick: () => this.setDisabledInternal([node.id], false) }, this.labels.turnOn),
          ),
        );
      }
      for (const field of type?.fields ?? []) body.append(this.buildField(node, field));
      if (type?.outputs?.length) body.append(this.outputsList(type.outputs));
      if (this.hasErrorHandling(node)) body.append(this.errorSection(node, ro));
      if (!type?.fields?.length && !type?.outputs?.length) body.append(h('p', { class: 'ewf-muted-text', text: type?.description ?? '' }));
    } else if (this.inspectorTab === 'input') {
      body.append(h('p', { class: 'ewf-muted-text', text: this.labels.inputHint }));
      const sources = ancestors(this.graph, node.id).filter((n) => this.typeOf(n)?.outputs?.length);
      if (!sources.length) body.append(h('p', { class: 'ewf-muted-text', text: this.labels.noUpstream }));
      for (const src of sources) {
        body.append(
          h(
            'div',
            { class: 'ewf-outputs' },
            h('span', { class: 'ewf-section-title', text: this.titleOf(src) }),
            ...this.typeOf(src)!.outputs!.map((o) => h('span', { class: 'ewf-output-row' }, h('span', { text: o.name }), h('span', { text: o.type }))),
          ),
        );
      }
    } else {
      if (type?.outputs?.length) body.append(this.outputsList(type.outputs));
      body.append(this.connectionsSection(node));
    }

    const foot = h(
      'div',
      { class: 'ewf-insp-foot' },
      h(
        'button',
        { type: 'button', class: 'ewf-btn ewf-btn--outline ewf-test', onclick: () => this.action('test-step', { nodeId: node.id }) },
        icon('play'),
        this.labels.testStep,
      ),
    );
    if (!ro) {
      const more: HTMLButtonElement = h(
        'button',
        {
          type: 'button',
          class: 'ewf-btn ewf-btn--outline ewf-more',
          'aria-label': this.labels.moreActions,
          title: this.labels.moreActions,
          'aria-haspopup': 'menu',
          onclick: () =>
            this.openMenu(more, (menu) => {
              menu.append(
                this.menuItem([this.labels.duplicate], () => this.duplicate(node.id)),
                this.menuItem([node.disabled ? this.labels.turnOn : this.labels.turnOff], () => this.setDisabledInternal([node.id], !node.disabled)),
                this.menuItem([this.labels.delete], () => this.removeNodeInternal(node.id, true), true),
              );
            }),
        },
        icon('more'),
      );
      foot.append(more);
    }
    box.append(foot);
  }

  /** "When this step fails": retries, the wait between them, and what happens after the last one. */
  private errorSection(node: WorkflowNode, ro: boolean): HTMLElement {
    const conf = node.onError ?? {};
    const set = (patch: Partial<WorkflowErrorHandling>) => {
      const next: WorkflowErrorHandling = { ...(node.onError ?? {}), ...patch };
      for (const k of Object.keys(next) as Array<keyof WorkflowErrorHandling>) if (next[k] === undefined) delete next[k];
      if (!next.retries) delete next.retries;
      if (!next.retries) delete next.retryDelay;
      if (next.then === 'stop') delete next.then;
      if (Object.keys(next).length) node.onError = next;
      else delete node.onError;
    };
    const fieldId = (k: string) => `${this.prefix}-err-${k}`;
    const wrap = (key: string, label: string, control: HTMLElement) => {
      control.id = fieldId(key);
      const msg = h('span', { class: 'ewf-field-msg', id: `${this.prefix}-msg-onError.${key}` });
      msg.hidden = true;
      control.setAttribute('aria-describedby', msg.id);
      const inner = control.tagName === 'SELECT' ? h('span', { class: 'ewf-select' }, control, icon('chevron')) : control;
      const w = h('div', { class: 'ewf-field-wrap', 'data-field-wrap': `onError.${key}` }, h('label', { class: 'ewf-field' }, label, inner), msg);
      this.fieldEls.set(`onError.${key}`, { wrap: w, msg, control, field: { kind: 'number', key: `onError.${key}`, label } as WorkflowField, nodeId: node.id });
      return w;
    };
    const retries = h('input', { class: 'ewf-control', type: 'number', min: '0', max: '10', step: '1', value: String(conf.retries ?? 0), readonly: ro });
    const delay = h('input', { class: 'ewf-control', type: 'number', min: '0', max: '3600', step: '1', value: String(conf.retryDelay ?? 5), readonly: ro });
    const delayWrap = wrap('retryDelay', this.labels.retryDelay, delay);
    delayWrap.hidden = !conf.retries;
    const then = h('select', { class: 'ewf-control', disabled: ro });
    const choices: Array<[NonNullable<WorkflowErrorHandling['then']>, string]> = [
      ['stop', this.labels.thenStop],
      ['continue', this.labels.thenContinue],
      ...(this.isCondition(node) ? [] : ([['branch', this.labels.thenBranch]] as Array<[NonNullable<WorkflowErrorHandling['then']>, string]>)),
    ];
    for (const [value, label] of choices) then.append(h('option', { value, text: label }));
    then.value = conf.then && choices.some(([v]) => v === conf.then) ? conf.then : 'stop';
    retries.addEventListener('input', () => {
      const n = Math.min(10, Math.max(0, Math.floor(Number(retries.value) || 0)));
      set({ retries: n, retryDelay: n ? Math.max(0, Number(delay.value) || 0) : undefined });
      delayWrap.hidden = !n;
      this.renderNodes();
      this.edit('update', [node.id]);
    });
    delay.addEventListener('input', () => {
      set({ retryDelay: Math.max(0, Number(delay.value) || 0) });
      this.edit('update', [node.id]);
    });
    then.addEventListener('change', () => {
      // The error port comes and goes with "Follow the error line", so the canvas is redrawn.
      this.mutate('update', [node.id], () => set({ then: then.value as WorkflowErrorHandling['then'] }), false);
      this.renderOverlay();
    });
    return h(
      'div',
      { class: 'ewf-error-section' },
      h('span', { class: 'ewf-section-title', text: this.labels.whenFails }),
      wrap('retries', this.labels.retries, retries),
      delayWrap,
      wrap('then', this.labels.thenLabel, then),
    );
  }

  private outputsList(outputs: Array<{ name: string; type: string }>): HTMLElement {
    return h(
      'div',
      { class: 'ewf-outputs' },
      h('span', { class: 'ewf-section-title', text: this.labels.outputs }),
      ...outputs.map((o) => h('span', { class: 'ewf-output-row' }, h('span', { text: o.name }), h('span', { text: o.type }))),
    );
  }

  private connectionsSection(node: WorkflowNode): HTMLElement {
    const ro = !!this.opts.readOnly;
    const box = h('div', { class: 'ewf-outputs' }, h('span', { class: 'ewf-section-title', text: this.labels.goesTo }));
    for (const edge of outgoing(this.graph, node.id)) {
      const target = findNode(this.graph, edge.to);
      if (!target) continue;
      box.append(
        h(
          'div',
          { class: 'ewf-conn-row' },
          h('span', { text: this.titleOf(target) }),
          edge.label ? h('span', { class: 'ewf-conn-tag', text: edge.label }) : null,
          ro
            ? null
            : h(
              'button',
              {
                type: 'button',
                class: 'ewf-icon-btn',
                'aria-label': `${this.labels.removeConnection}: ${this.titleOf(target)}`,
                onclick: () => {
                  this.focusAfterRender = '.ewf-conn-add';
                  this.disconnect(edge.id);
                },
              },
              icon('close'),
            ),
        ),
      );
    }
    if (!ro) {
      const candidates = this.graph.nodes.filter((n) => canConnect(this.graph, node.id, n.id));
      if (candidates.length) {
        const select = h(
          'select',
          { class: 'ewf-control ewf-conn-add', 'aria-label': this.labels.addConnection },
          h('option', { value: '', text: this.labels.addConnection }),
          ...candidates.map((n) => h('option', { value: n.id, text: this.titleOf(n) })),
        );
        select.addEventListener('change', () => {
          if (!select.value) return;
          this.focusAfterRender = '.ewf-conn-add';
          this.connectInternal(node.id, select.value);
        });
        box.append(h('span', { class: 'ewf-select' }, select, icon('chevron')));
      }
    }
    return box;
  }

  private configValue(node: WorkflowNode, key: string, fallback: unknown): unknown {
    const v = node.config?.[key];
    return v === undefined ? fallback : v;
  }

  private setConfig(node: WorkflowNode, key: string, value: unknown): void {
    node.config = { ...(node.config ?? {}), [key]: value };
    this.edit('update', [node.id]);
    // Fields whose options depend on this setting load them again.
    for (const f of this.typeOf(node)?.fields ?? []) {
      if (f.kind === 'select' && f.dependsOn?.includes(key)) this.refreshField(node.id, f.key);
    }
  }

  private buildField(node: WorkflowNode, field: WorkflowField): HTMLElement {
    const ro = !!this.opts.readOnly;
    if (field.kind === 'switches') {
      return h(
        'div',
        { class: 'ewf-switches', role: 'group', 'aria-label': field.label },
        h('span', { class: 'ewf-section-title', 'aria-hidden': 'true', text: field.label }),
        ...field.items.map((item) => this.switchRow(node, item.key, item.label, !!this.configValue(node, item.key, item.default ?? false), ro)),
      );
    }
    // Each field sits in a wrapper (display: contents) with its message under it: a problem, or the help text.
    const msgId = `${this.prefix}-msg-${field.key}`;
    const msg = h('span', { class: 'ewf-field-msg', id: msgId });
    msg.hidden = true;
    const wrap = h('div', { class: 'ewf-field-wrap', 'data-field-wrap': field.key });
    const entry: { wrap: HTMLElement; msg: HTMLElement; control?: HTMLElement; field: WorkflowField; nodeId: string } = { wrap, msg, field, nodeId: node.id };
    this.fieldEls.set(field.key, entry);
    const described = (control: HTMLElement) => {
      control.setAttribute('aria-describedby', msgId);
      if (field.required) control.setAttribute('aria-required', 'true');
      entry.control = control;
      return control;
    };

    if (field.kind === 'switch') {
      const row = this.switchRow(node, field.key, field.label, !!this.configValue(node, field.key, field.default ?? false), ro);
      described(row.querySelector<HTMLElement>('.ewf-switch')!);
      wrap.append(row, msg);
      return wrap;
    }
    if (field.kind === 'custom') {
      const labelId = `${this.prefix}-label-${field.key}`;
      const container = h('div', { class: 'ewf-custom', 'data-field': field.key });
      wrap.append(h('div', { class: 'ewf-field' }, h('span', { id: labelId, text: field.label }), container), msg);
      try {
        const cleanup = field.render({
          ...this.fieldContext(node),
          container,
          value: this.configValue(node, field.key, field.default),
          setValue: (value) => {
            const current = findNode(this.graph, node.id);
            if (current && !this.opts.readOnly) this.setConfig(current, field.key, value);
          },
          readOnly: ro,
          labelId,
          describedById: msgId,
        });
        if (typeof cleanup === 'function') this.fieldCleanups.push(cleanup);
      } catch (error) {
        console.error(error);
      }
      return wrap;
    }
    if (field.kind === 'select') {
      const known = field.options ?? [];
      const value = String(this.configValue(node, field.key, field.default ?? optionValue(known[0] ?? '')) ?? '');
      let options = known;
      let state: 'ready' | 'loading' | 'error' = 'ready';
      let cacheKey = '';
      if (field.loadOptions) {
        cacheKey = this.optionKey(node, field);
        let cached = this.optionCache.get(cacheKey);
        if (!cached) {
          cached = { status: 'loading', options: [] };
          this.optionCache.set(cacheKey, cached);
          const key = cacheKey;
          Promise.resolve()
            .then(() => field.loadOptions!(this.fieldContext(node)))
            .then(
              (loaded) => this.optionCache.set(key, { status: 'ready', options: Array.isArray(loaded) ? loaded : [] }),
              (error: unknown) => {
                console.error(error);
                this.optionCache.set(key, { status: 'error', options: [] });
              },
            )
            .then(() => {
              if (this.destroyed) return;
              // A stored value the answer does not include is now a problem to show.
              this.refreshIssues(true);
              this.refreshField(node.id, field.key);
            });
        }
        state = cached.status;
        const seen = new Set(known.map(optionValue));
        options = [...known, ...cached.options.filter((o) => !seen.has(optionValue(o)))];
      }
      // The stored value stays visible while the options load, or when they no longer include it.
      if (value && !options.some((o) => optionValue(o) === value)) options = [value, ...options];
      if (!options.length) options = [{ value: '', label: state === 'loading' ? this.labels.loadingOptions : '—' }];
      const select = h(
        'select',
        { class: 'ewf-control', disabled: ro, 'aria-busy': state === 'loading' ? 'true' : undefined },
        ...options.map((o) => h('option', { value: optionValue(o), text: optionLabel(o) })),
      );
      select.value = value;
      select.addEventListener('change', () => this.setConfig(node, field.key, select.value));
      wrap.append(h('label', { class: 'ewf-field' }, field.label, h('span', { class: 'ewf-select' }, select, icon('chevron'))));
      described(select);
      if (state !== 'ready') {
        const status = h('span', { class: `ewf-field-status${state === 'error' ? ' is-failed' : ''}`, role: 'status' });
        status.append(state === 'loading' ? this.labels.loadingOptions : this.labels.optionsFailed);
        if (state === 'error') {
          status.append(
            ' ',
            h('button', {
              type: 'button',
              class: 'ewf-link',
              text: this.labels.retry,
              onclick: () => {
                this.optionCache.delete(cacheKey);
                this.refreshField(node.id, field.key);
              },
            }),
          );
        }
        wrap.append(status);
      }
      wrap.append(msg);
      return wrap;
    }
    if (field.kind === 'reference') {
      const value = this.configValue(node, field.key, field.default ?? '') as string;
      const button: HTMLButtonElement = h(
        'button',
        {
          type: 'button',
          class: 'ewf-control ewf-ref',
          disabled: ro,
          'aria-haspopup': 'menu',
          'data-field': field.key,
          onclick: () =>
            this.openMenu(button, (menu) => {
              const sources = ancestors(this.graph, node.id).filter((n) => this.typeOf(n)?.outputs?.length);
              if (!sources.length) menu.append(h('div', { class: 'ewf-menu-title', text: this.labels.noUpstream }));
              for (const src of sources) {
                menu.append(h('div', { class: 'ewf-menu-title', role: 'presentation', text: this.titleOf(src) }));
                for (const o of this.typeOf(src)!.outputs!) {
                  menu.append(
                    this.menuItem([h('span', { class: 'ewf-mono', text: o.name }), h('span', { class: 'ewf-menu-aside', text: o.type })], () => {
                      this.setConfig(node, field.key, o.name);
                      this.focusAfterRender = `[data-field="${field.key}"]`;
                      this.renderInspector();
                    }),
                  );
                }
              }
            }),
        },
        value ? h('span', { class: 'ewf-chip', text: value }) : h('span', { class: 'ewf-placeholder', text: field.placeholder ?? '—' }),
      );
      wrap.append(h('label', { class: 'ewf-field' }, field.label, described(button)), msg);
      return wrap;
    }
    const input =
      field.kind === 'textarea'
        ? h('textarea', { class: 'ewf-control', placeholder: field.placeholder, readonly: ro })
        : h('input', {
          class: 'ewf-control',
          type: field.kind === 'number' ? 'number' : 'text',
          placeholder: field.kind === 'text' ? field.placeholder : undefined,
          min: field.kind === 'number' ? field.min : undefined,
          max: field.kind === 'number' ? field.max : undefined,
          step: field.kind === 'number' ? field.step : undefined,
          readonly: ro,
        });
    input.value = String(this.configValue(node, field.key, field.default ?? '') ?? '');
    input.addEventListener('input', () => {
      const v = field.kind === 'number' ? (input.value === '' ? undefined : Number(input.value)) : input.value;
      this.setConfig(node, field.key, v);
    });
    if ((field.kind === 'text' || field.kind === 'textarea') && this.takesExpressions(field) && !ro) this.attachExpressions(input, node);
    wrap.append(h('label', { class: 'ewf-field' }, field.label, described(input)), msg);
    return wrap;
  }

  private switchRow(node: WorkflowNode | null, key: string, label: string, on: boolean, ro: boolean, set?: (v: boolean) => void): HTMLElement {
    const labelId = uid('sw');
    const sw = h('button', {
      type: 'button',
      class: 'ewf-switch',
      role: 'switch',
      'aria-checked': String(on),
      'aria-labelledby': labelId,
      disabled: ro,
    });
    sw.addEventListener('click', () => {
      const next = sw.getAttribute('aria-checked') !== 'true';
      sw.setAttribute('aria-checked', String(next));
      if (set) set(next);
      else if (node) this.setConfig(node, key, next);
    });
    return h('div', { class: 'ewf-switch-row' }, h('span', { id: labelId, text: label }), sw);
  }

  private buildEdgeInspector(box: HTMLElement, edge: WorkflowEdge): void {
    const from = findNode(this.graph, edge.from);
    const to = findNode(this.graph, edge.to);
    const ro = !!this.opts.readOnly;
    box.append(
      this.inspectorHead(
        h('span', { class: 'ewf-tile', 'data-tone': 'gray' }, icon('link')),
        h('span', { class: 'ewf-insp-title', text: this.labels.connection }),
        `${from ? this.titleOf(from) : ''} → ${to ? this.titleOf(to) : ''}`,
      ),
    );
    const label = h('input', { class: 'ewf-control', value: edge.label ?? '', readonly: ro });
    label.addEventListener('input', () => {
      edge.label = label.value || undefined;
      if (!edge.label) delete edge.label;
      this.renderEdges();
      this.edit('update', [edge.id]);
    });
    const tones: Array<[WorkflowEdgeTone, string]> = [
      ['neutral', this.labels.styleDefault],
      ['success', this.labels.styleSuccess],
      ['danger', this.labels.styleDanger],
    ];
    const tone = h('select', { class: 'ewf-control', disabled: ro }, ...tones.map(([v, l]) => h('option', { value: v, text: l })));
    tone.value = edge.tone ?? 'neutral';
    tone.addEventListener('change', () => {
      edge.tone = tone.value as WorkflowEdgeTone;
      if (edge.tone === 'neutral') delete edge.tone;
      this.renderEdges();
      this.edit('update', [edge.id]);
    });
    box.append(
      h(
        'div',
        { class: 'ewf-insp-body' },
        h('label', { class: 'ewf-field' }, this.labels.label, label),
        h('label', { class: 'ewf-field' }, this.labels.style, h('span', { class: 'ewf-select' }, tone, icon('chevron'))),
        this.switchRow(null, 'dashed', this.labels.dashed, !!edge.dashed, ro, (v) => {
          edge.dashed = v || undefined;
          if (!v) delete edge.dashed;
          this.renderEdges();
          this.edit('update', [edge.id]);
        }),
      ),
    );
    if (!ro) {
      const add: HTMLButtonElement = h(
        'button',
        { type: 'button', class: 'ewf-btn ewf-btn--outline ewf-test', 'aria-haspopup': 'menu', onclick: () => this.openStepPicker(add, (t) => this.insertOnEdge(edge.id, t)) },
        icon('plus'),
        this.labels.addStep,
      );
      box.append(
        h(
          'div',
          { class: 'ewf-insp-foot' },
          add,
          h('button', { type: 'button', class: 'ewf-btn ewf-btn--outline ewf-btn--danger', text: this.labels.removeConnection, onclick: () => this.disconnect(edge.id) }),
        ),
      );
    }
  }

  // ---------------------------------------------------------------- run panel

  /** Brings the selected run step into view, once the canvas has its size. */
  private revealRunSelection(): void {
    if (this.mode !== 'run' || typeof requestAnimationFrame === 'undefined') return;
    requestAnimationFrame(() => {
      if (!this.destroyed && this.mode === 'run' && this.runSelection) this.scrollIntoView(this.runSelection);
    });
  }

  private selectRunStep(id: string | null): void {
    if (this.runSelection === id) return;
    this.runSelection = id;
    this.renderNodes();
    this.renderRunPanel();
    if (id) this.scrollIntoView(id);
    if (this.el.runFrom) this.el.runFrom.disabled = !id;
    this.emit('select', { id, kind: id ? 'node' : null, ids: id ? [id] : [] });
  }

  private renderRunPanel(): void {
    const panel = this.el.run;
    if (!panel) return;
    panel.replaceChildren();
    const run = this.opts.run;
    if (!run) {
      panel.append(h('div', { class: 'ewf-run-empty', text: this.labels.noRun }));
      return;
    }
    const total = this.runTotal();
    const tabs: Array<['steps' | 'data' | 'logs', string]> = [
      ['steps', this.labels.steps],
      ['data', this.labels.data],
      ['logs', this.labels.logs],
    ];
    const tablist = h('div', { class: 'ewf-run-tabs', role: 'tablist' });
    for (const [key, label] of tabs) {
      const selected = this.runTab === key;
      tablist.append(
        h('button', {
          type: 'button',
          role: 'tab',
          class: 'ewf-run-tab',
          'aria-selected': String(selected),
          tabindex: selected ? '0' : '-1',
          text: label,
          onclick: () => {
            this.runTab = key;
            this.renderRunPanel();
            panel.querySelector<HTMLElement>('.ewf-run-tab[aria-selected="true"]')?.focus();
          },
        }),
      );
    }
    tablist.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      const i = tabs.findIndex(([k]) => k === this.runTab);
      this.runTab = tabs[(i + (ev.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length][0];
      this.renderRunPanel();
      panel.querySelector<HTMLElement>('.ewf-run-tab[aria-selected="true"]')?.focus();
    });
    const steps = h(
      'div',
      { class: 'ewf-run-steps' },
      h(
        'div',
        { class: 'ewf-run-head' },
        tablist,
        h('div', { class: 'ewf-spacer' }),
        h('span', { class: 'ewf-run-scale', text: `0 s ··· ${(total / 1000).toFixed(1)} s` }),
      ),
    );
    const selectedNode = findNode(this.graph, this.runSelection);
    const selectedStep = this.runSelection ? this.stepOf(this.runSelection) : undefined;
    if (this.runTab === 'steps') steps.append(this.buildRunTable(run, total));
    else if (this.runTab === 'data') {
      const data = selectedStep?.output?.data;
      steps.append(
        data === undefined
          ? h('div', { class: 'ewf-run-empty', text: this.labels.noOutput })
          : h('pre', { class: 'ewf-run-pre', text: JSON.stringify(data, null, 2) }),
      );
    } else {
      const lines: string[] = [];
      for (const n of this.runOrder()) for (const line of this.stepOf(n.id)?.logs ?? []) lines.push(`${this.titleOf(n)}: ${line}`);
      steps.append(lines.length ? h('pre', { class: 'ewf-run-pre', text: lines.join('\n') }) : h('div', { class: 'ewf-run-empty', text: this.labels.noLogs }));
    }

    const out = h('div', { class: 'ewf-run-output', 'aria-live': 'polite' });
    if (selectedNode) {
      const head = h('div', { class: 'ewf-run-output-head' }, h('span', { text: `${this.titleOf(selectedNode)} · ${this.labels.output.toLowerCase()}` }));
      if (selectedStep?.output?.action) {
        head.append(
          h('button', {
            type: 'button',
            class: 'ewf-btn ewf-btn--outline',
            text: selectedStep.output.action,
            onclick: () => this.action('output-action', { nodeId: selectedNode.id }),
          }),
        );
      }
      out.append(head);
      const items = selectedStep?.output?.items ?? [];
      if (items.length) {
        out.append(
          h(
            'div',
            { class: 'ewf-issues' },
            ...items.map((item) =>
              h(
                'div',
                { class: 'ewf-issue' },
                h('span', { class: 'ewf-issue-title', text: item.title }),
                item.detail ? h('span', { class: 'ewf-issue-detail', text: item.detail }) : null,
              ),
            ),
          ),
        );
      }
      if (selectedStep?.output?.note) out.append(h('span', { class: 'ewf-run-note', text: selectedStep.output.note }));
      if (!items.length && !selectedStep?.output?.note) out.append(h('span', { class: 'ewf-run-note', text: this.labels.noOutput }));
    }
    panel.append(steps, out);
  }

  private buildRunTable(run: WorkflowRun, total: number): HTMLElement {
    const table = h('div', { class: 'ewf-table', role: 'table', 'aria-label': `${this.labels.steps}${run.label ? `: ${run.label}` : ''}` });
    table.append(
      h(
        'div',
        { class: 'ewf-tr ewf-tr--head', role: 'row' },
        h('span', { class: 'ewf-td-step', role: 'columnheader', text: this.labels.stepColumn }),
        h('span', { class: 'ewf-td-status', role: 'columnheader', text: this.labels.statusColumn }),
        h('span', { class: 'ewf-td-time', role: 'columnheader', text: this.labels.timeColumn }),
        h('span', { class: 'ewf-td-bar', role: 'columnheader', text: this.labels.timelineColumn }),
      ),
    );
    for (const node of this.runOrder()) {
      const step = this.stepOf(node.id);
      const status = step?.status ?? 'skipped';
      const selected = this.runSelection === node.id;
      const bar = h('span', { class: 'ewf-td-bar', role: 'cell' });
      if (step?.startedAt !== undefined && step.duration !== undefined && total > 0) {
        const b = h('span', { class: `ewf-bar is-${status}` });
        b.style.left = `${(step.startedAt / total) * 100}%`;
        b.style.width = `${(step.duration / total) * 100}%`;
        bar.append(b);
      }
      table.append(
        h(
          'div',
          { class: `ewf-tr is-${status}${selected ? ' is-selected' : ''}`, role: 'row', 'aria-selected': String(selected) },
          h(
            'span',
            { class: 'ewf-td-step', role: 'cell' },
            h('button', { type: 'button', class: 'ewf-row-btn', text: this.titleOf(node), onclick: () => this.selectRunStep(node.id) }),
          ),
          h('span', { class: `ewf-td-status is-${status}`, role: 'cell', text: this.statusText(step) }),
          h('span', { class: 'ewf-td-time', role: 'cell', text: step?.duration !== undefined ? formatDuration(step.duration) : '—' }),
          bar,
        ),
      );
    }
    return table;
  }
}

/** Options often arrive as fresh objects on every render (React): compare what they hold. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function optionValue(o: string | { value: string }): string {
  return typeof o === 'string' ? o : o.value;
}

function optionLabel(o: string | { label: string }): string {
  return typeof o === 'string' ? o : o.label;
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** An 8px-long, 8px-wide head whose tip is the route's last point. */
export function arrowHead(points: Point[]): string {
  const tip = points[points.length - 1];
  const prev = points[points.length - 2] ?? tip;
  const len = Math.hypot(tip.x - prev.x, tip.y - prev.y) || 1;
  const ux = (tip.x - prev.x) / len;
  const uy = (tip.y - prev.y) / len;
  const bx = tip.x - ux * 8;
  const by = tip.y - uy * 8;
  const r = (n: number) => Math.round(n * 100) / 100;
  return `M ${r(tip.x)} ${r(tip.y)} L ${r(bx - uy * 4)} ${r(by + ux * 4)} L ${r(bx + uy * 4)} ${r(by - ux * 4)} Z`;
}
