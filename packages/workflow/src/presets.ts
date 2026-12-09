import type { WorkflowStepType } from './types';

/**
 * Ready-made steps for an editorial workflow (submit, review, approve, publish): the palette in the package's
 * screenshots. Use them as they are, or as an example of how to describe your own.
 */
export const editorialStepTypes: WorkflowStepType[] = [
  {
    type: 'document-submitted',
    label: 'Document submitted',
    group: 'Triggers',
    kind: 'trigger',
    icon: 'bolt',
    tone: 'amber',
    description: 'Trigger · on submit',
    outputs: [
      { name: 'trigger.document.html', type: 'html' },
      { name: 'trigger.document.title', type: 'text' },
      { name: 'trigger.author', type: 'user' },
    ],
  },
  {
    type: 'schedule',
    label: 'Schedule',
    group: 'Triggers',
    kind: 'trigger',
    icon: 'calendar',
    tone: 'amber',
    description: 'Trigger · on a timetable',
    fields: [{ kind: 'select', key: 'every', label: 'Run', options: ['Every hour', 'Every day at 09:00', 'Every Monday'] }],
    outputs: [{ name: 'schedule.time', type: 'date' }],
  },
  {
    type: 'webhook',
    label: 'Webhook',
    group: 'Triggers',
    kind: 'trigger',
    icon: 'link',
    tone: 'amber',
    description: 'Trigger · on a request',
    fields: [{ kind: 'text', key: 'path', label: 'Path', placeholder: '/hooks/publish' }],
    outputs: [{ name: 'webhook.body', type: 'json' }],
  },
  {
    type: 'ai-review',
    label: 'AI review',
    group: 'Checks',
    icon: 'sparkles',
    tone: 'blue',
    description: 'Grammar, tone, facts',
    fields: [
      { kind: 'select', key: 'provider', label: 'Provider', options: ['Ollama Cloud', 'Ollama (local)', 'OpenAI-compatible'] },
      { kind: 'reference', key: 'field', label: 'Review the field', default: 'trigger.document.html' },
      {
        kind: 'switches',
        label: 'Checks',
        items: [
          { key: 'grammar', label: 'Grammar and spelling', default: true },
          { key: 'tone', label: 'Tone of voice', default: true },
          { key: 'claims', label: 'Flag unsupported claims', default: false },
        ],
      },
      { kind: 'select', key: 'failWhen', label: 'Fail this step when', options: ['Score is below 80', 'Score is below 60', 'Never'] },
    ],
    outputs: [
      { name: 'review.score', type: 'number' },
      { name: 'review.suggestions', type: 'list' },
    ],
  },
  {
    type: 'accessibility-check',
    label: 'Accessibility check',
    group: 'Checks',
    icon: 'accessibility',
    tone: 'blue',
    description: 'WCAG 2.2 AA rules',
    fields: [
      { kind: 'reference', key: 'field', label: 'Check the field', default: 'trigger.document.html' },
      { kind: 'select', key: 'level', label: 'Level', options: ['WCAG 2.2 AA', 'WCAG 2.2 A', 'WCAG 2.2 AAA'] },
    ],
    outputs: [
      { name: 'a11y.errors', type: 'number' },
      { name: 'a11y.issues', type: 'list' },
    ],
  },
  {
    type: 'clean-paste',
    label: 'Clean pasted content',
    group: 'Checks',
    icon: 'pen',
    tone: 'blue',
    description: 'Word, Docs and web clean-up',
    fields: [{ kind: 'reference', key: 'field', label: 'Clean the field', default: 'trigger.document.html' }],
    outputs: [{ name: 'clean.html', type: 'html' }],
  },
  {
    type: 'condition',
    label: 'Condition',
    group: 'Logic',
    kind: 'condition',
    icon: 'branch',
    tone: 'purple',
    description: 'Yes or no',
    fields: [
      { kind: 'reference', key: 'value', label: 'If the value' },
      { kind: 'select', key: 'operator', label: 'Is', options: ['less than', 'more than', 'equal to', 'not empty'] },
      { kind: 'number', key: 'compare', label: 'Compared with', default: 80 },
    ],
  },
  {
    type: 'wait-approval',
    label: 'Wait for approval',
    group: 'Logic',
    icon: 'approval',
    tone: 'purple',
    description: 'Waits for 1 approver',
    fields: [
      { kind: 'select', key: 'approvers', label: 'Approvers', options: ['Editors group', 'Any admin', 'The author'] },
      { kind: 'number', key: 'count', label: 'Approvals needed', min: 1, default: 1 },
      { kind: 'select', key: 'due', label: 'Due within', options: ['24 hours', '3 days', '1 week', 'No deadline'] },
    ],
    outputs: [
      { name: 'approval.by', type: 'user' },
      { name: 'approval.comment', type: 'text' },
    ],
  },
  {
    type: 'delay',
    label: 'Delay',
    group: 'Logic',
    icon: 'clock',
    tone: 'purple',
    description: 'Waits before going on',
    fields: [{ kind: 'select', key: 'for', label: 'Wait for', options: ['15 minutes', '1 hour', '1 day'] }],
  },
  {
    type: 'publish-cms',
    label: 'Publish to CMS',
    group: 'Actions',
    icon: 'upload',
    tone: 'green',
    description: 'Articles collection',
    fields: [
      { kind: 'text', key: 'collection', label: 'Collection', default: 'Articles' },
      { kind: 'reference', key: 'field', label: 'Publish the field', default: 'trigger.document.html' },
      { kind: 'switch', key: 'draft', label: 'Publish as a draft' },
    ],
    outputs: [{ name: 'cms.url', type: 'url' }],
  },
  {
    type: 'send-email',
    label: 'Send email',
    group: 'Actions',
    icon: 'mail',
    tone: 'green',
    description: 'Email HTML template',
    fields: [
      { kind: 'text', key: 'to', label: 'To', placeholder: 'newsletter@example.com', expressions: true },
      { kind: 'text', key: 'subject', label: 'Subject', expressions: true },
      { kind: 'reference', key: 'body', label: 'Body', default: 'trigger.document.html' },
    ],
  },
  {
    type: 'export-pdf',
    label: 'Export PDF',
    group: 'Actions',
    icon: 'file',
    tone: 'green',
    description: 'Tagged, searchable PDF',
    fields: [{ kind: 'select', key: 'size', label: 'Page size', options: ['A4', 'Letter'] }],
    outputs: [{ name: 'pdf.file', type: 'file' }],
  },
  {
    type: 'request-changes',
    label: 'Request changes',
    group: 'Actions',
    icon: 'undo',
    tone: 'red',
    description: 'Assign back to author',
    hidden: true,
    fields: [{ kind: 'textarea', key: 'message', label: 'Message to the author', placeholder: 'What needs to change', expressions: true }],
  },
];

