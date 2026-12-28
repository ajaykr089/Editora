import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkflowBuilder, editorialStepTypes, formatDuration, type WorkflowGraph, type WorkflowRun } from '../index';

const graph = (): WorkflowGraph => ({
  nodes: [
    { id: 'submitted', type: 'document-submitted', x: 148, y: 48 },
    { id: 'review', type: 'ai-review', x: 148, y: 160 },
    { id: 'issues', type: 'condition', label: 'Any issues?', x: 148, y: 272 },
    { id: 'changes', type: 'request-changes', x: 460, y: 272 },
    { id: 'publish', type: 'publish-cms', x: 148, y: 384 },
  ],
  edges: [
    { id: 'e1', from: 'submitted', to: 'review' },
    { id: 'e2', from: 'review', to: 'issues' },
    { id: 'e3', from: 'issues', to: 'changes', label: 'Yes', tone: 'danger' },
    { id: 'e4', from: 'issues', to: 'publish', label: 'No' },
  ],
});

const hosts: HTMLElement[] = [];
function mount(options: ConstructorParameters<typeof WorkflowBuilder>[1] = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  hosts.push(host);
  const builder = new WorkflowBuilder(host, { value: graph(), stepTypes: editorialStepTypes, ...options });
  const $ = <T extends Element = HTMLElement>(sel: string) => builder.shadowRoot.querySelector<T & HTMLElement>(sel);
  const $$ = (sel: string) => [...builder.shadowRoot.querySelectorAll<HTMLElement>(sel)];
  return { host, builder, $, $$ };
}

afterEach(() => {
  hosts.splice(0).forEach((h) => h.remove());
});

describe('rendering', () => {
  it('draws the palette, one card per step, a line per connection and the edge labels', () => {
    const { $$ } = mount();
    expect($$('.ewf-item').length).toBe(editorialStepTypes.filter((t) => !t.hidden).length);
    expect($$('[data-node-id]').map((n) => n.dataset.nodeId)).toEqual(['submitted', 'review', 'issues', 'changes', 'publish']);
    expect($$('.ewf-edge').length).toBe(4);
    expect($$('.ewf-edge-label').map((l) => l.textContent)).toEqual(['Yes', 'No']);
  });

  it('makes each card a plain button named by its visible text and position', () => {
    const { $ } = mount({ selected: 'review' });
    const card = $('[data-node-id="review"]')!;
    expect(card.tagName).toBe('BUTTON');
    expect(card.getAttribute('role')).toBeNull();
    expect(card.getAttribute('aria-label')).toBeNull();
    expect(card.getAttribute('aria-pressed')).toBe('true');
    expect(card.textContent).toMatch(/^AI review Grammar, tone, facts\. Step 2, Checks$/);
    expect(card.parentElement!.getAttribute('role')).toBe('group');
  });

  it('uses the step type for a card without its own label', () => {
    const { $ } = mount();
    expect($('[data-node-id="review"]')!.textContent).toContain('AI review');
  });

  it('puts the theme on the host so page CSS can override variables', () => {
    const { host, builder } = mount({ theme: 'dark' });
    expect(host.dataset.ewfTheme).toBe('dark');
    builder.setTheme('light');
    expect(host.dataset.ewfTheme).toBe('light');
    builder.destroy();
    expect(host.dataset.ewfTheme).toBeUndefined();
  });

  it('adds a nonce to the fallback style element', () => {
    const { builder } = mount({ nonce: 'abc' });
    const style = builder.shadowRoot.querySelector('style');
    if (style) expect(style.nonce || style.getAttribute('nonce')).toBe('abc');
  });

  it('keeps only shapes from a custom svg icon', () => {
    const { $ } = mount({
      stepTypes: [{ type: 'x', label: 'Custom', icon: { svg: '<circle cx="12" cy="12" r="4" onclick="alert(1)"/><script>alert(1)</script>' } }],
      value: { nodes: [{ id: 'n', type: 'x', x: 0, y: 0 }], edges: [] },
    });
    const svg = $('[data-node-id="n"] svg')!;
    expect(svg.querySelector('circle')).not.toBeNull();
    expect(svg.querySelector('script')).toBeNull();
    expect(svg.querySelector('circle')!.getAttribute('onclick')).toBeNull();
  });
});

