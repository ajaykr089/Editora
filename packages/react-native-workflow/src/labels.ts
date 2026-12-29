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

  oneStep: string;
  group: string;
  /** "Group: {title}" */
  groupIs: string;
  ungroup: string;
  leaveGroup: string;
  fold: string;
  unfold: string;
  rename: string;
  groupName: string;
  selectSteps: string;
  /** "Grouped: {count}" */
  grouped: string;
  chooseStep: string;

  back: string;
  stepName: string;
  outputs: string;
  /** "{field}: less", for the button beside a number. */
  less: string;
  more: string;
  loadingOptions: string;
  optionsFailed: string;
  retry: string;
  searchOptions: string;
  noOptions: string;
  cannotShow: string;
  turnedOffHint: string;
  whenFails: string;
  retries: string;
  retryDelay: string;
  thenLabel: string;
  thenStop: string;
  thenContinue: string;
  thenBranch: string;
  insertValue: string;
  /** Under a field that takes `{{ values }}`. */
  expressionHint: string;
  valueSuggestions: string;
  /** "{count} values", said when they appear. */
  suggestionCount: string;
  moreSuggestions: string;
  noUpstream: string;

  noTrigger: string;
  unreachable: string;
  conditionLines: string;
  needsErrorLine: string;
  required: string;
  belowMin: string;
  aboveMax: string;
  notAnOption: string;
  unknownValue: string;

  // Runs.
  /** "{count} ms" */
  milliseconds: string;
  seconds: string;
  minutes: string;
  hours: string;
  days: string;
  ran: string;
  needsAttention: string;
  failed: string;
  running: string;
  skipped: string;
  pending: string;
  waiting: string;
  noRun: string;
  runNow: string;
  runAgain: string;
  runFrom: string;
  cancelRun: string;
  editWorkflow: string;
  details: string;
  steps: string;
  logs: string;
  runs: string;
  follow: string;
  /** On the button that opens the step that waits. */
  answer: string;
  /** Lets a step that waits go on, when its lines have no names. */
  goOn: string;
  /** "Started after {time}" */
  startedAfter: string;
  /** "Took {time}" */
  took: string;
  output: string;
  data: string;
  noOutput: string;
  noLogs: string;
  /** "{count} more characters" */
  moreData: string;
  /** "Delete {run}" */
  deleteRun: string;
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

  oneStep: '1 step',
  group: 'Group',
  groupIs: 'Group: {title}',
  ungroup: 'Ungroup',
  leaveGroup: 'Take out of group',
  fold: 'Fold group',
  unfold: 'Open group',
  rename: 'Rename',
  groupName: 'Name of the group',
  selectSteps: 'Select steps',
  grouped: 'Grouped: {count}',
  chooseStep: 'Choose a step to see its settings.',
  back: 'Back',
  stepName: 'Step name',
  outputs: 'Outputs',
  less: '{field}: less',
  more: '{field}: more',
  loadingOptions: 'Loading options…',
  optionsFailed: 'The options did not load.',
  retry: 'Try again',
  searchOptions: 'Search',
  noOptions: 'Nothing to choose from.',
  cannotShow: 'This setting cannot be shown here.',
  turnedOffHint: 'This step is turned off: runs pass over it and its settings are not checked.',
  whenFails: 'When this step fails',
  retries: 'Retries',
  retryDelay: 'Seconds between tries',
  thenLabel: 'Then',
  thenStop: 'Stop the workflow',
  thenContinue: 'Carry on with the next step',
  thenBranch: 'Follow the error line',
  insertValue: 'Insert a value',
  expressionHint: 'Type {{ to use a value from an earlier step',
  valueSuggestions: 'Values from earlier steps',
  suggestionCount: '{count} values',
  moreSuggestions: '{count} more: keep typing to narrow the list',
  noUpstream: 'No earlier step shares values yet.',

  noTrigger: 'Add a trigger to start the workflow',
  unreachable: 'Not connected to a trigger',
  conditionLines: 'Needs a line for each answer',
  needsErrorLine: 'Add a line for when this step fails',
  required: '{field} is required',
  belowMin: '{field} must be at least {min}',
  aboveMax: '{field} must be at most {max}',
  notAnOption: '{value} is not one of the {field} options',
  unknownValue: '{name} is not a value an earlier step makes',

  milliseconds: '{count} ms',
  seconds: '{count} s',
  minutes: '{count} min',
  hours: '{count} h',
  days: '{count} d',
  ran: 'Ran',
  needsAttention: 'Needs attention',
  failed: 'Failed',
  running: 'Running',
  skipped: 'Skipped',
  pending: 'Pending',
  waiting: 'Waiting',
  noRun: 'Not run yet',
  runNow: 'Run',
  runAgain: 'Run again',
  runFrom: 'Run from this step',
  cancelRun: 'Cancel run',
  editWorkflow: 'Edit workflow',
  details: 'Details',
  steps: 'Steps',
  logs: 'Logs',
  runs: 'Runs',
  follow: 'Follow',
  answer: 'Answer',
  goOn: 'Go on',
  startedAfter: 'Started after {time}',
  took: 'Took {time}',
  output: 'Output',
  data: 'Data',
  noOutput: 'This step produced no output.',
  noLogs: 'No log lines.',
  moreData: '{count} more characters',
  deleteRun: 'Delete {run}',
};
export const fill = (text: string, values: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (all, name) => (name in values ? String(values[name]) : all));
