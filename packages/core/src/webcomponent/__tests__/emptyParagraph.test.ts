import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { RichTextEditorElement } from '../RichTextEditor';
import { PluginLoader } from '../../config/PluginLoader';

// An editor with a placeholder is kept truly empty so the placeholder shows. Typing into it put the first line
// at the root, outside any paragraph ("Hello <b>bold</b><p>Second line</p>"), which is what a form then
// submitted. The React editor already started a paragraph first; the web component now does too.

async function mount(attrs: Record<string, string> = {}) {
  const el = document.createElement('editora-editor') as any;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.jsConfig = { plugins: [] };
  document.body.appendChild(el);
  for (let i = 0; i < 40 && !el.querySelector('.editora-content'); i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  const content = el.querySelector('.editora-content') as HTMLElement;
  expect(content).toBeTruthy();
  return { el, content };
}

const beforeInput = (target: HTMLElement, inputType: string) =>
  target.dispatchEvent(new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true }));

describe('<editora-editor> empty state', () => {
  beforeAll(() => {
    (document as any).execCommand ??= () => false;
    (RichTextEditorElement as any).__globalPluginLoader = new PluginLoader();
    if (!customElements.get('editora-editor')) customElements.define('editora-editor', RichTextEditorElement);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('starts a paragraph, with the caret in it, before the first character is typed', async () => {
    const { content } = await mount({ placeholder: 'Write…' });
    expect(content.innerHTML).toBe('');

    beforeInput(content, 'insertText');
    expect(content.innerHTML).toBe('<p><br></p>');
    const range = window.getSelection()!.getRangeAt(0);
    expect(range.startContainer).toBe(content.firstChild);
  });

  it('does the same for Enter and for composed (IME) text', async () => {
    for (const type of ['insertParagraph', 'insertCompositionText']) {
      const { content } = await mount({ placeholder: 'Write…' });
      beforeInput(content, type);
      expect(content.innerHTML).toBe('<p><br></p>');
      document.body.innerHTML = '';
    }
  });

  it('leaves existing content alone', async () => {
    const { content } = await mount();
    content.innerHTML = '<h2>Title</h2>';
    beforeInput(content, 'insertText');
    expect(content.innerHTML).toBe('<h2>Title</h2>');
  });

  it('does not add a paragraph for a deletion', async () => {
    const { content } = await mount({ placeholder: 'Write…' });
    beforeInput(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe('');
  });

  it('shows the placeholder again once everything is deleted', async () => {
    const { content } = await mount({ placeholder: 'Write…' });
    content.innerHTML = '<p><br></p>';
    content.dispatchEvent(new Event('input', { bubbles: true }));
    expect(content.innerHTML).toBe('');
  });

  it('keeps an empty paragraph when the placeholder is turned off', async () => {
    const { content } = await mount({ placeholder: '' });
    content.innerHTML = '<p><br></p>';
    content.dispatchEvent(new Event('input', { bubbles: true }));
    expect(content.innerHTML).toBe('<p><br></p>');
  });
});
