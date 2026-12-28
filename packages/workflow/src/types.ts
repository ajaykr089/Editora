/** Colour family of a step: tints its icon tile and its palette icon. */
export type WorkflowTone = 'amber' | 'blue' | 'purple' | 'green' | 'red' | 'gray';

/** Names of the icons the package draws itself. */
export type WorkflowIconName =
  | 'bolt'
  | 'calendar'
  | 'link'
  | 'sparkles'
  | 'accessibility'
  | 'pen'
  | 'branch'
  | 'approval'
  | 'clock'
  | 'upload'
  | 'mail'
  | 'file'
  | 'undo'
  | 'user'
  | 'database'
  | 'code'
  | 'filter'
  | 'globe';

/**
 * A built-in icon by name, or your own: `{ svg }` is the inner markup of a 24x24 stroke icon (paths, circles), drawn
 * with `currentColor`. It is your code, not user content: never build it from text a user typed.
 */
export type WorkflowIcon = WorkflowIconName | { svg: string };

export interface WorkflowFieldOption {
  value: string;
  label: string;
}

interface FieldBase {
  /** Key in the step's `config`. */
  key: string;
  label: string;
  /** Shown under the field. */
  help?: string;
  /** An empty value is a problem: the step gets a marker and the field says so. */
  required?: boolean;
  /** Your own check: return a message to show under the field, or nothing when the value is fine. */
  validate?: (value: unknown, context: WorkflowFieldContext) => string | null | undefined | void;
}

/** What a field's callbacks get: the step, its settings so far, and the whole workflow. */
export interface WorkflowFieldContext {
  node: WorkflowNode;
  config: Record<string, unknown>;
  graph: WorkflowGraph;
}

/** What a `custom` field's `render` gets, on top of the field context. */
export interface WorkflowCustomFieldContext extends WorkflowFieldContext {
  /** Put your control in here. It is inside the builder's shadow root: page CSS does not reach it. */
  container: HTMLElement;
  /** The stored value, or the field's `default`. */
  value: unknown;
  /** Stores a new value: records undo and sends `change`. */
  setValue: (value: unknown) => void;
  readOnly: boolean;
  /** Id of the field's visible label, for your control's `aria-labelledby`. */
  labelId: string;
  /** Id of the field's message (help or problem), for your control's `aria-describedby`. */
  describedById: string;
}

export type WorkflowField =
  | (FieldBase & {
    kind: 'select';
    /** Options known up front. Shown first when `loadOptions` adds more. */
    options?: Array<string | WorkflowFieldOption>;
    /**
     * Fetches options, for example from your API. Called when the step is opened, and again when a setting named in
     * `dependsOn` changes; answers are kept per step until then.
     */
    loadOptions?: (context: WorkflowFieldContext) => Promise<Array<string | WorkflowFieldOption>>;
    /** Keys of other settings the options depend on, such as a workspace picked above. */
    dependsOn?: string[];
    default?: string;
  })
  /** `expressions`: typing `{{` suggests values earlier steps make, and unknown `{{ names }}` are flagged. */
  | (FieldBase & { kind: 'text'; placeholder?: string; default?: string; expressions?: boolean })
  | (FieldBase & { kind: 'textarea'; placeholder?: string; default?: string; expressions?: boolean })
  | (FieldBase & { kind: 'number'; min?: number; max?: number; step?: number; default?: number })
  | (FieldBase & { kind: 'switch'; default?: boolean })
  /** A value an earlier step produces, picked from their `outputs` (shown as a chip). */
  | (FieldBase & { kind: 'reference'; default?: string; placeholder?: string })
  /** Your own control, such as a code editor or a colour picker. Return a function to clean up, if it needs one. */
  | (FieldBase & { kind: 'custom'; default?: unknown; render: (context: WorkflowCustomFieldContext) => void | (() => void) })
  /** A titled group of on/off switches, each with its own key. */
  | { kind: 'switches'; label: string; items: Array<{ key: string; label: string; default?: boolean }> };

