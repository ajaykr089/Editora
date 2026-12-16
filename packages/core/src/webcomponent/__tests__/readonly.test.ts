import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RichTextEditorElement } from '../RichTextEditor';
import { PluginLoader } from '../../config/PluginLoader';

// `readonly` stopped typing but left the toolbar working: a plugin command changes the DOM itself, so the
// engine's readonly check never saw it, and lists, tables, undo and inserts all changed a read-only document.
// A read-only editor now runs only the commands that show or output the document.

const editCommand = vi.fn(() => true);
const printCommand = vi.fn(() => true);

function probePlugin() {
  return {
    name: 'probe',
    toolbar: [
      { id: 'edit', label: 'Edit', command: 'editCommand' },
      { id: 'print', label: 'Print', command: 'print' },
    ],
    commands: { editCommand, print: printCommand },
  };
}

async function mount(attrs: Record<string, string> = {}, config: Record<string, unknown> = {}) {
  const el = document.createElement('editora-editor') as any;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.jsConfig = { plugins: [probePlugin()], ...config };
  el.innerHTML = '<p>hello</p>';
  document.body.appendChild(el);
  for (let i = 0; i < 40 && !el.querySelector('.editora-content'); i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  expect(el.querySelector('.editora-content'), 'editor content element').toBeTruthy();
  const button = (command: string) =>
    el.querySelector(`.editora-toolbar button[data-command="${command}"]`) as HTMLButtonElement;
  return { el, button };
}

describe('<editora-editor readonly>', () => {
  beforeAll(() => {
    (document as any).execCommand ??= () => false;
    (RichTextEditorElement as any).__globalPluginLoader = new PluginLoader();
    if (!customElements.get('editora-editor')) {
      customElements.define('editora-editor', RichTextEditorElement);
    }
  });

  afterEach(() => {
    document.body.innerHTML = '';
    editCommand.mockClear();
    printCommand.mockClear();
  });

  it('disables the editing buttons and keeps the view-only ones', async () => {
    const { button } = await mount({ readonly: '' });
    expect(button('editCommand').disabled).toBe(true);
    expect(button('print').disabled).toBe(false);
  });

  it('runs no editing command, from the toolbar or the API, and still prints', async () => {
    const { el, button } = await mount({ readonly: '' });
    button('editCommand').click();
    expect(el.execCommand('editCommand')).toBe(false);
    expect(editCommand).not.toHaveBeenCalled();

    button('print').click();
    expect(printCommand).toHaveBeenCalled();
  });

  it('follows the attribute when it is added and removed', async () => {
    const { el, button } = await mount();
    expect(button('editCommand').disabled).toBe(false);

    el.setAttribute('readonly', '');
    expect(button('editCommand').disabled).toBe(true);
    expect(el.execCommand('editCommand')).toBe(false);

    el.removeAttribute('readonly');
    expect(button('editCommand').disabled).toBe(false);
    expect(el.execCommand('editCommand')).toBe(true);
    expect(editCommand).toHaveBeenCalledTimes(1);
  });

  it('honours readonly passed through jsConfig', async () => {
    const { el, button } = await mount({}, { readonly: true });
    expect(button('editCommand').disabled).toBe(true);
    expect(el.execCommand('editCommand')).toBe(false);
  });
});
