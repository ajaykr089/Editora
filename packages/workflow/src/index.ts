import { WorkflowBuilder } from './builder';
import { defineWorkflowElement } from './element';
import type { WorkflowBuilderOptions } from './types';

export { WorkflowBuilder, DEFAULT_LABELS, formatDuration } from './builder';
export type { WorkflowEventMap } from './builder';
export { EditoraWorkflowElement, defineWorkflowElement } from './element';
export { editorialStepTypes, httpRequestStepType } from './presets';
export { routeEdge, tidyLayout } from './geometry';
export { expressionNames, WORKFLOW_EXPRESSION } from './model';
export { WORKFLOW_ICON_NAMES } from './icons';
export type * from './types';

/** Creates a builder in `host` (a shadow root is attached to it). */
export function createWorkflowBuilder(host: HTMLElement, options?: WorkflowBuilderOptions): WorkflowBuilder {
  return new WorkflowBuilder(host, options);
}

defineWorkflowElement();