export interface WorkflowOutput {
  /** The name later steps refer to, such as `review.score`. */
  name: string;
  /** A short type hint shown beside it: number, list, html… */
  type: string;
}

/** A kind of step people can add from the palette. */
export interface WorkflowStepType {
  type: string;
  label: string;
  /** Palette group (Triggers, Checks…); also the second half of the inspector's "Step 2 · Checks" line. */
  group?: string;
  icon?: WorkflowIcon;
  tone?: WorkflowTone;
  /** `condition` draws the rounded, dashed decision card; its outgoing lines are labelled Yes and No. */
  kind?: 'trigger' | 'step' | 'condition';
  /** Second line of a new step's card. */
  description?: string;
  fields?: WorkflowField[];
  outputs?: WorkflowOutput[];
  /** Kept out of the palette (still drawn when a workflow uses it). */
  hidden?: boolean;
  /** Show "When this step fails" (retries, then stop, carry on or follow an error line). Defaults to the builder's `errorHandling`. */
  errorHandling?: boolean;
  /** Checks the whole step, beyond single fields: return one message or several, or nothing when it is fine. */
  validate?: (
    context: WorkflowFieldContext,
  ) => string | { key?: string; message: string } | Array<string | { key?: string; message: string }> | null | undefined | void;
}

export interface WorkflowNode {
  id: string;
  /** A `WorkflowStepType.type`. An unknown type still draws, as a grey step. */
  type: string;
  /** Card title; the step type's label when left out. */
  label?: string;
  /** Card subtitle; the step type's description when left out. */
  description?: string;
  /** Top-left corner on the canvas, in px at 100 % zoom. */
  x: number;
  y: number;
  width?: number;
  height?: number;
  tone?: WorkflowTone;
  icon?: WorkflowIcon;
  config?: Record<string, unknown>;
  /** A turned-off step: drawn faded, its settings are not checked, and your runner should pass over it. */
  disabled?: boolean;
  /** What happens when the step fails (shown when the step type or the builder has `errorHandling`). */
  onError?: WorkflowErrorHandling;
}

/** A value `{{ }}` can use everywhere: see the `values` option. */
export interface WorkflowValue {
  name: string;
  type?: string;
  /** Shown next to it in the suggestions, instead of the step it comes from. */
  description?: string;
}

export interface WorkflowErrorHandling {
  /** Tries again this many times before giving up. */
  retries?: number;
  /** Seconds between tries. */
  retryDelay?: number;
  /** After the last try: stop the workflow (default), carry on with the next step, or follow the step's error line. */
  then?: 'stop' | 'continue' | 'branch';
}

export type WorkflowEdgeTone = 'neutral' | 'success' | 'danger';

export interface WorkflowEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  tone?: WorkflowEdgeTone;
  /** Drawn dashed, as for a loop back. */
  dashed?: boolean;
  /** Taken when the step it leaves fails (its error line). */
  onError?: boolean;
}

export interface WorkflowNote {
  id: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  text: string;
}

export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  notes?: WorkflowNote[];
}

export type WorkflowStepStatus = 'success' | 'warning' | 'error' | 'running' | 'skipped' | 'pending';

export interface WorkflowRunStep {
  status: WorkflowStepStatus;
  /** When the step started, in ms from the start of the run. */
  startedAt?: number;
  /** How long it took, in ms. */
  duration?: number;
  /** Short result on the card, before the time: "Score 72", "3 issues". */
  summary?: string;
  /** Text of the Status column: "Ran · score 72". Defaults to Ran, Needs attention, Failed, Running, Skipped. */
  statusLabel?: string;
  output?: {
    items?: Array<{ title: string; detail?: string }>;
    note?: string;
    /** Label of a button above the items ("Open in editor"); pressing it sends the `output-action` action. */
    action?: string;
    /** Anything else the step produced: shown in the Data tab. */
    data?: unknown;
  };
  logs?: string[];
}

export type WorkflowRunTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

