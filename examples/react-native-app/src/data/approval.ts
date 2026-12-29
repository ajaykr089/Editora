import { createWorkflowRuns, type WorkflowGraph, type WorkflowStepType } from '@editora/react-native-workflow';
import * as runner from '@editora/workflow/runner';
import Storage from 'expo-sqlite/kv-store';
import type { Job } from './jobs';
import { nameOf } from './people';
import { keep, useKept } from './storage';

/** What can happen after a report is sent. The office puts it together. */
export const STEPS: WorkflowStepType[] = [
  {
    type: 'sent', label: 'Report sent', kind: 'trigger', icon: 'bolt', tone: 'amber', group: 'Start',
    outputs: [{ name: 'job.title', type: 'text' }, { name: 'job.customer', type: 'text' }, { name: 'job.person', type: 'text' }, { name: 'job.hours', type: 'number' }],
  },
  {
    type: 'long', label: 'Long job?', kind: 'condition', icon: 'clock', tone: 'purple', group: 'Decide', description: 'Longer than some hours',
    fields: [{ kind: 'number', key: 'hours', label: 'Longer than, in hours', min: 0, max: 24, step: 0.5, default: 2 }],
  },
  { type: 'approve', label: 'Office approves', icon: 'approval', tone: 'blue', group: 'Decide', description: 'Waits for somebody' },
  {
    type: 'mail', label: 'Mail to the customer', icon: 'mail', tone: 'green', group: 'Do',
    fields: [{ kind: 'text', key: 'subject', label: 'Subject', required: true, expressions: true, default: 'Your report: {{ job.title }}' }],
  },
  {
    type: 'task', label: 'Task for the crew', icon: 'user', tone: 'amber', group: 'Do',
    fields: [{ kind: 'text', key: 'text', label: 'What to do', required: true, expressions: true, default: 'Please look at {{ job.title }} again' }],
  },
  { type: 'file', label: 'File it', icon: 'database', tone: 'blue', group: 'Do' },
];

const SAMPLE: WorkflowGraph = {
  nodes: [
    { id: 'sent', type: 'sent', x: 140, y: 0 },
    { id: 'long', type: 'long', x: 140, y: 130, config: { hours: 1 } },
    { id: 'approve', type: 'approve', x: 0, y: 270 },
    { id: 'task', type: 'task', x: -140, y: 410, config: { text: 'Please look at {{ job.title }} again' } },
    { id: 'mail', type: 'mail', x: 140, y: 410, config: { subject: 'Your report: {{ job.title }}' } },
    { id: 'file', type: 'file', x: 140, y: 540 },
  ],
  edges: [
    { id: 'e1', from: 'sent', to: 'long' },
    { id: 'e2', from: 'long', to: 'approve', label: 'Yes' },
    { id: 'e3', from: 'long', to: 'mail', label: 'No' },
    // The first one is the main button.
    { id: 'e4', from: 'approve', to: 'mail', label: 'Approve', tone: 'success' },
    { id: 'e5', from: 'approve', to: 'task', label: 'Send back', tone: 'danger' },
    { id: 'e6', from: 'mail', to: 'file' },
  ],
};

const isGraph = (stored: unknown): stored is WorkflowGraph => Array.isArray((stored as WorkflowGraph | null)?.nodes) && Array.isArray((stored as WorkflowGraph).edges);
export const approval = keep<WorkflowGraph>('approval', (stored) => (isGraph(stored) ? stored : SAMPLE));
export const useApproval = () => useKept(approval);

/** Runs on this phone, also when the app was closed while a step waits. The steps only say what they would do. */
export const runs = createWorkflowRuns({
  runner,
  stepTypes: STEPS,
  storage: Storage,
  storageKey: 'approval-runs',
  steps: {
    sent: () => undefined,
    long: ({ config, value }) => {
      const long = Number(value('job.hours')) > Number(config.hours);
      return { branch: long, summary: `${value('job.hours')} hours: ${long ? 'long' : 'short'}` };
    },
    approve: () => ({ wait: true }),
    mail: async ({ config, value, sleep, log }) => {
      await sleep(900);
      log('This example sends no mail.');
      return { summary: `Sample, to ${value('job.customer')}: ${config.subject}` };
    },
    task: async ({ config, value, sleep }) => {
      await sleep(400);
      return { summary: `Sample, for ${value('job.person')}: ${config.text}` };
    },
    file: async ({ sleep }) => {
      await sleep(400);
      return { summary: 'Filed' };
    },
  },
  onError: (error) => console.warn('The runs', error),
});

export function reportArrived(job: Job) {
  runs.start(approval.get(), {
    label: `${job.id}, ${job.title}`,
    values: { 'job.title': job.title, 'job.customer': job.customer, 'job.person': job.person ? nameOf(job.person) : 'nobody', 'job.hours': job.hours },
  });
}

export function resetApproval() {
  approval.set(SAMPLE);
  runs.get().runs.forEach(({ id }) => runs.remove(id));
}
