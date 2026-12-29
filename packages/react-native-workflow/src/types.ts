import type { ComponentType } from 'react';
import type { WorkflowTheme } from './theme';

/**
 * The format of `@editora/workflow`, name by name: a test compares the two. What a phone does not draw stays in the data
 * untouched.
 */
export type WorkflowTone = 'amber' | 'blue' | 'purple' | 'green' | 'red' | 'gray';
export type WorkflowIconName =
  | 'bolt' | 'calendar' | 'link' | 'sparkles' | 'accessibility' | 'pen' | 'branch' | 'approval' | 'clock'
  | 'upload' | 'mail' | 'file' | 'undo' | 'user' | 'database' | 'code' | 'filter' | 'globe';
/** A name, or the inside of a 24 x 24 stroke icon. */
export type WorkflowIcon = WorkflowIconName | { svg: string };

export interface WorkflowErrorHandling {
  /** Tries again this many times before giving up. */
  retries?: number;
  /** Seconds between tries. */
  retryDelay?: number;
  /** After the last try: stop the workflow (default), go on with the next step, or follow the step's error line. */
  then?: 'stop' | 'continue' | 'branch';
}
export interface WorkflowNode {
  id: string;
  /** A `WorkflowStepType.type`. An unknown type is drawn too, as a gray step. */
  type: string;
  /** The title; that of the step type when left out. */
  label?: string;
  /** The second line; that of the step type when left out. */
  description?: string;
  /** Top-left corner on the canvas, in points at 100% zoom. Never mirrored. */
  x: number;
  y: number;
  width?: number;
  height?: number;
  tone?: WorkflowTone;
  icon?: WorkflowIcon;
  config?: Record<string, unknown>;
  /** Turned off: drawn faded, its settings are not checked, and a run passes over it. */
  disabled?: boolean;
  onError?: WorkflowErrorHandling;
}
export interface WorkflowEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  tone?: 'neutral' | 'success' | 'danger';
  dashed?: boolean;
  /** Taken when the step it leaves fails. */
  onError?: boolean;
}
export interface WorkflowNote {
  id: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  text: string;
  /**
   * A group: a frame around these steps, with `text` as its title. It is kept as a note, for the web builder keeps notes
   * with all that is in them, and shows this one at the same place. A step is in one group at most.
   */
  steps?: string[];
  /** The group is drawn as one card, and what is in it is hidden. */
  folded?: boolean;
  /** The color of a group. */
  tone?: WorkflowTone;
}
export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  notes?: WorkflowNote[];
}
export interface WorkflowChange {
  kind: 'add' | 'remove' | 'move' | 'connect' | 'disconnect' | 'update' | 'layout' | 'undo' | 'redo';
  /** The steps, lines or notes it is about. */
  ids: string[];
}

// Step types.

export interface WorkflowFieldContext {
  node: WorkflowNode;
  config: Record<string, unknown>;
  graph: WorkflowGraph;
}
export interface WorkflowFieldOption {
  value: string;
  label: string;
}
interface FieldBase {
  /** Key in the step's `config`. */
  key: string;
  label: string;
  help?: string;
  /** An empty value is a problem. */
  required?: boolean;
  /** Your own check: a message, or nothing when the value is fine. */
  validate?: (value: unknown, context: WorkflowFieldContext) => string | null | undefined | void;
}
/** What draws a setting of your own gets. The name of the setting and what is wrong with it are drawn around it. */
export interface WorkflowFieldProps extends WorkflowFieldContext {
  field: Exclude<WorkflowField, { kind: 'switches' }>;
  value: any;
  /** Keeps a value in `config`; can be undone. `undefined` takes it out. */
  setValue: (value: unknown) => void;
  readOnly: boolean;
  /** For `accessibilityLabel`. */
  label: string;
  problem?: string;
  help?: string;
  theme: WorkflowTheme;
}
/** The settings of a step. */
export type WorkflowField =
  | (FieldBase & {
      kind: 'select';
      options?: Array<string | WorkflowFieldOption>;
      loadOptions?: (context: WorkflowFieldContext) => Promise<Array<string | WorkflowFieldOption>>;
      dependsOn?: string[];
      default?: string;
    })
  | (FieldBase & { kind: 'text'; placeholder?: string; default?: string; expressions?: boolean })
  | (FieldBase & { kind: 'textarea'; placeholder?: string; default?: string; expressions?: boolean })
  | (FieldBase & { kind: 'number'; min?: number; max?: number; step?: number; default?: number })
  | (FieldBase & { kind: 'switch'; default?: boolean })
  | (FieldBase & { kind: 'reference'; default?: string; placeholder?: string })
  | (FieldBase & {
      kind: 'custom';
      default?: unknown;
      /** Your own component for it. */
      component?: ComponentType<WorkflowFieldProps>;
    })
  | { kind: 'switches'; label: string; items: Array<{ key: string; label: string; default?: boolean }> };

