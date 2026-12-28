// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContentA11yPlugin } from '../editora';

// An editor runs the plugin's `init` when it starts and `destroy` when it ends, and starts it again when it is built
// anew or moved. One plugin object can serve several editors on a page.

const EDITOR_PLUGINS = Symbol.for('editora.plugins');

function start(plugin: ReturnType<typeof ContentA11yPlugin>) {
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', '');
  root.innerHTML = '<div class="rte-content" contenteditable="true"><p>Some text to work on.</p></div>';
  document.body.appendChild(root);
  (root as any)[EDITOR_PLUGINS] = [plugin];
  
  const content = root.querySelector<HTMLElement>('.rte-content')!;
  return { root, content, end: () => { plugin.destroy?.({ editorElement: root }); root.remove(); } };
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('ContentA11yPlugin and its editors', () => {
  it('keeps checking the editor that is left', () => {
    const plugin = ContentA11yPlugin();
    const a = start(plugin);
    const b = start(plugin);
    const result = (editor: typeof a) => plugin.commands!.getContentA11yResult(undefined, { contentElement: editor.content });
    result(a);
    const before = result(b);
    a.end();
    expect(result(b)).toBe(before);
    b.end();
    expect(result(b)).not.toBe(before);
    plugin.destroy?.();
  });
});
