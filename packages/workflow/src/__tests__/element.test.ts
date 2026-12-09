import { describe, expect, it } from 'vitest';
import { defineWorkflowElement, editorialStepTypes, type EditoraWorkflowElement, type WorkflowGraph } from '../index';

const value: WorkflowGraph = {
  nodes: [
    { id: 'a', type: 'document-submitted', x: 0, y: 0 },
    { id: 'b', type: 'ai-review', x: 0, y: 112 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

function make(attrs: Record<string, string> = {}) {
  const el = document.createElement('editora-workflow') as EditoraWorkflowElement;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.stepTypes = editorialStepTypes;
  el.value = value;
  document.body.append(el);
  return el;
}

describe('<editora-workflow>', () => {
  it('is defined by importing the package', () => {
    expect(customElements.get('editora-workflow')).toBeDefined();
  });

  it('renders the value and gives back the builder', () => {
    const el = make();
    expect(el.builder).toBeTruthy();
    expect(el.shadowRoot!.querySelectorAll('[data-node-id]').length).toBe(2);
    expect(el.value.nodes.map((n) => n.id)).toEqual(['a', 'b']);
    el.remove();
  });

  it('follows its attributes', () => {
    const el = make({ theme: 'dark', 'no-palette': '' });
    expect(el.dataset.ewfTheme).toBe('dark');
    expect(el.shadowRoot!.querySelector('.ewf-palette')).toBeNull();
    el.setAttribute('theme', 'light');
    expect(el.dataset.ewfTheme).toBe('light');
    el.setAttribute('readonly', '');
    expect(el.builder!.addStep('delay', { after: 'a' })).toBe('');
    el.remove();
  });

  it('dispatches change and select events', () => {
    const el = make();
    const seen: string[] = [];
    el.addEventListener('change', (e) => seen.push('change:' + (e as CustomEvent).detail.change.kind));
    el.addEventListener('select', (e) => seen.push('select:' + (e as CustomEvent).detail.id));
    el.builder!.select('b');
    el.builder!.removeStep('b');
    expect(seen).toContain('select:b');
    expect(seen).toContain('change:remove');
    el.remove();
  });

  it('keeps properties set before it was upgraded', () => {
    const late = document.createElement('wf-late') as EditoraWorkflowElement;
    late.value = value;
    late.stepTypes = editorialStepTypes;
    document.body.append(late);
    defineWorkflowElement('wf-late');
    expect(late.shadowRoot!.querySelectorAll('[data-node-id]').length).toBe(2);
    expect(late.shadowRoot!.querySelector('[data-node-id="b"]')!.textContent).toContain('AI review');
    late.remove();
  });

  it('keeps undo history when given back the value it reported', () => {
    const el = make();
    el.addEventListener('change', (e) => (el.value = (e as CustomEvent).detail.graph));
    el.builder!.removeStep('b');
    expect(el.builder!.canUndo).toBe(true);
    el.builder!.undo();
    expect(el.value.nodes.map((n) => n.id)).toEqual(['a', 'b']);
    el.remove();
  });

  it('opens on the selected step', () => {
    const el = document.createElement('editora-workflow') as EditoraWorkflowElement;
    el.stepTypes = editorialStepTypes;
    el.value = value;
    el.selected = 'b';
    document.body.append(el);
    expect(el.shadowRoot!.querySelector('[data-node-id="b"]')!.getAttribute('aria-pressed')).toBe('true');
    el.selected = 'a';
    expect(el.selected).toBe('a');
    el.remove();
  });

  it('takes values, errorHandling and expressions as properties, and attributes change only their own option', () => {
    const el = document.createElement('editora-workflow') as EditoraWorkflowElement;
    el.stepTypes = editorialStepTypes;
    el.value = {
      nodes: [
        { id: 'a', type: 'document-submitted', x: 0, y: 0 },
        { id: 'mail', type: 'send-email', x: 0, y: 112, config: { to: 'desk@example.com', subject: '{{ secrets.list }} {{ trigger.document.title }}' } },
      ],
      edges: [{ id: 'e', from: 'a', to: 'mail' }],
    };
    // Set before the element is connected: kept, and given to the builder.
    el.values = [{ name: 'secrets.*' }];
    el.errorHandling = true;
    document.body.append(el);
    expect(el.getAttribute('error-handling')).toBe('');
    el.expressions = true;
    el.builder!.select('mail');
    const root = el.shadowRoot!;
    expect(root.querySelector('.ewf-error-section')).not.toBeNull();
    expect(root.querySelector('[data-field-wrap="subject"] input')!.getAttribute('aria-autocomplete')).toBe('list');
    expect(el.builder!.getIssues().filter((i) => i.nodeId === 'mail')).toEqual([]);
    el.values = [];
    expect(el.builder!.getIssues().filter((i) => i.nodeId === 'mail').map((i) => i.key)).toEqual(['subject']);
    // An option set on the builder survives an unrelated attribute change.
    el.expressions = false;
    el.builder!.setOptions({ expressions: true });
    el.setAttribute('theme', 'dark');
    expect(root.querySelector('[data-field-wrap="subject"] input')!.getAttribute('aria-autocomplete')).toBe('list');
    el.errorHandling = false;
    expect(el.hasAttribute('error-handling')).toBe(false);
    expect(root.querySelector('.ewf-error-section')).toBeNull();
    el.remove();
  });

  it('switches to the editor on the run view Edit action', () => {
    const el = make({ mode: 'run' });
    el.run = { id: '1', steps: { a: { status: 'success' } } };
    const edit = [...el.shadowRoot!.querySelectorAll('button')].find((b) => b.textContent === 'Edit workflow');
    edit!.click();
    expect(el.getAttribute('mode')).toBe('edit');
    el.remove();
  });
});
