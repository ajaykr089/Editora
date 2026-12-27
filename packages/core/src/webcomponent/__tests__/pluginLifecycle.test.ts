import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RichTextEditorElement } from '../RichTextEditor';
import { PluginLoader } from '../../config/PluginLoader';
import type { Plugin } from '../../plugins/Plugin';

// A plugin's hooks come in pairs: `init` once for each time an <editora-editor> is built with it, `destroy` once
// when that build goes away. `init` used to run twice for one build (once with { editorElement }, once with
// undefined), and `destroy` never.

type Call = [hook: string, editor: string | undefined];

const idOf = (context: any): string | undefined => context?.editorElement?.id;

function probe(name = 'probe') {
  const calls: Call[] = [];
  const plugin: Plugin = {
    name,
    initialize: () => void calls.push(['initialize', undefined]),
    init: (context?: any) => void calls.push(['init', idOf(context)]),
    destroy: (context?: any) => void calls.push(['destroy', idOf(context)]),
  };
  const count = (hook: string, id?: string) => calls.filter(([h, e]) => h === hook && (id === undefined || e === id)).length;
  return { plugin, calls, count };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function built(el: HTMLElement) {
  for (let i = 0; i < 40 && !el.querySelector('.editora-content'); i++) await sleep(10);
  expect(el.querySelector('.editora-content'), 'editor content element').toBeTruthy();
}

async function mount(id: string, config: Record<string, unknown>, parent: HTMLElement = document.body) {
  const el = document.createElement('editora-editor') as any;
  el.id = id;
  el.jsConfig = config;
  parent.appendChild(el);
  await built(el);
  return el;
}

describe('<editora-editor> plugin hooks', () => {
  beforeAll(() => {
    (document as any).execCommand ??= () => false;
    if (!customElements.get('editora-editor')) customElements.define('editora-editor', RichTextEditorElement);
  });

  beforeEach(() => {
    (RichTextEditorElement as any).__globalPluginLoader = new PluginLoader();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
  });

  it('starts a plugin once, with the editor it belongs to', async () => {
    const { plugin, calls } = probe();
    await mount('a', { plugins: [plugin] });
    expect(calls).toEqual([['initialize', undefined], ['init', 'a']]);
  });

  it('ends it once when the editor is removed', async () => {
    const { plugin, calls, count } = probe();
    const el = await mount('a', { plugins: [plugin] });
    el.remove();
    expect(calls.at(-1)).toEqual(['destroy', 'a']);
    await sleep(30);
    expect([count('init'), count('destroy')]).toEqual([1, 1]);
  });

  it('ends it before setConfig() builds the editor again', async () => {
    const { plugin, calls } = probe();
    const el = await mount('a', { plugins: [plugin] });
    await el.setConfig({ plugins: [plugin], placeholder: 'new' });
    expect(calls.map(([hook]) => hook)).toEqual(['initialize', 'init', 'destroy', 'initialize', 'init']);
  });

  it('ends a plugin that setConfig() leaves out', async () => {
    const kept = probe('kept');
    const dropped = probe('dropped');
    const el = await mount('a', { plugins: [kept.plugin, dropped.plugin] });
    await el.setConfig({ plugins: [kept.plugin] });
    expect([dropped.count('init'), dropped.count('destroy')]).toEqual([1, 1]);
    expect([kept.count('init'), kept.count('destroy')]).toEqual([2, 1]);
  });

  it('pairs the hooks for an attribute that rebuilds the editor', async () => {
    const { plugin, count } = probe();
    const el = await mount('a', { plugins: [plugin] });
    el.setAttribute('toolbar-sticky', 'true');
    await sleep(60);
    await built(el);
    expect([count('init'), count('destroy')]).toEqual([2, 1]);
  });

  it('pairs the hooks when the element is moved in the page', async () => {
    const { plugin, count } = probe();
    const el = await mount('a', { plugins: [plugin] });
    const other = document.body.appendChild(document.createElement('section'));
    other.appendChild(el);
    await built(el);
    expect([count('init'), count('destroy')]).toEqual([2, 1]);
    el.remove();
    expect([count('init'), count('destroy')]).toEqual([2, 2]);
  });

  it('does not end a plugin of a build that never finished', async () => {
    const { plugin, calls } = probe();
    const el = document.createElement('editora-editor') as any;
    el.jsConfig = { plugins: [plugin] };
    document.body.appendChild(el);
    el.remove();
    await sleep(60);
    expect(calls).toEqual([]);
  });

  it('ends it once when the API destroys the editor and the element is removed after', async () => {
    const { plugin, count } = probe();
    const el = await mount('a', { plugins: [plugin] });
    el.getAPI().destroy();
    el.remove();
    expect(count('destroy')).toBe(1);
  });

  it('names the editor that goes away when two editors share one plugin object', async () => {
    const { plugin, calls } = probe();
    const a = await mount('a', { plugins: [plugin] });
    const b = await mount('b', { plugins: [plugin] });
    a.remove();
    expect(calls.filter(([hook]) => hook === 'destroy')).toEqual([['destroy', 'a']]);
    b.remove();
    expect(calls.filter(([hook]) => hook === 'destroy')).toEqual([['destroy', 'a'], ['destroy', 'b']]);
  });

  it('runs destroy while the text is still there, and keeps what the user typed', async () => {
    let seen: string | null | undefined;
    const plugin: Plugin = {
      name: 'reader',
      destroy: (context?: any) => {
        const content = context.editorElement.querySelector('.editora-content') as HTMLElement;
        seen = content?.textContent;
        content.innerHTML = '';
      },
    };
    const el = await mount('a', { plugins: [plugin] });
    el.setContent('<p>typed</p>');
    await el.setConfig({ plugins: [plugin] });
    expect(seen).toBe('typed');
    expect(el.getContent()).toBe('<p>typed</p>');
  });

  it('goes on when a hook throws or rejects', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const last = probe('last');
    const el = await mount('a', {
      plugins: [
        { name: 'throws', destroy: () => { throw new Error('no'); } },
        { name: 'rejects', destroy: () => Promise.reject(new Error('later')) },
        last.plugin,
      ],
    });
    el.remove();
    await sleep(10);
    expect(last.count('destroy')).toBe(1);
    expect(el.querySelector('.editora-content')).toBeNull();
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});
