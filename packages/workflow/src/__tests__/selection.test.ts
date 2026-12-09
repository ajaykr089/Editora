import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkflowBuilder, editorialStepTypes, type WorkflowGraph } from '../index';

const graph = (): WorkflowGraph => ({
  nodes: [
    { id: 'start', type: 'document-submitted', x: 0, y: 0 },
    { id: 'review', type: 'ai-review', x: 0, y: 112 },
    { id: 'publish', type: 'publish-cms', x: 0, y: 224 },
    { id: 'mail', type: 'send-email', x: 400, y: 224 },
  ],
  edges: [
    { id: 'e1', from: 'start', to: 'review' },
    { id: 'e2', from: 'review', to: 'publish', label: 'Approved' },
    { id: 'e3', from: 'review', to: 'mail' },
  ],
});

const hosts: HTMLElement[] = [];
function mount(options: ConstructorParameters<typeof WorkflowBuilder>[1] = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  hosts.push(host);
  const builder = new WorkflowBuilder(host, { value: graph(), stepTypes: editorialStepTypes, ...options });
  const root = builder.shadowRoot;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const card = (id: string) => $(`[data-node-id="${id}"]`)!;
  const pointer = (el: Element, type: string, init: MouseEventInit = {}) =>
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true, cancelable: true, button: 0, ...init }));
  const key = (el: Element, k: string, init: KeyboardEventInit = {}) =>
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, ...init }));
  const click = (id: string, init: MouseEventInit = {}) => {
    pointer(card(id), 'pointerdown', init);
    pointer(card(id), 'pointerup', init);
  };
  return { builder, host, root, $, $$, card, pointer, key, click };
}

