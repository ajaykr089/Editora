import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  WorkflowBuilder,
  editorialStepTypes,
  httpRequestStepType,
  type EditoraWorkflowElement,
  type WorkflowGraph,
  type WorkflowIssue,
  type WorkflowStepType,
} from '../index';

const slack: WorkflowStepType = {
  type: 'slack',
  label: 'Post to Slack',
  group: 'Notify',
  fields: [
    { kind: 'text', key: 'text', label: 'Message', required: true },
    { kind: 'number', key: 'retries', label: 'Retries', min: 0, max: 5 },
    { kind: 'text', key: 'emoji', label: 'Emoji', help: 'Shown before the message', validate: (v) => (v && !String(v).startsWith(':') ? 'Use :name:' : null) },
  ],
  validate: ({ config }) => (config.text === 'secret' ? { key: 'text', message: 'No secrets' } : null),
};
const types = [...editorialStepTypes, slack, httpRequestStepType];

const graph = (extra: Partial<WorkflowGraph> = {}): WorkflowGraph => ({
  nodes: [
    { id: 'start', type: 'document-submitted', x: 0, y: 0 },
    { id: 'post', type: 'slack', x: 0, y: 112, config: { text: 'Hello' } },
  ],
  edges: [{ id: 'e1', from: 'start', to: 'post' }],
  ...extra,
});

