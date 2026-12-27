// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIReviewPlugin } from '../editora';

// An editor runs the plugin's `init` when it starts and `destroy` when it ends, and starts it again when it is built
// anew or moved. One plugin object can serve several editors on a page.

const EDITOR_PLUGINS = Symbol.for('editora.plugins');

function start(plugin: ReturnType<typeof AIReviewPlugin>) {
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', '');
  root.innerHTML = '<div class="rte-content" contenteditable="true"><p>Some text to work on.</p></div>';
  document.body.appendChild(root);
  (root as any)[EDITOR_PLUGINS] = [plugin];
  plugin.init?.();
  const content = root.querySelector<HTMLElement>('.rte-content')!;
  return { root, content, end: () => { plugin.destroy?.({ editorElement: root }); root.remove(); } };
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('AIReviewPlugin and its editors', () => {
  const press = (content: HTMLElement) => {
    const event = new KeyboardEvent('keydown', { key: 'j', ctrlKey: true, shiftKey: false, bubbles: true, cancelable: true });
    content.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('answers the shortcut in the editor that is left, and in one started later', () => {
    const plugin = AIReviewPlugin({ shortcut: 'Ctrl-j' });
    const a = start(plugin);
    const b = start(plugin);
    a.end();
    expect(press(b.content)).toBe(true);
    b.end();
    const c = start(plugin);
    expect(press(c.content)).toBe(true);
    c.end();
    expect(press(document.body.appendChild(c.content))).toBe(false);
  });

  it('leaves editors that use another instance to that one', () => {
    const first = start(AIReviewPlugin({ shortcut: 'Ctrl-j' }));
    const other = start(AIReviewPlugin({ shortcut: false }));
    expect(press(other.content)).toBe(false);
    first.end();
    other.end();
  });
});
