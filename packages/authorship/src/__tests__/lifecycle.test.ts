// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthorshipPlugin } from '../editora';

// An editor runs the plugin's `init` when it starts and `destroy` when it ends, and starts it again when it is built
// anew or moved. One plugin object can serve several editors on a page.

const EDITOR_PLUGINS = Symbol.for('editora.plugins');

function start(plugin: ReturnType<typeof AuthorshipPlugin>) {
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

describe('AuthorshipPlugin and its editors', () => {
  const focus = (content: HTMLElement) => content.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

  it('records in the editor that is left, and in one started later', () => {
    const onReady = vi.fn();
    const plugin = AuthorshipPlugin({ onReady });
    const a = start(plugin);
    const b = start(plugin);
    focus(a.content);
    focus(b.content);
    expect(onReady).toHaveBeenCalledTimes(2);
    a.end();
    expect(a.root.hasAttribute('data-eda-recording')).toBe(false);
    expect(b.root.getAttribute('data-eda-recording')).toBe('true');
    b.end();
    const c = start(plugin);
    focus(c.content);
    expect(c.root.getAttribute('data-eda-recording')).toBe('true');
    c.end();
  });

  it('keeps the record when a React render makes the plugin again', () => {
    const onReady = vi.fn();
    const first = AuthorshipPlugin({ onReady });
    const a = start(first);
    focus(a.content);
    const second = AuthorshipPlugin({ onReady });
    (a.root as any)[EDITOR_PLUGINS] = [second];
    first.destroy?.({ editorElement: a.root });
    second.init?.();
    focus(a.content);
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(a.root.getAttribute('data-eda-recording')).toBe('true');
    second.destroy?.({ editorElement: a.root });
    expect(a.root.hasAttribute('data-eda-recording')).toBe(false);
  });
});