const hosts: HTMLElement[] = [];
function mount(options: ConstructorParameters<typeof WorkflowBuilder>[1] = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  hosts.push(host);
  const builder = new WorkflowBuilder(host, { value: graph(), stepTypes: types, ...options });
  const $ = <T extends Element = HTMLElement>(sel: string) => builder.shadowRoot.querySelector<T & HTMLElement>(sel);
  const $$ = (sel: string) => [...builder.shadowRoot.querySelectorAll<HTMLElement>(sel)];
  return { host, builder, $, $$ };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const type = (el: HTMLInputElement, value: string) => {
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

afterEach(() => {
  hosts.splice(0).forEach((h) => h.remove());
});

describe('validation', () => {
  it('finds nothing wrong in a complete workflow', () => {
    const { builder, $ } = mount();
    expect(builder.getIssues()).toEqual([]);
    expect($('.ewf-issues-btn')).toBeNull();
    expect($('.ewf-node-issue')).toBeNull();
  });

  it('marks a required field, says why under it, and clears when it is filled', () => {
    const onIssues = vi.fn();
    const { builder, $ } = mount({ selected: 'post', onIssues });
    const input = $<HTMLInputElement>('[data-field-wrap="text"] input')!;
    input.focus();
    type(input, '');
    expect(builder.getIssues()).toEqual([{ nodeId: 'post', key: 'text', message: 'Message is required' }]);
    expect($('[data-node-id="post"]')!.className).toContain('has-error');
    expect($('[data-node-id="post"] .ewf-node-issue')!.textContent).toBe('!');
    expect($('[data-node-id="post"] .ewf-sr')!.textContent).toContain('Message is required');
    const msg = $('[data-field-wrap="text"] .ewf-field-msg')!;
    expect(msg.textContent).toBe('Message is required');
    expect(msg.hidden).toBe(false);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(msg.id);
    expect($('.ewf-issues-btn')!.textContent).toContain('1 problem');
    // The inspector was not rebuilt: typing goes on in the same field.
    expect(builder.shadowRoot.activeElement).toBe(input);
    type(input, 'Hi');
    expect(builder.getIssues()).toEqual([]);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(msg.hidden).toBe(true);
    expect($('.ewf-issues-btn')).toBeNull();
    // Once when the builder is made, then each time the problems change.
    expect(onIssues.mock.calls.map((c) => c[0].length)).toEqual([0, 1, 0]);
  });

  it('checks numbers, field validate and step validate, and shows help text', () => {
    const { builder, $ } = mount({ selected: 'post' });
    expect($('[data-field-wrap="emoji"] .ewf-field-msg')!.textContent).toBe('Shown before the message');
    type($<HTMLInputElement>('[data-field-wrap="retries"] input')!, '9');
    type($<HTMLInputElement>('[data-field-wrap="emoji"] input')!, 'tada');
    type($<HTMLInputElement>('[data-field-wrap="text"] input')!, 'secret');
    expect(builder.getIssues().map((i) => `${i.key}: ${i.message}`)).toEqual([
      'retries: Retries must be at most 5',
      'emoji: Use :name:',
      'text: No secrets',
    ]);
    expect($('[data-field-wrap="emoji"] .ewf-field-msg')!.className).toContain('is-error');
  });

  it('finds a missing trigger, unreachable steps and conditions without both lines', () => {
    const { builder, $, $$ } = mount({
      value: {
        nodes: [
          { id: 'start', type: 'document-submitted', x: 0, y: 0 },
          { id: 'if', type: 'condition', x: 0, y: 112 },
          { id: 'lost', type: 'delay', x: 300, y: 0 },
        ],
        edges: [{ id: 'e1', from: 'start', to: 'if' }],
      },
      selected: 'if',
    });
    expect(builder.getIssues()).toEqual([
      { nodeId: 'lost', message: 'Not connected to a trigger', severity: 'warning' },
      { nodeId: 'if', message: 'Needs a line for each answer', severity: 'warning' },
    ]);
    expect($('[data-node-id="lost"]')!.className).toContain('has-warning');
    expect($('.ewf-step-issues')!.hidden).toBe(false);
    expect($('.ewf-step-issues')!.textContent).toBe('Needs a line for each answer');
    expect($('.ewf-issues-btn')!.textContent).toContain('2 problems');
    builder.removeStep('start');
    expect(builder.getIssues()[0]).toEqual({ message: 'Add a trigger to start the workflow' });
    expect($$('.ewf-issues-btn').length).toBe(1);
    // The bar follows a change made by removing a step, too.
    $('.ewf-issues-btn')!.click();
    expect($$('.ewf-menu-item')[0].textContent).toBe('WorkflowAdd a trigger to start the workflow');
  });

  it('lists the problems in the header and opens the step when one is picked', () => {
    const { builder, $, $$ } = mount({ value: graph({ nodes: [graph().nodes[0], { id: 'post', type: 'slack', x: 0, y: 112 }] }) });
    $('.ewf-issues-btn')!.click();
    const items = $$('.ewf-menu-item');
    expect(items.map((i) => i.textContent)).toEqual(['Post to SlackMessage is required']);
    items[0].click();
    expect(builder.getSelection()).toEqual({ kind: 'node', id: 'post' });
    expect(builder.shadowRoot.activeElement).toBe($('[data-field-wrap="text"] input'));
  });

  it('adds your own issues, keeps them with validation off, and passes them with Activate', () => {
    const mine: WorkflowIssue[] = [{ nodeId: 'post', message: 'Slack is not connected', severity: 'warning' }];
    const onAction = vi.fn();
    const { builder, $ } = mount({ value: graph({ nodes: [graph().nodes[0], { id: 'post', type: 'slack', x: 0, y: 112 }] }), issues: mine, validation: false, onAction });
    expect(builder.getIssues()).toEqual(mine);
    expect($('[data-node-id="post"]')!.className).toContain('has-warning');
    builder.setOptions({ validation: true });
    expect(builder.getIssues().length).toBe(2);
    [...builder.shadowRoot.querySelectorAll<HTMLButtonElement>('.ewf-btn--primary')].at(-1)!.click();
    expect(onAction.mock.calls[0][0].action).toBe('activate');
    expect(onAction.mock.calls[0][0].issues.length).toBe(2);
    builder.setOptions({ issues: [] });
    expect(builder.getIssues().length).toBe(1);
  });
});

describe('header updates', () => {
  it('redraws only the bar when its status changes, keeping focus in the settings panel', () => {
    const { builder, $ } = mount({ selected: 'post', header: { title: 'Flow', status: 'Active' } });
    const input = $<HTMLInputElement>('[data-field-wrap="text"] input')!;
    input.focus();
    builder.setOptions({ header: { title: 'Flow', status: 'Active · unpublished changes' } });
    expect($('.ewf-badge')!.textContent).toBe('Active · unpublished changes');
    expect(builder.shadowRoot.activeElement).toBe(input);
    builder.setOptions({ header: false });
    expect($('.ewf-header')).toBeNull();
  });
});

describe('options from your server', () => {
  const channelsType = (load: (ctx: { config: Record<string, unknown> }) => Promise<string[]>): WorkflowStepType => ({
    type: 'pick',
    label: 'Pick',
    fields: [
      { kind: 'select', key: 'team', label: 'Team', options: ['news', 'sport'] },
      { kind: 'select', key: 'channel', label: 'Channel', loadOptions: load, dependsOn: ['team'], required: true },
    ],
  });

  it('loads options, keeps them for the step, and loads again when a setting they depend on changes', async () => {
    const load = vi.fn(async ({ config }: { config: Record<string, unknown> }) => [`#${config.team}-desk`, `#${config.team}-alerts`]);
    const picked: WorkflowGraph = { nodes: [{ id: 'p', type: 'pick', x: 0, y: 0, config: { team: 'news', channel: '#news-desk' } }], edges: [] };
    const { builder, $ } = mount({ value: picked, stepTypes: [channelsType(load)], selected: 'p' });
    expect($('[data-field-wrap="channel"] .ewf-field-status')!.textContent).toBe('Loading options…');
    expect($('[data-field-wrap="channel"] select')!.getAttribute('aria-busy')).toBe('true');
    // No verdict on the stored value before the options are known.
    expect(builder.getIssues()).toEqual([]);
    await flush();
    const options = () => [...$<HTMLSelectElement>('[data-field-wrap="channel"] select')!.options].map((o) => o.value);
    expect(options()).toEqual(['#news-desk', '#news-alerts']);
    expect($('[data-field-wrap="channel"] .ewf-field-status')).toBeNull();
    expect(builder.getIssues()).toEqual([]);
    builder.select(null);
    builder.select('p');
    expect(options()).toEqual(['#news-desk', '#news-alerts']);
    expect(load).toHaveBeenCalledTimes(1);

    const team = $<HTMLSelectElement>('[data-field-wrap="team"] select')!;
    team.value = 'sport';
    team.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
    // The news channel stays shown, first, and is now a problem: it is not a sport channel.
    expect(options()).toEqual(['#news-desk', '#sport-desk', '#sport-alerts']);
    expect(builder.getIssues()).toEqual([{ nodeId: 'p', key: 'channel', message: '#news-desk is not one of the Channel options' }]);
    expect($('[data-field-wrap="channel"] .ewf-field-msg')!.textContent).toBe('#news-desk is not one of the Channel options');

    const channel = $<HTMLSelectElement>('[data-field-wrap="channel"] select')!;
    channel.value = '#sport-alerts';
    channel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(builder.getIssues()).toEqual([]);
    // Back to news: those options are already known, so the verdict comes at once, without loading again.
    team.value = 'news';
    team.dispatchEvent(new Event('change', { bubbles: true }));
    expect(load).toHaveBeenCalledTimes(2);
    expect(builder.getIssues()).toEqual([{ nodeId: 'p', key: 'channel', message: '#sport-alerts is not one of the Channel options' }]);

    builder.reloadOptions();
    await flush();
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('keeps the stored value while loading, and offers to try again when loading fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let fail = true;
    const load = vi.fn(async () => {
      if (fail) throw new Error('offline');
      return ['#desk'];
    });
    const stored: WorkflowGraph = { nodes: [{ id: 'p', type: 'pick', x: 0, y: 0, config: { team: 'news', channel: '#old' } }], edges: [] };
    const { $ } = mount({ value: stored, stepTypes: [channelsType(load)], selected: 'p' });
    expect($<HTMLSelectElement>('[data-field-wrap="channel"] select')!.value).toBe('#old');
    await flush();
    const status = $('[data-field-wrap="channel"] .ewf-field-status')!;
    expect(status.textContent).toBe('The options did not load. Try again');
    fail = false;
    status.querySelector('button')!.click();
    await flush();
    const select = $<HTMLSelectElement>('[data-field-wrap="channel"] select')!;
    expect([...select.options].map((o) => o.value)).toEqual(['#old', '#desk']);
    expect(select.value).toBe('#old');
    vi.restoreAllMocks();
  });
});

describe('custom fields', () => {
  it('renders your control, stores its value with undo, and cleans up when the step closes', () => {
    const cleanup = vi.fn();
    const render = vi.fn(({ container, value, setValue, labelId }) => {
      const input = document.createElement('input');
      input.type = 'color';
      input.value = String(value);
      input.setAttribute('aria-labelledby', labelId);
      input.addEventListener('input', () => setValue(input.value));
      container.append(input);
      return cleanup;
    });
    const colour: WorkflowStepType = { type: 'paint', label: 'Paint', fields: [{ kind: 'custom', key: 'colour', label: 'Colour', default: '#ff0000', render }] };
    const onChange = vi.fn();
    const { builder, $ } = mount({ value: { nodes: [{ id: 'c', type: 'paint', x: 0, y: 0 }], edges: [] }, stepTypes: [colour], selected: 'c', onChange });
    expect(render).toHaveBeenCalledTimes(1);
    expect(render.mock.calls[0][0].value).toBe('#ff0000');
    expect(render.mock.calls[0][0].readOnly).toBe(false);
    const input = $<HTMLInputElement>('.ewf-custom input')!;
    expect($(`#${input.getAttribute('aria-labelledby')}`)!.textContent).toBe('Colour');
    input.value = '#00ff00';
    input.dispatchEvent(new Event('input'));
    expect(builder.getValue().nodes[0].config).toEqual({ colour: '#00ff00' });
    expect(onChange).toHaveBeenCalled();
    builder.select(null);
    expect(cleanup).toHaveBeenCalledTimes(1);
    builder.undo();
    expect(builder.getValue().nodes[0].config?.colour).toBeUndefined();
  });
});

describe('redrawing while a field has focus', () => {
  it('keeps focus and the caret in the field when labels or the header actions change', () => {
    const { builder } = mount({
      value: {
        nodes: [
          { id: 'start', type: 'document-submitted', x: 0, y: 0 },
          { id: 'mail', type: 'send-email', x: 0, y: 112, config: { subject: 'Hello there' } },
        ],
        edges: [{ id: 'e', from: 'start', to: 'mail' }],
      },
      selected: 'mail',
    });
    const root = builder.shadowRoot;
    const subject = root.querySelector<HTMLInputElement>('[data-field-wrap="subject"] input')!;
    subject.focus();
    subject.setSelectionRange(5, 5);
    builder.setOptions({ labels: { activate: 'Publish changes' } });
    const again = root.querySelector<HTMLInputElement>('[data-field-wrap="subject"] input')!;
    expect(again).not.toBe(subject); // it was redrawn
    expect(root.activeElement).toBe(again);
    expect([again.selectionStart, again.selectionEnd]).toEqual([5, 5]);
    // A focused step stays focused too.
    root.querySelector<HTMLElement>('[data-node-id="start"]')!.focus();
    builder.setOptions({ labels: { activate: 'Activate' } });
    expect((root.activeElement as HTMLElement).dataset.nodeId).toBe('start');
  });

  it('does not pull focus back when nothing in the builder had it', () => {
    const outside = document.createElement('input');
    document.body.append(outside);
    outside.focus();
    const { builder } = mount();
    builder.setOptions({ labels: { activate: 'Go' } });
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });
});

describe('HTTP request step', () => {
  it('needs a web address, well-formed headers and no body on GET', () => {
    const { builder } = mount({
      value: {
        nodes: [
          { id: 'start', type: 'document-submitted', x: 0, y: 0 },
          { id: 'call', type: 'http-request', x: 0, y: 112, config: { method: 'GET', url: 'ftp://x', headers: 'Authorization Bearer x', body: '{}' } },
        ],
        edges: [{ id: 'e', from: 'start', to: 'call' }],
      },
    });
    expect(builder.getIssues().map((i) => i.key)).toEqual(['url', 'headers', 'body']);
    builder.setValue({
      nodes: [
        { id: 'start', type: 'document-submitted', x: 0, y: 0 },
        { id: 'call', type: 'http-request', x: 0, y: 112, config: { method: 'POST', url: 'https://api.example.com/x', headers: 'Authorization: Bearer {{secrets.t}}', body: '{}' } },
      ],
      edges: [{ id: 'e', from: 'start', to: 'call' }],
    });
    // Secrets come from the runner, not from an earlier step: flagged until the builder knows about them.
    expect(builder.getIssues().map((i) => i.message)).toEqual(['{{ secrets.t }} is not a value an earlier step makes']);
    builder.setOptions({ values: [{ name: 'secrets.*', description: 'Your server' }] });
    expect(builder.getIssues()).toEqual([]);
  });

  it('starts with its defaults when added', () => {
    const { builder } = mount();
    const id = builder.addStep('http-request', { after: 'post' });
    expect(builder.getValue().nodes.find((n) => n.id === id)!.config).toEqual({ method: 'POST', timeout: 30, failOnError: true });
    expect(builder.getIssues()).toEqual([{ nodeId: id, key: 'url', message: 'URL is required' }]);
  });
});

describe('<editora-workflow> problems', () => {
  it('sends issues events and takes your issues as a property', () => {
    const el = document.createElement('editora-workflow') as EditoraWorkflowElement;
    const seen: number[] = [];
    el.addEventListener('issues', (e) => seen.push((e as CustomEvent).detail.issues.length));
    el.stepTypes = types;
    el.value = graph();
    document.body.append(el);
    expect(seen).toEqual([0]);
    el.issues = [{ message: 'Server says no' }];
    expect(seen).toEqual([0, 1]);
    el.setAttribute('no-validation', '');
    expect(el.builder!.getIssues()).toEqual([{ message: 'Server says no' }]);
    el.remove();
  });
});

describe('large workflows', () => {
  it('copies the graph once per check, not once per step', () => {
    const seen: WorkflowGraph[] = [];
    const counted: WorkflowStepType = { type: 'counted', label: 'Counted', validate: ({ graph }) => void seen.push(graph) };
    const nodes = [{ id: 'start', type: 'document-submitted', x: 0, y: 0 }];
    const edges = [];
    for (let i = 1; i <= 60; i++) {
      nodes.push({ id: `s${i}`, type: 'counted', x: 0, y: i * 112 });
      edges.push({ id: `e${i}`, from: i === 1 ? 'start' : `s${i - 1}`, to: `s${i}` });
    }
    const { builder } = mount({ stepTypes: [...types, counted], value: { nodes, edges } });
    expect(seen).toHaveLength(60);
    // Every step's check saw the same copy, and it holds the whole workflow.
    expect(new Set(seen).size).toBe(1);
    expect(seen[0].nodes).toHaveLength(61);
    expect(builder.getIssues()).toEqual([]);
  });

  it('still repaints a card whose title or problems change', () => {
    const { builder, $ } = mount();
    const card = () => $('[data-node-id="post"]')!;
    expect(card().classList.contains('has-error')).toBe(false);
    builder.setValue(graph({ nodes: [graph().nodes[0], { id: 'post', type: 'slack', label: 'Ping the desk', x: 0, y: 112, config: { text: '' } }] }));
    expect(card().querySelector('.ewf-node-title')?.textContent).toBe('Ping the desk');
    expect(card().classList.contains('has-error')).toBe(true);
    expect(card().querySelector('.ewf-node-issue')?.textContent).toBe('!');
  });
});
