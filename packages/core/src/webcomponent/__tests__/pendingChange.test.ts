import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RichTextEditorElement } from '../RichTextEditor';
import { PluginLoader } from '../../config/PluginLoader';

// content-change waits 100 ms after the last keystroke. A shortcut such as Cmd+S must see the text typed before it,
// and content set by the app must not be followed by a report of what it replaced.

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function mount() {
  const el = document.createElement('editora-editor') as any;
  document.body.appendChild(el);
  for (let i = 0; i < 40 && !el.querySelector('.editora-content'); i++) await wait(25);
  const content = el.querySelector('.editora-content') as HTMLElement;
  await wait(200);
  el.setContent('<p>Hi</p>');
  const changes = vi.fn();
  el.addEventListener('content-change', (event: CustomEvent) => changes(event.detail.html));
  const type = (text: string) => {
    (content.querySelector('p')!.firstChild as Text).appendData(text);
    content.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: text, bubbles: true }));
  };
  return { el, content, changes, type };
}

describe('<editora-editor> and a change still waiting to be reported', () => {
  beforeAll(() => {
    (document as any).execCommand ??= () => false;
    (RichTextEditorElement as any).__globalPluginLoader = new PluginLoader();
    if (!customElements.get('editora-editor')) customElements.define('editora-editor', RichTextEditorElement);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it.each([
    ['Cmd+S', { key: 's', metaKey: true }],
    ['Ctrl+S', { key: 's', ctrlKey: true }],
    ['Escape', { key: 'Escape' }],
  ])('reports it before the page handles %s, once', async (_name, init) => {
    const { el, content, changes, type } = await mount();
    let seen = -1;
    el.addEventListener('keydown', () => { seen = changes.mock.calls.length; });
    type('!');
    expect(changes).not.toHaveBeenCalled();
    content.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }));
    expect(seen).toBe(1);
    await wait(150);
    expect(changes.mock.calls).toEqual([['<p>Hi!</p>']]);
  });

  it('keeps waiting while the user types', async () => {
    const { content, changes, type } = await mount();
    type('!');
    content.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }));
    expect(changes).not.toHaveBeenCalled();
  });

  it('does not report replaced content after setContent()', async () => {
    const { el, changes, type } = await mount();
    type('!');
    el.setContent('<p>Two</p>');
    await wait(150);
    expect(changes).not.toHaveBeenCalled();
  });
});
