// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PasteCleanerPlugin } from '../editora';

// An editor runs the plugin's `init` when it starts and `destroy` when it ends, and starts it again when it is built
// anew or moved. One plugin object can serve several editors on a page.

const EDITOR_PLUGINS = Symbol.for('editora.plugins');

function start(plugin: ReturnType<typeof PasteCleanerPlugin>) {
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', '');
  root.innerHTML = '<div class="rte-content" contenteditable="true"><p>Some text to work on.</p></div>';
  document.body.appendChild(root);
  (root as any)[EDITOR_PLUGINS] = [plugin];
  plugin.init?.();
  const content = root.querySelector<HTMLElement>('.rte-content')!;
  return { root, content, end: () => { plugin.destroy?.(); root.remove(); } };
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('PasteCleanerPlugin and its editors', () => {
  const paste = (content: HTMLElement) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.assign(event, { clipboardData: { getData: (type: string) => (type === 'text/html' ? '<p>x</p>' : '') } });
    content.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('cleans pastes in the editor that is left, and in one started later', () => {
    const plugin = PasteCleanerPlugin({ transform: () => '' });
    const a = start(plugin);
    const b = start(plugin);
    a.end();
    expect(paste(b.content)).toBe(true);
    b.end();
    const c = start(plugin);
    expect(paste(c.content)).toBe(true);
    c.end();
    expect(paste(document.body.appendChild(c.content))).toBe(false);
  });
});
