import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MentionPlugin } from '../MentionPlugin.native';

// Two editors on a page, each with its own MentionPlugin and list. The first instance used to attach itself,
// with its own list, to every editor on the page, and destroying either instance detached them all.

const EDITOR_PLUGINS = Symbol.for('editora.plugins');

const place = (node: Node, offset: number) => {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
};
const shownLabels = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.rte-mention-panel.show [role="option"]')).map((option) =>
    option.textContent?.trim(),
  );

function editorWith(id: string, plugins: unknown[]) {
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', '');
  root.innerHTML = `<div class="rte-content" contenteditable="true"><p id="${id}-line"></p></div>`;
  (root as any)[EDITOR_PLUGINS] = plugins;
  document.body.appendChild(root);
  return root.querySelector('.rte-content') as HTMLElement;
}

async function typeTrigger(editor: HTMLElement, lineId: string) {
  editor.focus();
  editor.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  const text = document.createTextNode('@');
  document.getElementById(lineId)!.appendChild(text);
  place(text, 1);
  editor.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(shownLabels().length).toBeGreaterThan(0));
  return shownLabels();
}

let pluginA: ReturnType<typeof MentionPlugin>;
let pluginB: ReturnType<typeof MentionPlugin>;
let editorA: HTMLElement;
let editorB: HTMLElement;

beforeEach(() => {
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, writable: true, value: () => [] });
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, writable: true, value: () => new DOMRect() });
  HTMLElement.prototype.scrollIntoView = () => {};
  pluginA = MentionPlugin({ minChars: 0, items: [{ id: 'a', label: 'Person A' }] });
  pluginB = MentionPlugin({ minChars: 0, items: [{ id: 'b', label: 'Person B' }] });
  editorA = editorWith('a', [pluginA]);
  editorB = editorWith('b', [pluginB]);
  pluginA.init?.({} as never);
  pluginB.init?.({} as never);
});

afterEach(() => {
  pluginA.destroy?.();
  pluginB.destroy?.();
  delete (Range.prototype as any).getClientRects;
  delete (Range.prototype as any).getBoundingClientRect;
  document.body.innerHTML = '';
});

describe('mentions in two editors', () => {
  it('suggest each editor’s own list', async () => {
    expect(await typeTrigger(editorB, 'b-line')).toEqual(['Person B']);
    // jsdom does not blur one contenteditable when another takes the focus, so close B's list as a user would.
    editorB.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(await typeTrigger(editorA, 'a-line')).toEqual(['Person A']);
  });

  it('keep working in one editor when the other editor’s plugin is destroyed', async () => {
    await typeTrigger(editorA, 'a-line');
    editorA.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await typeTrigger(editorB, 'b-line');
    editorB.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    pluginA.destroy?.();
    document.getElementById('b-line')!.textContent = '';
    expect(await typeTrigger(editorB, 'b-line')).toEqual(['Person B']);
  });

  it('stay out of an editor that does not use them', async () => {
    const plain = editorWith('plain', []);
    plain.focus();
    plain.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    const text = document.createTextNode('@');
    document.getElementById('plain-line')!.appendChild(text);
    place(text, 1);
    plain.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(shownLabels()).toEqual([]);
  });
});