type Found = string | { key?: string; message: string };
/** A kind of step that can be added. */
export interface WorkflowStepType {
  type: string;
  label: string;
  /** Its group in the list of steps. */
  group?: string;
  icon?: WorkflowIcon;
  tone?: WorkflowTone;
  /** A `condition` is drawn round, and its lines are named Yes and No. */
  kind?: 'trigger' | 'step' | 'condition';
  description?: string;
  fields?: WorkflowField[];
  outputs?: Array<{ name: string; type: string }>;
  /** Not in the list of steps; still drawn when a workflow has one. */
  hidden?: boolean;
  errorHandling?: boolean;
  /** Checks the whole step. */
  validate?: (context: WorkflowFieldContext) => Found | Found[] | null | undefined | void;
}
export interface WorkflowValue {
  name: string;
  type?: string;
  description?: string;
}
export interface WorkflowIssue {
  /** The step it is about. Left out for the whole workflow. */
  nodeId?: string;
  /** The setting it is about. */
  key?: string;
  message: string;
  /** `error` (default) or `warning`. */
  severity?: 'error' | 'warning';
}

// Runs, as the run view of the web builder and `@editora/workflow/runner` have them.

export type WorkflowStepStatus = 'success' | 'warning' | 'error' | 'running' | 'skipped' | 'pending';
export interface WorkflowRunStep {
  status: WorkflowStepStatus;
  /** When it started, in milliseconds from the start of the run. */
  startedAt?: number;
  /** How long it took, in milliseconds. */
  duration?: number;
  /** A short result, for the card: "Score 72". */
  summary?: string;
  /** How it went, in place of "Ran", "Failed" and the like. */
  statusLabel?: string;
  output?: {
    items?: Array<{ title: string; detail?: string }>;
    note?: string;
    /** The name of a button above the items; pressing it calls `onOutputAction`. */
    action?: string;
    /** Anything else the step made. */
    data?: unknown;
  };
  logs?: string[];
}
export type WorkflowRunTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';
export interface WorkflowRun {
  id: string;
  /** "Run #482" */
  label?: string;
  status?: { label: string; tone?: WorkflowRunTone };
  /** Shown after the status: "Today 14:02 · by Priya N." */
  meta?: string;
  /** All of it, in milliseconds; to the end of the last step when left out. */
  duration?: number;
  /** By the id of the step. A step that is not here was skipped. */
  steps: Record<string, WorkflowRunStep>;
  /** By the id of the line: whether the run went along it. The runner fills it in. A line that is not here was taken when both its ends ran. */
  edges?: Record<string, 'taken' | 'dead'>;
}

/** What is selected: several steps, one line or one note. */
export interface WorkflowSelection {
  kind: 'step' | 'line' | 'note';
  ids: string[];
}
/** `low`: too small to read, so a card without text will do. */
export type WorkflowDetail = 'full' | 'low';
