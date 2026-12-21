import { afterEach, describe, expect, it } from 'vitest';
import { TrackChangesPlugin, type TrackChangesPluginOptions } from '../TrackChangesPlugin.native';
import { EDITOR_PLUGINS } from '../../../shared/editorPlugins';

// Deciding one change at a time (the review card and the single-change commands) and the reviewer role.

const INS = (author: string, text: string) =>
  `<span class="rte-track-insert" data-track-change="insert" contenteditable="false" data-track-author="${author}">${text}</span>`;
const DEL = (author: string, html: string) =>
  `<span class="rte-track-delete" data-track-change="delete" contenteditable="false" data-track-author="${author}">${html}</span>`;

function editor(html: string, options: TrackChangesPluginOptions = { author: 'Bob' }) {
  const plugin = TrackChangesPlugin({ includeTimestamp: false, ...options });
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', 'true');
  (root as any)[EDITOR_PLUGINS] = [plugin];
  const content = document.createElement('div');
  content.className = 'rte-content';
  content.setAttribute('contenteditable', 'true');
  content.innerHTML = html;
  root.appendChild(content);
  document.body.appendChild(root);
  const context = { contentElement: content };
  const run = (command: string, value?: unknown) => (plugin.commands as any)[command](value, context);
  return { content, plugin, run };
}

const card = () => document.querySelector('.rte-track-card') as HTMLElement | null;
const buttons = () => Array.from(card()?.querySelectorAll('button') ?? []).map((button) => button.textContent);

