import { afterEach, describe, expect, it } from 'vitest';
import { WorkflowBuilder, expressionNames, type WorkflowGraph, type WorkflowStepType } from '../index';

const types: WorkflowStepType[] = [
  { type: 'form', label: 'Form submitted', kind: 'trigger', outputs: [{ name: 'form.email', type: 'text' }, { name: 'form.name', type: 'text' }] },
  { type: 'lookup', label: 'Look up customer', outputs: [{ name: 'customer.plan', type: 'text' }] },
  {
    type: 'mail',
    label: 'Send email',
    fields: [
      { kind: 'text', key: 'subject', label: 'Subject', expressions: true },
      { kind: 'textarea', key: 'body', label: 'Body', expressions: true },
      { kind: 'text', key: 'plain', label: 'Plain' },
    ],
  },
];
const graph = (config: Record<string, unknown> = {}): WorkflowGraph => ({
  nodes: [
    { id: 'form', type: 'form', x: 0, y: 0 },
    { id: 'lookup', type: 'lookup', x: 0, y: 112 },
    { id: 'mail', type: 'mail', x: 0, y: 224, config },
    { id: 'side', type: 'lookup', x: 400, y: 0 },
  ],
  edges: [
    { id: 'e1', from: 'form', to: 'lookup' },
    { id: 'e2', from: 'lookup', to: 'mail' },
  ],
});

const hosts: HTMLElement[] = [];
function mount(options: ConstructorParameters<typeof WorkflowBuilder>[1] = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  hosts.push(host);
  const builder = new WorkflowBuilder(host, { value: graph(), stepTypes: types, ...options });
  const root = builder.shadowRoot;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const type = (el: HTMLInputElement | HTMLTextAreaElement, text: string) => {
    el.focus();
    el.value += text;
    el.setSelectionRange(el.value.length, el.value.length);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }));
  return { builder, root, $, $$, type, key };
}

afterEach(() => {
  for (const h of hosts.splice(0)) h.remove();
});

describe('expressionNames', () => {
  it('lists the names used, each once', () => {
    expect(expressionNames('Hi {{ form.name }}, your plan: {{customer.plan}} ({{ form.name }})')).toEqual(['form.name', 'customer.plan']);
    expect(expressionNames('no values')).toEqual([]);
    expect(expressionNames(42)).toEqual([]);
  });
});

describe('{{ }} in text fields', () => {
  it('suggests the values earlier steps make, filters them, and inserts the chosen one', () => {
    const { builder, $, $$, type, key } = mount();
    builder.select('mail');
    const subject = $<HTMLInputElement>('[data-field-wrap="subject"] input')!;
    expect(subject.getAttribute('aria-autocomplete')).toBe('list');
    expect($('[data-field-wrap="subject"] .ewf-field-msg')?.textContent).toBe('Type {{ to use a value from an earlier step');
    type(subject, 'Hello {{');
    const list = $(`#${subject.getAttribute('aria-controls')}`)!;
    expect(list.hidden).toBe(false);
    // Nearest step first; the step off to the side is not upstream.
    expect($$('.ewf-suggest-item .ewf-mono').map((e) => e.textContent)).toEqual(['customer.plan', 'form.email', 'form.name']);
    type(subject, ' form');
    expect($$('.ewf-suggest-item .ewf-mono').map((e) => e.textContent)).toEqual(['form.email', 'form.name']);
    key(subject, 'ArrowDown');
    expect(subject.getAttribute('aria-activedescendant')).toBe($('.ewf-suggest-item.is-active')!.id);
    key(subject, 'Enter');
    expect(subject.value).toBe('Hello {{ form.name }}');
    expect(list.hidden).toBe(true);
    expect(builder.getValue().nodes.find((n) => n.id === 'mail')?.config?.subject).toBe('Hello {{ form.name }}');
  });

  it('closes on Escape without leaving the step, and is not offered on plain fields or read-only', () => {
    const { builder, $, type, key } = mount();
    builder.select('mail');
    const body = $<HTMLTextAreaElement>('[data-field-wrap="body"] textarea')!;
    type(body, '{{ cust');
    const list = $(`#${body.getAttribute('aria-controls')}`)!;
    expect(list.hidden).toBe(false);
    key(body, 'Escape');
    expect(list.hidden).toBe(true);
    expect(builder.getSelection()).toEqual({ kind: 'node', id: 'mail' });
    expect($('[data-field-wrap="plain"] input')!.hasAttribute('aria-autocomplete')).toBe(false);
    const ro = mount({ readOnly: true });
    ro.builder.select('mail');
    expect(ro.$('[data-field-wrap="subject"] input')!.hasAttribute('aria-autocomplete')).toBe(false);
  });

  it('flags names no earlier step makes', () => {
    const { builder } = mount({ value: graph({ subject: 'Plan {{ customer.plan }}', body: 'Hi {{ form.nmae }}', plain: '{{ whatever }}' }) });
    expect(builder.getIssues().filter((i) => i.nodeId === 'mail')).toEqual([{ nodeId: 'mail', key: 'body', message: '{{ form.nmae }} is not a value an earlier step makes' }]);
  });

  it('can be turned on for every text field with the expressions option', () => {
    const { builder, $ } = mount({ expressions: true });
    builder.select('mail');
    expect($('[data-field-wrap="plain"] input')!.getAttribute('aria-autocomplete')).toBe('list');
  });

  it('shows the first 8 matches and says how many more there are, plus the builder\'s own values', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ name: `secret.key${i}`, type: 'text' }));
    const { builder, $, $$, type } = mount({ values: [...many, { name: 'env.*', description: 'Your server' }] });
    builder.select('mail');
    const subject = $<HTMLInputElement>('[data-field-wrap="subject"] input')!;
    type(subject, '{{');
    expect($$('.ewf-suggest:not([hidden]) [role="option"]')).toHaveLength(8);
    expect($('.ewf-suggest:not([hidden]) .ewf-suggest-more')!.textContent).toBe('6 more: keep typing to narrow the list');
    type(subject, 'env');
    expect($$('.ewf-suggest:not([hidden]) [role="option"]').map((o) => o.textContent)).toEqual(['env.Your server']);
    expect($('.ewf-suggest:not([hidden]) .ewf-suggest-more')).toBeNull();
    // Anything under a name ending in .* passes the check; a made-up name does not.
    builder.setValue(graph({ subject: '{{ env.region }} {{ secret.key9 }}' }));
    expect(builder.getIssues().filter((i) => i.nodeId === 'mail')).toEqual([]);
    builder.setValue(graph({ subject: '{{ envy }}' }));
    expect(builder.getIssues().filter((i) => i.nodeId === 'mail').map((i) => i.key)).toEqual(['subject']);
  });

  it('removes its list when the panel changes', () => {
    const { builder, $$ } = mount();
    builder.select('mail');
    expect($$('.ewf-suggest')).toHaveLength(2);
    builder.select('lookup');
    expect($$('.ewf-suggest')).toHaveLength(0);
  });
});
