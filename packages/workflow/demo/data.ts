import type { WorkflowGraph, WorkflowRun } from '../src';

/** The editor screen: the "A · Node canvas" mockup. */
export const editorGraph: WorkflowGraph = {
  nodes: [
    { id: 'submitted', type: 'document-submitted', x: 148, y: 48 },
    { id: 'review', type: 'ai-review', x: 148, y: 160 },
    { id: 'a11y', type: 'accessibility-check', x: 148, y: 272 },
    { id: 'issues', type: 'condition', label: 'Any issues?', description: 'Score < 80 or errors', x: 148, y: 384 },
    { id: 'changes', type: 'request-changes', x: 460, y: 384 },
    { id: 'approval', type: 'wait-approval', label: 'Editor approval', x: 148, y: 496 },
    { id: 'publish', type: 'publish-cms', x: 460, y: 496 },
    { id: 'newsletter', type: 'send-email', label: 'Send newsletter', x: 460, y: 608 },
  ],
  edges: [
    { id: 'e1', from: 'submitted', to: 'review' },
    { id: 'e2', from: 'review', to: 'a11y' },
    { id: 'e3', from: 'a11y', to: 'issues' },
    { id: 'e4', from: 'issues', to: 'changes', label: 'Yes', tone: 'danger' },
    { id: 'e5', from: 'issues', to: 'approval', label: 'No' },
    { id: 'e6', from: 'approval', to: 'publish', label: 'Approved', tone: 'success' },
    { id: 'e7', from: 'publish', to: 'newsletter' },
    { id: 'e8', from: 'changes', to: 'submitted', label: 'Resubmit', dashed: true },
  ],
};

/** The run screen: the "C · Run & debug" mockup (a left-to-right layout with taller cards). */
export const runGraph: WorkflowGraph = {
  nodes: [
    { id: 'submitted', type: 'document-submitted', x: 28, y: 104, width: 192, height: 72 },
    { id: 'review', type: 'ai-review', x: 272, y: 104, width: 192, height: 72 },
    { id: 'a11y', type: 'accessibility-check', x: 516, y: 104, width: 192, height: 72 },
    { id: 'issues', type: 'condition', label: 'Any issues?', x: 760, y: 104, width: 192, height: 72 },
    { id: 'approval', type: 'wait-approval', label: 'Editor approval', x: 1004, y: 104, width: 192, height: 72 },
    { id: 'changes', type: 'request-changes', x: 760, y: 254, width: 192, height: 72 },
    { id: 'email', type: 'send-email', label: 'Email the author', x: 1004, y: 254, width: 192, height: 72 },
  ],
  edges: [
    { id: 'r1', from: 'submitted', to: 'review' },
    { id: 'r2', from: 'review', to: 'a11y' },
    { id: 'r3', from: 'a11y', to: 'issues' },
    { id: 'r4', from: 'issues', to: 'approval', label: 'No' },
    { id: 'r5', from: 'issues', to: 'changes', label: 'Yes' },
    { id: 'r6', from: 'changes', to: 'email' },
  ],
};

export const run: WorkflowRun = {
  id: '482',
  label: 'Run #482',
  status: { label: 'Changes requested', tone: 'warning' },
  meta: 'Today 14:02 · 4.8 s · by Priya N.',
  duration: 4800,
  steps: {
    submitted: { status: 'success', startedAt: 0, duration: 12, summary: 'Trigger', logs: ['Received "Spring launch notes" from Priya N.'] },
    review: {
      status: 'success',
      startedAt: 12,
      duration: 2310,
      summary: 'Score 72',
      statusLabel: 'Ran · score 72',
      output: { data: { score: 72, suggestions: 6 } },
      logs: ['Sent 1,840 words for review', 'Score 72 (fails below 80)'],
    },
    a11y: {
      status: 'warning',
      startedAt: 2322,
      duration: 640,
      summary: '3 issues',
      statusLabel: '3 issues',
      output: {
        action: 'Open in editor',
        items: [
          { title: 'Image has no alt text', detail: 'img.hero · paragraph 2' },
          { title: 'Heading level skipped (h2 → h4)', detail: '“Pricing details”' },
          { title: 'Link text is not descriptive', detail: '“click here” · paragraph 5' },
        ],
        note: '2 of 3 can be fixed automatically.',
        data: { errors: 3, fixable: 2 },
      },
      logs: ['3 issues found'],
    },
    issues: { status: 'success', startedAt: 2962, duration: 2, summary: 'Took path A', statusLabel: 'Path A' },
    changes: { status: 'success', startedAt: 2986, duration: 410, summary: 'Assigned' },
    email: { status: 'success', startedAt: 3394, duration: 1380, summary: 'Sent', logs: ['Sent to priya@example.com'] },
  },
};
