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

/** WebKit puts typed text where the caret was before `beforeinput`: in front of the paragraph made there. */
function typeLikeSafari(content: HTMLElement, data: string) {
  content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data, bubbles: true, cancelable: true }));
  const text = document.createTextNode(data);
  content.prepend(text);
  window.getSelection()!.collapse(text, data.length);
  content.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data, bubbles: true }));
  return text;
}

const compose = (content: HTMLElement, type: string, inputType = 'insertCompositionText') =>
  content.dispatchEvent(
    type === 'input'
      ? new InputEvent('input', { inputType, bubbles: true, isComposing: true })
      : new CompositionEvent(type, { bubbles: true })
  );

describe('<editora-editor> empty state', () => {
  beforeAll(() => {
    (document as any).execCommand ??= () => false;
    (RichTextEditorElement as any).__globalPluginLoader = new PluginLoader();
    if (!customElements.get('editora-editor')) customElements.define('editora-editor', RichTextEditorElement);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('keeps the line a command has just made a heading, or Safari made bold', async () => {
    const { content } = await mount({ placeholder: 'Write…' });
    content.innerHTML = '<h2><br></h2>';
    content.dispatchEvent(new InputEvent('input', { bubbles: true }));
    expect(content.innerHTML).toBe('<h2><br></h2>');
    content.innerHTML = '<p><br></p>';
    content.dispatchEvent(new InputEvent('input', { inputType: 'formatBold', bubbles: true }));
    expect(content.innerHTML).toBe('<p><br></p>');
    // Emptied by deleting, the placeholder still comes back.
    beforeInput(content, 'deleteContentBackward');
    content.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true }));
    expect(content.innerHTML).toBe('');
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

  it('moves the text into the paragraph when Safari puts it in front, and keeps the caret', async () => {
    const { content } = await mount({ placeholder: 'Write…' });
    const text = typeLikeSafari(content, 'H');
    expect(content.innerHTML).toBe('<p>H</p>');
    const selection = window.getSelection()!;
    expect(selection.anchorNode).toBe(text);
    expect(selection.anchorOffset).toBe(1);
  });

  it('starts the paragraph when a composition begins, and does not empty it while composing', async () => {
    const { content } = await mount({ placeholder: 'Write…' });
    compose(content, 'compositionstart');
    expect(content.innerHTML).toBe('<p><br></p>');
    // Safari deletes the composed text before it inserts the final text.
    compose(content, 'input', 'deleteCompositionText');
    expect(content.innerHTML).toBe('<p><br></p>');
    content.firstElementChild!.textContent = '日本';
    compose(content, 'input', 'insertFromComposition');
    compose(content, 'compositionend');
    expect(content.innerHTML).toBe('<p>日本</p>');
  });

  it('shows the placeholder again after a cancelled composition', async () => {
    const { content } = await mount({ placeholder: 'Write…' });
    compose(content, 'compositionstart');
    compose(content, 'input', 'deleteCompositionText');
    compose(content, 'compositionend');
    expect(content.innerHTML).toBe('');
  });
});