function clipboardEvent(type: 'copy' | 'cut' | 'paste', data: Record<string, string> = {}) {
  const store = { ...data };
  const ev = new Event(type, { bubbles: true, composed: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(ev, 'clipboardData', {
    value: { getData: (t: string) => store[t] ?? '', setData: (t: string, v: string) => void (store[t] = v) },
  });
  return { ev, store };
}

afterEach(() => {
  for (const h of hosts.splice(0)) h.remove();
});

describe('selecting several steps', () => {
  it('adds steps with Shift- or ⌘-click, reports them, and shows them together in the panel', () => {
    const { builder, card, click, $, $$ } = mount();
    const seen: string[][] = [];
    builder.on('select', ({ ids }) => seen.push(ids));
    click('review');
    click('publish', { shiftKey: true });
    click('mail', { metaKey: true });
    expect(builder.getSelectedSteps()).toEqual(['review', 'publish', 'mail']);
    expect(seen.at(-1)).toEqual(['review', 'publish', 'mail']);
    expect(['review', 'publish', 'mail'].every((id) => card(id).classList.contains('is-selected'))).toBe(true);
    expect($('.ewf-insp-title')?.textContent).toBe('3 steps selected');
    expect($$('.ewf-group-item').map((b) => b.textContent)).toEqual(['AI review', 'Publish to CMS', 'Send email']);
    // Shift-click again takes one out; a plain click selects just that one.
    click('publish', { shiftKey: true });
    expect(builder.getSelectedSteps()).toEqual(['review', 'mail']);
    click('mail');
    expect(builder.getSelectedSteps()).toEqual(['mail']);
    expect($('.ewf-insp-title')).toBeInstanceOf(HTMLInputElement);
  });

  it('selects everything with ⌘A, moves the selection with the arrows, and deletes it in one undo step', () => {
    const { builder, card, key } = mount();
    builder.select('review');
    key(card('review'), 'a', { metaKey: true });
    expect(builder.getSelectedSteps()).toHaveLength(4);
    builder.selectSteps(['review', 'mail']);
    key(card('review'), 'ArrowRight', { shiftKey: true });
    const value = builder.getValue();
    expect(value.nodes.find((n) => n.id === 'review')?.x).toBe(16);
    expect(value.nodes.find((n) => n.id === 'mail')?.x).toBe(416);
    expect(value.nodes.find((n) => n.id === 'publish')?.x).toBe(0);
    key(card('review'), 'Delete');
    expect(builder.getValue().nodes.map((n) => n.id)).toEqual(['start', 'publish']);
    expect(builder.getValue().edges).toEqual([]);
    builder.undo();
    expect(builder.getValue().nodes.map((n) => n.id)).toEqual(['start', 'review', 'publish', 'mail']);
    expect(builder.getValue().edges).toHaveLength(3);
  });

  it('drags all selected steps together', () => {
    const { builder, card, pointer, click } = mount();
    builder.selectSteps(['review', 'mail']);
    const changes: string[][] = [];
    builder.on('change', ({ change }) => changes.push(change.ids ?? []));
    pointer(card('review'), 'pointerdown', { clientX: 100, clientY: 100 });
    pointer(card('review'), 'pointermove', { clientX: 140, clientY: 120 });
    pointer(card('review'), 'pointerup', { clientX: 140, clientY: 120 });
    const value = builder.getValue();
    const z = (builder as unknown as { view: { zoom: number } }).view.zoom;
    expect(value.nodes.find((n) => n.id === 'review')!.x).toBeCloseTo(Math.round(40 / z / 4) * 4, 0);
    expect(value.nodes.find((n) => n.id === 'mail')!.x - 400).toBe(value.nodes.find((n) => n.id === 'review')!.x);
    expect(changes.at(-1)).toEqual(['review', 'mail']);
    expect(builder.getSelectedSteps()).toEqual(['review', 'mail']);
    click('mail');
    expect(builder.getSelectedSteps()).toEqual(['mail']);
  });

  it('draws a selection box with Shift-drag on the canvas', () => {
    const { builder, $, pointer } = mount();
    const view = (builder as unknown as { view: { x: number; y: number; zoom: number } }).view;
    const toClient = (x: number, y: number) => ({ clientX: x * view.zoom + view.x, clientY: y * view.zoom + view.y });
    const vp = $('.ewf-viewport')!;
    // Around the two lower steps only.
    pointer(vp, 'pointerdown', { shiftKey: true, ...toClient(-20, 200) });
    pointer(vp, 'pointermove', { shiftKey: true, ...toClient(700, 300) });
    expect($('.ewf-marquee')).not.toBeNull();
    pointer(vp, 'pointerup', { shiftKey: true, ...toClient(700, 300) });
    expect($('.ewf-marquee')).toBeNull();
    expect(builder.getSelectedSteps()).toEqual(['publish', 'mail']);
  });
});

describe('copy and paste', () => {
  it('copies the steps and the lines between them, and pastes copies next to them', () => {
    const { builder } = mount();
    const text = builder.copySteps(['review', 'publish'])!;
    const data = JSON.parse(text);
    expect(data.nodes.map((n: { id: string }) => n.id)).toEqual(['review', 'publish']);
    expect(data.edges.map((e: { id: string }) => e.id)).toEqual(['e2']);
    const ids = builder.pasteSteps(text);
    expect(ids).toHaveLength(2);
    const value = builder.getValue();
    const [a, b] = ids.map((id) => value.nodes.find((n) => n.id === id)!);
    expect([a.type, a.x, a.y]).toEqual(['ai-review', 32, 144]);
    expect([b.type, b.x, b.y]).toEqual(['publish-cms', 32, 256]);
    expect(value.edges.find((e) => e.from === a.id && e.to === b.id)?.label).toBe('Approved');
    expect(builder.getSelectedSteps()).toEqual(ids);
    // A second paste goes a little further, and one undo takes each paste back.
    const again = builder.pasteSteps(text);
    expect(builder.getValue().nodes.find((n) => n.id === again[0])!.x).toBe(64);
    builder.undo();
    expect(builder.getValue().nodes).toHaveLength(6);
  });

  it('pastes into another builder, leaves out unknown step types, and ignores other text', () => {
    const one = mount();
    const two = mount({ value: { nodes: [], edges: [] }, stepTypes: editorialStepTypes.filter((t) => t.type !== 'send-email') });
    const text = one.builder.copySteps(['publish', 'mail'])!;
    expect(two.builder.pasteSteps(text).length).toBe(1);
    expect(two.builder.getValue().nodes.map((n) => n.type)).toEqual(['publish-cms']);
    expect(two.builder.pasteSteps('hello')).toEqual([]);
    expect(two.builder.pasteSteps('{"nodes":[]}')).toEqual([]);
    const ro = mount({ readOnly: true });
    expect(ro.builder.pasteSteps(text)).toEqual([]);
    expect(ro.builder.copySteps(['publish'])).not.toBeNull();
  });

  it('uses the clipboard events for ⌘C, ⌘X and ⌘V, and leaves text fields alone', () => {
    const { builder, card, $ } = mount();
    builder.selectSteps(['review', 'publish']);
    // As in a browser: focus is on a step inside the shadow root, the event goes to the page.
    card('review').focus();
    const copy = clipboardEvent('copy');
    document.body.dispatchEvent(copy.ev);
    expect(copy.ev.defaultPrevented).toBe(true);
    expect(JSON.parse(copy.store['text/plain']).nodes).toHaveLength(2);
    expect(copy.store['application/x-editora-workflow+json']).toBe(copy.store['text/plain']);

    const paste = clipboardEvent('paste', { 'text/plain': copy.store['text/plain'] });
    card('review').focus();
    document.body.dispatchEvent(paste.ev);
    expect(paste.ev.defaultPrevented).toBe(true);
    expect(builder.getValue().nodes).toHaveLength(6);

    builder.selectSteps(['mail']);
    card('mail').focus();
    const cut = clipboardEvent('cut');
    document.body.dispatchEvent(cut.ev);
    expect(builder.getValue().nodes.some((n) => n.id === 'mail')).toBe(false);

    builder.select('review');
    const input = $<HTMLInputElement>('.ewf-insp-title')!;
    input.focus();
    const inField = clipboardEvent('paste', { 'text/plain': copy.store['text/plain'] });
    document.body.dispatchEvent(inField.ev);
    expect(inField.ev.defaultPrevented).toBe(false);
    expect(builder.getValue().nodes).toHaveLength(5);
    // Nor does a paste anywhere else on the page reach the builder.
    input.blur();
    const elsewhere = clipboardEvent('paste', { 'text/plain': copy.store['text/plain'] });
    document.body.dispatchEvent(elsewhere.ev);
    expect(builder.getValue().nodes).toHaveLength(5);
  });

  it('stops listening to the page once destroyed', () => {
    const { builder, card } = mount();
    builder.select('review');
    card('review').focus();
    builder.destroy();
    const copy = clipboardEvent('copy');
    document.body.dispatchEvent(copy.ev);
    expect(copy.ev.defaultPrevented).toBe(false);
  });

  it('duplicates the selected steps with ⌘D, lines included', () => {
    const { builder, card, key } = mount();
    builder.selectSteps(['review', 'publish']);
    key(card('review'), 'd', { metaKey: true });
    const value = builder.getValue();
    expect(value.nodes).toHaveLength(6);
    const ids = builder.getSelectedSteps();
    expect(value.nodes.filter((n) => ids.includes(n.id)).map((n) => [n.x, n.y])).toEqual([[24, 136], [24, 248]]);
    expect(value.edges.some((e) => e.from === ids[0] && e.to === ids[1])).toBe(true);
  });
});

describe('right-click menu', () => {
  it('offers the step commands on a step and does them', () => {
    const { builder, card, pointer, $$ } = mount();
    pointer(card('publish'), 'contextmenu');
    expect(builder.getSelectedSteps()).toEqual(['publish']);
    const labels = $$('.ewf-menu-item').map((i) => i.firstChild?.textContent);
    expect(labels).toEqual(['Open settings', 'Duplicate', 'Turn off', 'Copy', 'Cut', 'Delete']);
    $$('.ewf-menu-item').find((i) => i.textContent?.startsWith('Delete'))!.click();
    expect(builder.getValue().nodes.some((n) => n.id === 'publish')).toBe(false);
  });

  it('works on all selected steps, and offers Paste on the canvas once something was copied', () => {
    const { builder, card, pointer, $, $$ } = mount();
    builder.selectSteps(['review', 'publish']);
    pointer(card('review'), 'contextmenu');
    expect($('.ewf-menu-title')?.textContent).toBe('2 steps selected');
    expect(builder.getSelectedSteps()).toEqual(['review', 'publish']);
    $$('.ewf-menu-item').find((i) => i.textContent?.startsWith('Copy'))!.click();
    pointer($('.ewf-viewport')!, 'contextmenu', { clientX: 50, clientY: 50 });
    const paste = $$('.ewf-menu-item').find((i) => i.textContent?.startsWith('Paste'))!;
    expect(paste.getAttribute('aria-disabled')).toBeNull();
    paste.click();
    expect(builder.getValue().nodes).toHaveLength(6);
  });

  it('greys out Paste with nothing copied, and opens from the keyboard', () => {
    const { card, key, $, $$, root } = mount();
    const vp = $('.ewf-viewport')!;
    key(vp, 'F10', { shiftKey: true });
    expect($$('.ewf-menu-item').find((i) => i.textContent?.startsWith('Paste'))!.getAttribute('aria-disabled')).toBe('true');
    // The first item that can be used gets the focus.
    expect(root.activeElement?.textContent).toMatch(/^Add a note/);
    key(root.activeElement!, 'Escape');
    expect($('.ewf-menu')).toBeNull();
    card('review').focus();
    key(card('review'), 'ContextMenu');
    expect(root.activeElement?.textContent).toMatch(/^Open settings/);
    key(root.activeElement!, 'Escape');
    expect(root.activeElement).toBe(card('review'));
  });

  it('only offers what a read-only builder allows', () => {
    const { card, pointer, $$ } = mount({ readOnly: true });
    pointer(card('review'), 'contextmenu');
    const enabled = $$('.ewf-menu-item:not(.is-disabled)').map((i) => i.firstChild?.textContent);
    expect(enabled).toEqual(['Open settings', 'Copy']);
  });
});

describe('select events', () => {
  it('lists one id for a single step and none for a line', () => {
    const { builder } = mount();
    const spy = vi.fn();
    builder.on('select', spy);
    builder.select('review');
    builder.select('e1');
    expect(spy.mock.calls.map(([d]) => d)).toEqual([
      { id: 'review', kind: 'node', ids: ['review'] },
      { id: 'e1', kind: 'edge', ids: [] },
    ]);
  });
});

describe('keyboard shortcuts sheet', () => {
  it('opens with ? on the canvas, keeps focus inside, and returns it on Escape', () => {
    const { card, key, $, $$, root } = mount();
    card('review').focus();
    key(card('review'), '?');
    const dialog = $('.ewf-keys')!;
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(root.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe('Keyboard shortcuts');
    expect($$('.ewf-keys-list dt').length).toBeGreaterThan(10);
    expect(root.activeElement?.getAttribute('aria-label')).toBe('Close');
    key(root.activeElement!, 'Tab');
    expect(root.activeElement?.getAttribute('aria-label')).toBe('Close');
    key(root.activeElement!, 'Escape');
    expect($('.ewf-keys')).toBeNull();
    expect(root.activeElement).toBe(card('review'));
  });

  it('is in the canvas menu, and ? in a text field just types', () => {
    const { builder, pointer, key, $, $$ } = mount();
    pointer($('.ewf-viewport')!, 'contextmenu', { clientX: 10, clientY: 10 });
    $$('.ewf-menu-item').find((i) => i.textContent?.startsWith('Keyboard shortcuts'))!.click();
    expect($('.ewf-keys')).not.toBeNull();
    $<HTMLButtonElement>('.ewf-keys [aria-label="Close"]')!.click();
    builder.select('review');
    key($('.ewf-insp-title')!, '?');
    expect($('.ewf-keys')).toBeNull();
  });
});