describe('editing', () => {
  it('adds a step into the single line after a step', () => {
    const { builder } = mount();
    const id = builder.addStep('delay', { after: 'submitted' });
    const g = builder.getValue();
    expect(g.edges.some((e) => e.from === 'submitted' && e.to === id)).toBe(true);
    expect(g.edges.some((e) => e.from === id && e.to === 'review')).toBe(true);
    expect(g.nodes.find((n) => n.id === 'review')!.y).toBeGreaterThan(160);
  });

  it('adds a new branch after a condition', () => {
    const { builder } = mount();
    const id = builder.addStep('delay', { after: 'issues' });
    const g = builder.getValue();
    expect(g.edges.filter((e) => e.from === 'issues').length).toBe(3);
    expect(g.edges.some((e) => e.from === 'issues' && e.to === id)).toBe(true);
  });

  it('adds a step at a point', () => {
    const { builder } = mount();
    const id = builder.addStep('delay', { x: 600, y: 600 });
    expect(builder.getValue().nodes.find((n) => n.id === id)).toMatchObject({ x: 600, y: 600, type: 'delay' });
  });

  it('removes a step and joins the line around it', () => {
    const { builder } = mount();
    builder.removeStep('review');
    const g = builder.getValue();
    expect(g.nodes.some((n) => n.id === 'review')).toBe(false);
    expect(g.edges.some((e) => e.from === 'submitted' && e.to === 'issues')).toBe(true);
  });

  it('connects and disconnects, refusing duplicates', () => {
    const { builder } = mount();
    const id = builder.connect('changes', 'submitted', { label: 'Resubmit', dashed: true });
    expect(id).toBeTruthy();
    expect(builder.connect('changes', 'submitted')).toBeNull();
    builder.disconnect(id!);
    expect(builder.getValue().edges.some((e) => e.id === id)).toBe(false);
  });

  it('undoes and redoes', () => {
    const { builder } = mount();
    builder.removeStep('publish');
    expect(builder.canUndo).toBe(true);
    builder.undo();
    expect(builder.getValue().nodes.some((n) => n.id === 'publish')).toBe(true);
    builder.redo();
    expect(builder.getValue().nodes.some((n) => n.id === 'publish')).toBe(false);
  });

  it('reports changes and selection', () => {
    const onChange = vi.fn();
    const onSelect = vi.fn();
    const { builder } = mount({ onChange, onSelect });
    builder.select('review');
    expect(onSelect).toHaveBeenLastCalledWith('review');
    builder.removeStep('review');
    expect(onChange).toHaveBeenCalled();
    expect(onChange.mock.calls.at(-1)![1].kind).toBe('remove');
  });

  it('does not report a change for setValue', () => {
    const onChange = vi.fn();
    const { builder } = mount({ onChange });
    builder.setValue({ nodes: [], edges: [] });
    expect(onChange).not.toHaveBeenCalled();
    expect(builder.getValue().nodes).toEqual([]);
  });

  it('ignores edits when read-only', () => {
    const { builder, $$ } = mount({ readOnly: true });
    expect(builder.addStep('delay', { after: 'submitted' })).toBe('');
    builder.removeStep('review');
    expect(builder.getValue().nodes.length).toBe(5);
    expect($$('.ewf-item').every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
  });

  it('tidies the layout top-down', () => {
    const { builder } = mount();
    builder.tidy();
    const ys = Object.fromEntries(builder.getValue().nodes.map((n) => [n.id, n.y]));
    expect(ys.submitted).toBeLessThan(ys.review);
    expect(ys.review).toBeLessThan(ys.issues);
    expect(ys.changes).toBe(ys.publish);
  });
});

describe('inspector', () => {
  it('shows the selected step, and renaming updates its card', () => {
    const { builder, $ } = mount({ selected: 'review' });
    const name = $<HTMLInputElement>('.ewf-inspector input')!;
    expect(name.value).toBe('AI review');
    name.value = 'Copy review';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    expect(builder.getValue().nodes.find((n) => n.id === 'review')!.label).toBe('Copy review');
    expect($('[data-node-id="review"]')!.textContent).toContain('Copy review');
  });

  it('lists the step outputs', () => {
    const { $ } = mount({ selected: 'review' });
    expect($('.ewf-inspector')!.textContent).toContain('review.score');
  });

  it('can be turned off', () => {
    const { $ } = mount({ inspector: false, palette: false, minimap: false });
    expect($('.ewf-inspector')).toBeNull();
    expect($('.ewf-palette')).toBeNull();
    expect($('.ewf-minimap')).toBeNull();
  });

  it('takes its words from labels', () => {
    const { $ } = mount({ labels: { searchSteps: 'Schritte suchen' } });
    expect($<HTMLInputElement>('.ewf-search input')!.placeholder).toBe('Schritte suchen');
  });
});

describe('run view', () => {
  const run: WorkflowRun = {
    id: '1',
    label: 'Run #1',
    status: { label: 'Changes requested', tone: 'warning' },
    duration: 1000,
    steps: {
      submitted: { status: 'success', startedAt: 0, duration: 12 },
      review: { status: 'warning', startedAt: 12, duration: 640, summary: '3 issues', output: { items: [{ title: 'Image has no alt text' }] } },
      issues: { status: 'success', startedAt: 652, duration: 2 },
      changes: { status: 'success', startedAt: 654, duration: 300 },
      publish: { status: 'skipped' },
    },
  };

  it('shows statuses, the taken path, a row per step and the first step that needs attention', () => {
    const { builder, $, $$ } = mount({ mode: 'run', run });
    expect(builder.mode).toBe('run');
    expect($('[data-node-id="review"]')!.className).toContain('is-warning');
    expect($('[data-node-id="publish"]')!.className).toContain('is-skipped');
    expect($('.ewf-edge[data-edge-id="e3"]')!.getAttribute('class')).toContain('is-taken');
    expect($('.ewf-edge[data-edge-id="e4"]')!.getAttribute('class')).toContain('is-muted');
    expect($$('.ewf-tr:not(.ewf-tr--head)').length).toBe(5);
    expect(builder.getSelection()).toEqual({ kind: 'node', id: 'review' });
    expect($('.ewf-run')!.textContent).toContain('Image has no alt text');
  });

  it('does not count a loop back to an earlier step as taken', () => {
    const value = graph();
    value.edges.push({ id: 'loop', from: 'changes', to: 'submitted', label: 'Resubmit', dashed: true });
    const { $ } = mount({ value, mode: 'run', run });
    expect($('.ewf-edge[data-edge-id="loop"]')!.getAttribute('class')).toContain('is-muted');
    expect($('.ewf-edge[data-edge-id="e3"]')!.getAttribute('class')).toContain('is-taken');
  });

  it('does not mark a line the run did not take, though both of its ends ran', () => {
    const value = graph();
    value.edges.push({ id: 'short', from: 'review', to: 'changes', label: 'No' });
    const shown = (given: WorkflowRun) => mount({ value, mode: 'run', run: given }).$('.ewf-edge[data-edge-id="short"]')!.getAttribute('class');
    expect(shown({ ...run, edges: { short: 'dead' } })).toContain('is-muted');
    expect(shown({ ...run, edges: { short: 'taken' } })).toContain('is-taken');
    expect(shown(run)).toContain('is-taken');
  });

  it('places waterfall bars by start time and duration', () => {
    const { $ } = mount({ mode: 'run', run });
    const bar = $('.ewf-tr[data-step-id="review"] .ewf-bar') ?? $('.ewf-tr.is-selected .ewf-bar');
    expect(bar!.style.left).toBe('1.2%');
    expect(bar!.style.width).toBe('64%');
  });

  it('opens a new run on its own step that needs attention', () => {
    const { builder } = mount({ mode: 'run', run });
    expect(builder.getSelection()).toEqual({ kind: 'node', id: 'review' });
    builder.setRun({ id: '2', steps: { submitted: { status: 'error', startedAt: 0, duration: 5 } } });
    expect(builder.getSelection()).toEqual({ kind: 'node', id: 'submitted' });
  });

  it('switches back to editing', () => {
    const { builder, $ } = mount({ mode: 'run', run });
    builder.setMode('edit');
    expect($('.ewf-run')).toBeNull();
    expect($('.ewf-palette')).not.toBeNull();
  });
});

describe('formatDuration', () => {
  it('writes short times in ms and the rest in seconds', () => {
    expect(formatDuration(12)).toBe('12 ms');
    expect(formatDuration(640)).toBe('0.64 s');
    expect(formatDuration(2310)).toBe('2.31 s');
    expect(formatDuration(undefined)).toBe('—');
  });
});