/** True for `https://…` / `http://…` addresses, and for ones that start with a value picked from an earlier step. */
function isUrl(value: unknown): boolean {
  if (typeof value !== 'string' || !value.trim()) return true; // emptiness is `required`'s message
  const v = value.trim();
  if (/^\{\{[^}]+\}\}/.test(v)) return true;
  try {
    const url = new URL(v);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Calls an API: method, address, headers and body, with the answer as outputs for later steps. The builder only
 * describes the call; your server makes it when the workflow runs. Add it to any list of step types.
 */
export const httpRequestStepType: WorkflowStepType = {
  type: 'http-request',
  label: 'HTTP request',
  group: 'Actions',
  icon: 'globe',
  tone: 'blue',
  description: 'Call an API',
  fields: [
    { kind: 'select', key: 'method', label: 'Method', options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], default: 'POST' },
    {
      kind: 'text',
      key: 'url',
      label: 'URL',
      placeholder: 'https://api.example.com/hooks/publish',
      required: true,
      expressions: true,
      validate: (value) => (isUrl(value) ? null : 'Enter an address that starts with https://'),
    },
    {
      kind: 'textarea',
      key: 'headers',
      label: 'Headers',
      placeholder: 'Authorization: Bearer {{secrets.api_token}}',
      help: 'One per line. Keep tokens in your server’s secrets, not here.',
      expressions: true,
      validate: (value) =>
        typeof value === 'string' && value.split('\n').some((line) => line.trim() && !/^[\w-]+\s*:/.test(line.trim()))
          ? 'Write each header as Name: value'
          : null,
    },
    { kind: 'textarea', key: 'body', label: 'Body', placeholder: '{ "title": "{{trigger.document.title}}" }', expressions: true },
    { kind: 'number', key: 'timeout', label: 'Timeout (seconds)', min: 1, max: 120, default: 30 },
    { kind: 'switch', key: 'failOnError', label: 'Fail the step on a 4xx or 5xx answer', default: true },
  ],
  outputs: [
    { name: 'http.status', type: 'number' },
    { name: 'http.body', type: 'json' },
    { name: 'http.headers', type: 'json' },
  ],
  validate: ({ config }) =>
    config.method === 'GET' && typeof config.body === 'string' && config.body.trim()
      ? { key: 'body', message: 'A GET request has no body: use POST or PUT' }
      : null,
};