export interface WorkflowRun {
  id: string;
  /** Shown after the workflow title: "Run #482". */
  label?: string;
  status?: { label: string; tone?: WorkflowRunTone };
  /** Free text after the status: "Today 14:02 · 4.8 s · by Priya N." */
  meta?: string;
  /** Total length in ms; the latest step end when left out. */
  duration?: number;
  /** Keyed by node id. A node with no entry counts as skipped. */
  steps: Record<string, WorkflowRunStep>;
  /**
   * Keyed by edge id: whether the run went along the line. `runWorkflow` fills it in. For a line with no entry, the run
   * view goes by its ends: taken when both ran.
   */
  edges?: Record<string, 'taken' | 'dead'>;
}

/** Something wrong with the workflow, found by the builder's checks or given by you (`issues`). */
export interface WorkflowIssue {
  /** The step it is about. Leave out for the whole workflow ("Add a trigger"). */
  nodeId?: string;
  /** The setting it is about, shown under that field. */
  key?: string;
  message: string;
  /** `error` (default) or `warning`. */
  severity?: 'error' | 'warning';
}

export interface WorkflowHeader {
  /** Links before the title, such as `[{ label: 'Workflows', href: '/workflows' }]`. */
  breadcrumb?: Array<{ label: string; href?: string }>;
  title?: string;
  /** Badge after the title: "Draft · saved 2 min ago". */
  status?: string;
  /** Which buttons to show in edit mode. All three by default. */
  actions?: Array<'versions' | 'test-run' | 'activate'>;
  /** Hide the square logo mark. */
  logo?: boolean;
}

export type WorkflowAction =
  | 'versions'
  | 'test-run'
  | 'activate'
  | 'test-step'
  | 'rerun'
  | 'run-from'
  | 'edit'
  | 'output-action'
  | 'breadcrumb';

export interface WorkflowActionDetail {
  action: WorkflowAction;
  /** The step it is about, when there is one. */
  nodeId?: string | null;
  /** For `breadcrumb`: the index of the link pressed. */
  index?: number;
  /** For `activate` and `test-run`: the problems found, so you can refuse to go on while there are errors. */
  issues?: WorkflowIssue[];
}

export type WorkflowChangeKind =
  | 'add'
  | 'remove'
  | 'move'
  | 'connect'
  | 'disconnect'
  | 'update'
  | 'layout'
  | 'undo'
  | 'redo'
  | 'set';

export interface WorkflowChange {
  kind: WorkflowChangeKind;
  ids?: string[];
}

export type WorkflowMode = 'edit' | 'run';
export type WorkflowTheme = 'light' | 'dark';