function caretAt(node: Node, offset: number) {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

afterEach(() => {
  card()?.remove();
  document.body.innerHTML = '';
});

describe('deciding one change', () => {
  it('accepts and rejects a single change, leaving the others', () => {
    const { content, run } = editor(`<p>a${INS('Ana', 'b')}c${DEL('Cy', 'd')}e${INS('Ana', 'f')}</p>`);
    const [first, , last] = Array.from(content.querySelectorAll('[data-track-change]')) as HTMLElement[];
    expect(run('acceptTrackChange', first)).toBe(true);
    expect(run('rejectTrackChange', last)).toBe(true);
    expect(content.innerHTML).toBe(`<p>abc${DEL('Cy', 'd')}e</p>`);
  });

  it('decides the change at the caret when no change is given', () => {
    const { content, run } = editor(`<p>a${DEL('Cy', 'bc')}d</p>`);
    caretAt(content.querySelector('p')!, 2);
    expect(run('rejectTrackChange')).toBe(true);
    expect(content.innerHTML).toBe('<p>abcd</p>');
  });

  it('removes a paragraph whose whole content was an accepted deletion', () => {
    const { content, run } = editor(`<p>keep</p><p>${DEL('Cy', 'gone')}</p>`);
    run('acceptTrackChange', content.querySelector('.rte-track-delete'));
    expect(content.innerHTML).toBe('<p>keep</p>');
  });

  it('reports each decision with who made the change and who decided it', () => {
    const { content, run } = editor(`<p>a${INS('Ana', 'b')}</p>`);
    const events: any[] = [];
    content.addEventListener('editora:track-change-resolved', (event) => events.push((event as CustomEvent).detail));
    run('acceptTrackChange', content.querySelector('.rte-track-insert'));
    expect(events).toEqual([{ action: 'accept', kind: 'insert', author: 'Ana', time: null, text: 'b', resolvedBy: 'Bob' }]);
  });
});

describe('review card', () => {
  it('opens on clicking a change and shows who made it', () => {
    const { content } = editor(`<p>a${INS('Ana', 'quick')}</p>`);
    (content.querySelector('.rte-track-insert') as HTMLElement).click();
    expect(card()).not.toBeNull();
    expect(card()!.getAttribute('role')).toBe('dialog');
    expect(card()!.getAttribute('aria-label')).toBe('Insertion by Ana');
    expect(card()!.textContent).toContain('Ana');
    expect(card()!.textContent).toContain('quick');
    expect(buttons()).toEqual(['Accept', 'Reject']);
  });

  it('accepts from the card', () => {
    const { content } = editor(`<p>a${INS('Ana', 'quick')}</p>`);
    (content.querySelector('.rte-track-insert') as HTMLElement).click();
    (card()!.querySelector('.rte-track-card__button--accept') as HTMLButtonElement).click();
    expect(content.innerHTML).toBe('<p>aquick</p>');
    expect(card()).toBeNull();
  });

  it('closes on Escape', () => {
    const { content } = editor(`<p>a${INS('Ana', 'quick')}</p>`);
    (content.querySelector('.rte-track-insert') as HTMLElement).click();
    card()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(card()).toBeNull();
  });

  it('steps through changes in order and focuses the first button', () => {
    const { content, run } = editor(`<p>${INS('Ana', 'one')} two ${DEL('Cy', 'three')}</p>`);
    caretAt(content.querySelector('p')!, 0);
    expect(run('nextTrackChange')).toBe(true);
    expect(card()!.getAttribute('aria-label')).toBe('Insertion by Ana');
    expect(document.activeElement?.textContent).toBe('Accept');
    run('nextTrackChange');
    expect(card()!.getAttribute('aria-label')).toBe('Deletion by Cy');
    run('nextTrackChange');
    expect(card()!.getAttribute('aria-label')).toBe('Insertion by Ana');
    run('previousTrackChange');
    expect(card()!.getAttribute('aria-label')).toBe('Deletion by Cy');
  });

  it('opens even when tracking is off, since reviewing is not editing', () => {
    const { content } = editor(`<p>a${INS('Ana', 'quick')}</p>`);
    expect(content.hasAttribute('data-track-changes')).toBe(false);
    (content.querySelector('.rte-track-insert') as HTMLElement).click();
    expect(card()).not.toBeNull();
  });
});

describe('reviewer role', () => {
  const reviewer: TrackChangesPluginOptions = { author: 'Rae', role: 'reviewer' };

  it('tracks every edit and cannot turn tracking off', () => {
    const { content, run } = editor('<p>ab</p>', reviewer);
    expect(run('toggleTrackChanges')).toBe(true);
    expect(content.getAttribute('data-track-changes')).toBe('true');
    caretAt(content.querySelector('p')!.firstChild!, 1);
    content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: 'X', bubbles: true, cancelable: true }));
    expect(content.innerHTML).toBe(`<p>a${INS('Rae', 'X')}b</p>`);
  });

  it("cannot accept, or reject someone else's change", () => {
    const { content, run } = editor(`<p>a${INS('Ana', 'b')}</p>`, reviewer);
    const before = content.innerHTML;
    expect(run('acceptAllTrackChanges')).toBe(false);
    expect(run('rejectAllTrackChanges')).toBe(false);
    expect(run('acceptTrackChange', content.querySelector('.rte-track-insert'))).toBe(false);
    expect(run('rejectTrackChange', content.querySelector('.rte-track-insert'))).toBe(false);
    expect(content.innerHTML).toBe(before);
  });

  it('can withdraw their own suggestion', () => {
    const { content, run } = editor(`<p>a${INS('Rae', 'b')}${INS('Ana', 'c')}</p>`, reviewer);
    expect(run('rejectAllTrackChanges')).toBe(true);
    expect(content.innerHTML).toBe(`<p>a${INS('Ana', 'c')}</p>`);
  });

  it("shows Withdraw on their own change and no buttons on someone else's", () => {
    const { content } = editor(`<p>a${INS('Rae', 'b')}${INS('Ana', 'c')}</p>`, reviewer);
    (content.querySelector('[data-track-author="Rae"]') as HTMLElement).click();
    expect(buttons()).toEqual(['Withdraw']);
    (content.querySelector('[data-track-author="Ana"]') as HTMLElement).click();
    expect(buttons()).toEqual([]);
    expect(card()!.textContent).toContain('An editor decides this change.');
  });

  it('has no toggle or accept/reject-all buttons in the toolbar', () => {
    const { plugin } = editor('<p>a</p>', reviewer);
    const commands = (plugin.toolbar![0] as any).items.map((item: any) => item.command);
    expect(commands).toEqual(['previousTrackChange', 'nextTrackChange']);
  });
});
