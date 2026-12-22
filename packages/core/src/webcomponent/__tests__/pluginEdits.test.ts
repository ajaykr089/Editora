import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RichTextEditorElement } from '../RichTextEditor';
import { PluginLoader } from '../../config/PluginLoader';

// Edits a plugin makes and records itself: track changes cancels the keystroke, changes the content, records the
// change and sends an input event marked `editoraRecorded`.

const record = vi.fn();

async function mount(html: string, caretText: string, caretOffset: number) {
  const el = document.createElement('editora-editor') as any;
  document.body.appendChild(el);
  for (let i = 0; i < 40 && !el.querySelector('.editora-content'); i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  const content = el.querySelector('.editora-content') as HTMLElement;
  await new Promise((r) => setTimeout(r, 200));
  (window as any).execEditorCommand = (command: string, ...args: unknown[]) => {
    if (command === 'recordDomTransaction') record(...args);
    return true;
  };
  content.innerHTML = html;
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const index = (node as Text).data.indexOf(caretText);
    if (index >= 0) {
      const range = document.createRange();
      range.setStart(node, index + caretOffset);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(range);
      break;
    }
  }
  return { el, content };
}

describe('<editora-editor> and edits a plugin records itself', () => {
  beforeAll(() => {
    (document as any).execCommand ??= () => false;
    (RichTextEditorElement as any).__globalPluginLoader = new PluginLoader();
    if (!customElements.get('editora-editor')) {
      customElements.define('editora-editor', RichTextEditorElement);
    }
  });

  beforeEach(() => record.mockReset());

  afterEach(() => {
    delete (window as any).execEditorCommand;
    document.body.innerHTML = '';
  });

  it('does not rewrite the content of an edit marked editoraRecorded, so the caret stays where the plugin put it', async () => {
    const { content } = await mount('<p>one</p><p>two</p>', 'two', 0);
    // A plugin edit whose markup the sanitizer would write back differently (attribute order).
    const p = content.querySelectorAll('p')[1];
    p.insertAdjacentHTML('afterbegin', '<span class="x" data-a="1" contenteditable="false"></span>');
    const span = p.firstChild!;
    const caret = document.createRange();
    caret.setStart(p.lastChild!, 0);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(caret);
    const event = new InputEvent('input', { bubbles: true, inputType: 'insertParagraph' }) as any;
    event.editoraRecorded = true;
    content.dispatchEvent(event);
    expect(span.isConnected).toBe(true);
    expect(window.getSelection()!.anchorNode).toBe(p.lastChild);
    expect(record).not.toHaveBeenCalled();
  });

  it('records nothing for a keystroke a plugin cancelled, and nothing of it leaks into the next edit', async () => {
    const { content } = await mount('<p>ab</p>', 'ab', 1);
    // The plugin's listener runs first and cancels the key.
    const cancel = (event: Event) => event.preventDefault();
    content.addEventListener('beforeinput', cancel, { once: true, capture: true });
    content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: 'X', bubbles: true, cancelable: true }));
    // A later edit the browser makes with no beforeinput: it is sanitized and not recorded as the cancelled key.
    (content.querySelector('p')!.firstChild as Text).appendData('!');
    content.dispatchEvent(new Event('input', { bubbles: true }));
    expect(record).not.toHaveBeenCalled();
  });
});