export interface WorkflowLabels {
  searchSteps: string;
  paletteHint: string;
  noStepsMatch: string;
  versions: string;
  testRun: string;
  activate: string;
  settings: string;
  input: string;
  output: string;
  testStep: string;
  moreActions: string;
  closeInspector: string;
  outputs: string;
  emptyInspector: string;
  step: string;
  duplicate: string;
  delete: string;
  select: string;
  addNote: string;
  tidy: string;
  undo: string;
  redo: string;
  zoomIn: string;
  zoomOut: string;
  fit: string;
  minimap: string;
  addStep: string;
  addStepBetween: string;
  canvas: string;
  connection: string;
  label: string;
  style: string;
  dashed: string;
  removeConnection: string;
  goesTo: string;
  addConnection: string;
  noUpstream: string;
  inputHint: string;
  pathTaken: string;
  notTaken: string;
  needsAttention: string;
  steps: string;
  data: string;
  logs: string;
  stepColumn: string;
  statusColumn: string;
  timeColumn: string;
  timelineColumn: string;
  runFrom: string;
  rerun: string;
  editWorkflow: string;
  ran: string;
  failed: string;
  running: string;
  skipped: string;
  pending: string;
  noOutput: string;
  noLogs: string;
  yes: string;
  no: string;
  note: string;
  stepName: string;
  styleDefault: string;
  styleSuccess: string;
  styleDanger: string;
  noRun: string;
  deleteNote: string;
  connectFrom: string;
  loadingOptions: string;
  optionsFailed: string;
  retry: string;
  required: string;
  belowMin: string;
  aboveMax: string;
  noTrigger: string;
  unreachable: string;
  conditionLines: string;
  issues: string;
  issueOne: string;
  notAnOption: string;
  issueCount: string;
  workflowIssue: string;
  /** "{count} steps selected" */
  stepsSelected: string;
  /** "{count} steps pasted" */
  stepsPasted: string;
  groupHint: string;
  copy: string;
  cut: string;
  paste: string;
  selectAll: string;
  openSettings: string;
  turnOff: string;
  turnOn: string;
  turnedOff: string;
  /** Shown in the panel of a turned-off step. */
  turnedOffHint: string;
  whenFails: string;
  retries: string;
  retryDelay: string;
  thenLabel: string;
  thenStop: string;
  thenContinue: string;
  thenBranch: string;
  onErrorLine: string;
  needsErrorLine: string;
  /** "Tries {count} more times" */
  retryCount: string;
  /** "Drag to add the line {step} takes when it fails" */
  connectError: string;
  /** Help under a field that takes `{{ values }}`. */
  expressionHint: string;
  /** "{name} is not a value an earlier step makes" */
  unknownValue: string;
  /** Name of the suggestion list. */
  valueSuggestions: string;
  /** "{count} values" (announced when the list opens) */
  suggestionCount: string;
  moreSuggestions: string;
  shortcuts: string;
  close: string;
  moveStep: string;
  nextStep: string;
  selectSeveral: string;
  zoomInOut: string;
  openMenu: string;
  copyPaste: string;
}

export interface WorkflowBuilderOptions {
  value?: WorkflowGraph;
  stepTypes?: WorkflowStepType[];
  mode?: WorkflowMode;
  run?: WorkflowRun | null;
  theme?: WorkflowTheme;
  /** The bar above the builder; `false` leaves it out. */
  header?: WorkflowHeader | false;
  /** Show the step list on the left (edit mode). Default true. */
  palette?: boolean;
  /** Show the settings panel on the right (edit mode). Default true. */
  inspector?: boolean;
  minimap?: boolean;
  /** Nothing can be added, moved or removed. */
  readOnly?: boolean;
  /** Cards snap to this grid when dragged, in px. Default 4. */
  snap?: number;
  /** Size of new cards. Default 224 x 64. */
  nodeSize?: { width: number; height: number };
  /** Step selected at start. */
  selected?: string | null;
  labels?: Partial<WorkflowLabels>;
  /**
   * Check the workflow as it is edited and mark steps with problems. Default true. Built-in checks: a trigger exists,
   * every step can be reached, conditions have a Yes and a No line, required and numeric fields, and your `validate`s.
   */
  validation?: boolean;
  /** Turn on `{{ value }}` suggestions and checks in every text field (a field's own `expressions` wins). Default false. */
  expressions?: boolean;
  /**
   * Values every step can use in `{{ }}`, besides what earlier steps make: your runner's own, such as
   * `{ name: 'workflow.id' }` or `{ name: 'secrets.*' }` (a name ending in `.*` accepts anything under it).
   */
  values?: WorkflowValue[];
  /** Give steps a "When this step fails" section: retries and what happens after. Step types can set their own. Default false. */
  errorHandling?: boolean;
  /** Problems you found yourself, such as your server's answer. Shown with the builder's own. */
  issues?: WorkflowIssue[];
  /** Nonce for the fallback <style> element, where the browser cannot adopt a stylesheet (strict CSP). */
  nonce?: string;
  onChange?: (graph: WorkflowGraph, change: WorkflowChange) => void;
  onSelect?: (id: string | null) => void;
  onAction?: (detail: WorkflowActionDetail) => void;
  /** The problems found, each time they change. */
  onIssues?: (issues: WorkflowIssue[]) => void;
}
