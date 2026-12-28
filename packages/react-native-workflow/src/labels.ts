export interface WorkflowLabels {
  /** "{step}, leads to {steps}" */
  leadsTo: string;
  /** Between the steps of a list. */
  and: string;
  connect: string;
  connectHere: string;
  /** "Connecting from {step}. Choose the step to connect to." */
  connecting: string;
  connected: string;
  notAllowed: string;
  moveUp: string;
  moveDown: string;
  moveLeft: string;
  moveRight: string;
  /** "Go to {step}" */
  goTo: string;
  /** "Go back to {step}" */
  goBackTo: string;
  /** "Remove the line to {step}" */
  removeLineTo: string;
  yes: string;
  no: string;
  onError: string;
  turnedOff: string;
  /** "Note: {text}" */
  noteIs: string;
  emptyNote: string;

  addStep: string;
  addAfter: string;
  addToLine: string;
  addNote: string;
  editNote: string;
  undo: string;
  redo: string;
  select: string;
  done: string;
  selectAll: string;
  copy: string;
  paste: string;
  duplicate: string;
  delete: string;
  turnOff: string;
  turnOn: string;
  settings: string;
  tidy: string;
  fit: string;
  search: string;
  noStepsMatch: string;
  noSteps: string;
  close: string;
  tools: string;
  problems: string;
  oneProblem: string;
  /** "{count} problems" */
  someProblems: string;
  /** "{count} steps selected" */
  stepsSelected: string;
  /** "{count} steps" */
  someSteps: string;
  /** "Added: {step}" */
  added: string;
  /** "Deleted: {step}" */
  deleted: string;
  line: string;
  note: string;

  noTrigger: string;
  unreachable: string;
  conditionLines: string;
  needsErrorLine: string;
  required: string;
  belowMin: string;
  aboveMax: string;
  notAnOption: string;
  unknownValue: string;
}
export const LABELS: WorkflowLabels = {
  leadsTo: '{step}, leads to {steps}',
  and: ', ',
  connect: 'Connect from here',
  connectHere: 'Connect to this step',
  connecting: 'Connecting from {step}. Choose the step to connect to.',
  connected: 'Connected',
  notAllowed: 'These steps cannot be connected',
  moveUp: 'Move up',
  moveDown: 'Move down',
  moveLeft: 'Move left',
  moveRight: 'Move right',
  goTo: 'Go to {step}',
  goBackTo: 'Go back to {step}',
  removeLineTo: 'Remove the line to {step}',
  yes: 'Yes',
  no: 'No',
  onError: 'On error',
  turnedOff: 'Turned off',
  noteIs: 'Note: {text}',
  emptyNote: 'Empty note',

  addStep: 'Add step',
  addAfter: 'Add after',
  addToLine: 'Add a step here',
  addNote: 'Add a note',
  editNote: 'Edit note',
  undo: 'Undo',
  redo: 'Redo',
  select: 'Select',
  done: 'Done',
  selectAll: 'Select all',
  copy: 'Copy',
  paste: 'Paste',
  duplicate: 'Duplicate',
  delete: 'Delete',
  turnOff: 'Turn off',
  turnOn: 'Turn on',
  settings: 'Settings',
  tidy: 'Tidy up',
  fit: 'Show all',
  search: 'Search steps',
  noStepsMatch: 'No steps match.',
  noSteps: 'No steps yet',
  close: 'Close',
  tools: 'Workflow tools',
  problems: 'Problems',
  oneProblem: '1 problem',
  someProblems: '{count} problems',
  stepsSelected: '{count} steps selected',
  someSteps: '{count} steps',
  added: 'Added: {step}',
  deleted: 'Deleted: {step}',
  line: 'Line',
  note: 'Note',

  noTrigger: 'Add a trigger to start the workflow',
  unreachable: 'Not connected to a trigger',
  conditionLines: 'Needs a line for each answer',
  needsErrorLine: 'Add a line for when this step fails',
  required: '{field} is required',
  belowMin: '{field} must be at least {min}',
  aboveMax: '{field} must be at most {max}',
  notAnOption: '{value} is not one of the {field} options',
  unknownValue: '{name} is not a value an earlier step makes',
};
export const fill = (text: string, values: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (all, name) => (name in values ? String(values[name]) : all));
