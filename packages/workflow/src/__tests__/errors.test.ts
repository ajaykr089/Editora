import { afterEach, describe, expect, it } from 'vitest';
import { WorkflowBuilder, editorialStepTypes, type WorkflowGraph, type WorkflowStepType } from '../index';

const strict: WorkflowStepType = {
  type: 'strict',
  label: 'Strict',
  fields: [{ kind: 'text', key: 'name', label: 'Name', required: true }],
};
const types = [...editorialStepTypes, strict];
const graph = (): WorkflowGraph => ({
  nodes: [
    { id: 'start', type: 'document-submitted', x: 0, y: 0 },
    { id: 'call', type: 'publish-cms', x: 0, y: 112 },
    { id: 'strict', type: 'strict', x: 0, y: 224 },
    { id: 'alert', type: 'send-email', x: 400, y: 112 },
  ],
  edges: [
    { id: 'e1', from: 'start', to: 'call' },
    { id: 'e2', from: 'call', to: 'strict' },
    { id: 'e3', from: 'start', to: 'alert' },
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
  const pointer = (el: Element, type: string, init: MouseEventInit = {}) =>
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true, cancelable: true, button: 0, ...init }));
  return { builder, root, $, $$, pointer, card: (id: string) => $(`[data-node-id="${id}"]`)! };
}

afterEach(() => {
  for (const h of hosts.splice(0)) h.remove();
});

describe('turning steps off', () => {
  it('fades the step, skips its settings checks, and turns back on with undo or the panel', () => {
    const { builder, card, $ } = mount();
    expect(builder.getIssues().map((i) => i.nodeId)).toEqual(['strict']);
    builder.setStepsDisabled(['strict', 'call'], true);
    expect(builder.getValue().nodes.filter((n) => n.disabled).map((n) => n.id)).toEqual(['call', 'strict']);
    expect(card('strict').classList.contains('is-disabled')).toBe(true);
    expect(card('strict').querySelector('.ewf-node-sub')?.textContent).toBe('Turned off');
    expect(builder.getIssues()).toEqual([]);
    builder.select('strict');
    $<HTMLButtonElement>('.ewf-off-note .ewf-link')!.click();
    expect(builder.getValue().nodes.find((n) => n.id === 'strict')?.disabled).toBeUndefined();
    expect(builder.getIssues().map((i) => i.nodeId)).toEqual(['strict']);
    builder.undo();
    builder.undo();
    expect(builder.getValue().nodes.some((n) => n.disabled)).toBe(false);
  });

  it('turns all selected steps off from the right-click menu', () => {
    const { builder, card, pointer, $$ } = mount();
    builder.selectSteps(['call', 'alert']);
    pointer(card('call'), 'contextmenu');
    $$('.ewf-menu-item').find((i) => i.textContent === 'Turn off')!.click();
    expect(builder.getValue().nodes.filter((n) => n.disabled).map((n) => n.id)).toEqual(['call', 'alert']);
    pointer(card('call'), 'contextmenu');
    expect($$('.ewf-menu-item').some((i) => i.textContent === 'Turn on')).toBe(true);
  });
});

describe('when a step fails', () => {
  it('is only offered with errorHandling, and never for triggers', () => {
    const off = mount();
    off.builder.select('call');
    expect(off.$('.ewf-error-section')).toBeNull();
    const on = mount({ errorHandling: true });
    on.builder.select('start');
    expect(on.$('.ewf-error-section')).toBeNull();
    on.builder.select('call');
    expect(on.$('.ewf-error-section .ewf-section-title')?.textContent).toBe('When this step fails');
    const publish = editorialStepTypes.find((t) => t.type === 'publish-cms')!;
    const own = mount({ stepTypes: [...types.filter((t) => t.type !== 'publish-cms'), { ...publish, errorHandling: true }] });
    own.builder.select('call');
    expect(own.$('.ewf-error-section')).not.toBeNull();
  });

  it('stores retries, the wait and what happens next, and shows the retries on the card', () => {
    const { builder, $, card } = mount({ errorHandling: true });
    builder.select('call');
    const retries = $<HTMLInputElement>('[data-field-wrap="onError.retries"] input')!;
    const delayWrap = $('[data-field-wrap="onError.retryDelay"]')!;
    expect(delayWrap.hidden).toBe(true);
    retries.value = '3';
    retries.dispatchEvent(new Event('input', { bubbles: true }));
    expect(builder.getValue().nodes.find((n) => n.id === 'call')?.onError).toEqual({ retries: 3, retryDelay: 5 });
    expect(delayWrap.hidden).toBe(false);
    expect(card('call').querySelector('.ewf-node-retry')?.textContent).toBe('3');
    expect(card('call').querySelector('.ewf-sr')?.textContent).toContain('Tries 3 more times');
    const then = $<HTMLSelectElement>('[data-field-wrap="onError.then"] select')!;
    expect([...then.options].map((o) => o.value)).toEqual(['stop', 'continue', 'branch']);
    then.value = 'continue';
    then.dispatchEvent(new Event('change', { bubbles: true }));
    expect(builder.getValue().nodes.find((n) => n.id === 'call')?.onError).toEqual({ retries: 3, retryDelay: 5, then: 'continue' });
    retries.value = '0';
    retries.dispatchEvent(new Event('input', { bubbles: true }));
    expect(builder.getValue().nodes.find((n) => n.id === 'call')?.onError).toEqual({ then: 'continue' });
  });

  it('gives a step an error port and asks for its error line, which a drag from the port adds', () => {
    const { builder, $, pointer } = mount({ errorHandling: true });
    builder.select('call');
    const then = $<HTMLSelectElement>('[data-field-wrap="onError.then"] select')!;
    then.value = 'branch';
    then.dispatchEvent(new Event('change', { bubbles: true }));
    const ofCall = () => builder.getIssues().filter((i) => i.nodeId === 'call');
    expect(ofCall()).toEqual([{ nodeId: 'call', key: 'onError.then', message: 'Add a line for when this step fails', severity: 'warning' }]);
    const port = $('[data-port="error"][data-port-for="call"]')!;
    expect(port.getAttribute('aria-label')).toBe('Drag to add the line Publish to CMS takes when it fails');
    // jsdom has no layout: aim at the email step through the builder's own view.
    const view = (builder as unknown as { view: { x: number; y: number; zoom: number } }).view;
    const at = { clientX: 420 * view.zoom + view.x, clientY: 130 * view.zoom + view.y };
    pointer(port, 'pointerdown');
    pointer(port, 'pointermove', at);
    pointer(port, 'pointerup', at);
    const line = builder.getValue().edges.find((e) => e.from === 'call' && e.to === 'alert');
    expect(line).toMatchObject({ onError: true, tone: 'danger', label: 'On error' });
    expect(ofCall()).toEqual([]);
  });

  it('does not count an error line as a condition answer', () => {
    const { builder } = mount({
      errorHandling: true,
      value: {
        nodes: [
          { id: 'start', type: 'document-submitted', x: 0, y: 0 },
          { id: 'if', type: 'condition', x: 0, y: 112 },
          { id: 'a', type: 'send-email', x: 0, y: 224 },
          { id: 'b', type: 'publish-cms', x: 300, y: 224 },
        ],
        edges: [
          { id: 'e1', from: 'start', to: 'if' },
          { id: 'e2', from: 'if', to: 'a', label: 'Yes' },
          { id: 'e3', from: 'if', to: 'b', onError: true },
        ],
      },
    });
    expect(builder.getIssues().map((i) => i.message)).toEqual(['Needs a line for each answer']);
  });
});
