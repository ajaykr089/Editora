import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RichTextEditorElement } from '../RichTextEditor';
import { PluginLoader } from '../../config/PluginLoader';

// Paragraphs pasted (keepFormatting) into the middle of a paragraph went inside it, and the browser left the rest of
// the line outside any paragraph, with an empty one after it.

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

function paste(content: HTMLElement, text: string, html = '') {
  const data = new Map([['text/plain', text], ['text/html', html]]);
  const event = new Event('paste', { bubbles: true, cancelable: true }) as any;
  event.clipboardData = { getData: (type: string) => data.get(type) ?? '' };
  content.dispatchEvent(event);
}

describe('<editora-editor> pastes paragraphs where they fit', () => {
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

  it('pastes paragraphs into the middle of a paragraph by splitting it', async () => {
    const { el, content } = await mount('<p>start end</p>', 'start', 6);
    el.config.paste = { keepFormatting: true, clean: false };
    paste(content, 'one\n\ntwo', '<p>one <b>bold</b></p><p>two</p>');
    expect(content.innerHTML).toBe('<p>start one <b>bold</b></p><p>twoend</p>');
    const selection = window.getSelection()!;
    expect(selection.anchorNode?.textContent).toBe('two');
    expect(selection.anchorOffset).toBe(3);
  });

  it('pastes one paragraph inline, keeping the line one line', async () => {
    const { el, content } = await mount('<p>start end</p>', 'start', 6);
    el.config.paste = { keepFormatting: true, clean: false };
    paste(content, 'mid ', '<p>mid <i>x</i> </p>');
    expect(content.innerHTML).toBe('<p>start mid <i>x</i> end</p>');
  });

  it('pastes paragraphs at the end of a paragraph after it', async () => {
    const { el, content } = await mount('<p>start</p>', 'start', 5);
    el.config.paste = { keepFormatting: true, clean: false };
    paste(content, 'a\n\nb', '<p>a</p><p>b</p>');
    expect(content.innerHTML).toBe('<p>starta</p><p>b</p>');
  });

  it.each([
    ['a heading', '<h2 id="top" class="x">Head</h2>', '<p>one</p><h2 id="top" class="x">two <b>b</b>Head</h2>'],
    ['an aligned paragraph', '<p style="text-align: center;">Head</p>', '<p>one</p><p style="text-align: center;">two <b>b</b>Head</p>'],
    ['a paragraph', '<p>Head</p>', '<p>one</p><p>two <b>b</b>Head</p>'],
  ])('pastes paragraphs in front of %s, which stays what it is', async (_name, html, result) => {
    const { el, content } = await mount(`<p>before</p>${html}`, 'Head', 0);
    el.config.paste = { keepFormatting: true, clean: false };
    paste(content, 'one\n\ntwo b', '<p>one</p><p>two <b>b</b></p>');
    expect(content.innerHTML).toBe(`<p>before</p>${result}`);
    const caret = window.getSelection()!.getRangeAt(0);
    const upTo = document.createRange();
    upTo.selectNodeContents(content);
    upTo.setEnd(caret.startContainer, caret.startOffset);
    expect(upTo.toString()).toBe('beforeonetwo b');
  });

  it('pastes a list in front of a heading, which keeps its place in the page', async () => {
    const { el, content } = await mount('<h2 id="top">Head</h2>', 'Head', 0);
    el.config.paste = { keepFormatting: true, clean: false };
    paste(content, 'a', '<ul><li>a</li></ul>');
    expect(content.innerHTML).toBe('<ul><li>a</li></ul><h2 id="top">Head</h2>');
  });

  it('pastes paragraphs into the middle of a heading by splitting it', async () => {
    const { el, content } = await mount('<h2 id="top">start end</h2>', 'start', 6);
    el.config.paste = { keepFormatting: true, clean: false };
    paste(content, 'one\n\ntwo', '<p>one</p><p>two</p>');
    expect(content.innerHTML).toBe('<h2 id="top">start one</h2><p>twoend</p>');
  });

  it.each([
    ['one paragraph', '<p>only <b>b</b></p>', '<p>only <b>b</b></p>'],
    ['two paragraphs', '<p>a</p><p>b</p>', '<p>a</p><p>b</p>'],
  ])('pastes %s into an empty editor as paragraphs, and goes on in the last', async (_name, html, result) => {
    const { el, content } = await mount('', 'none', 0);
    el.config.paste = { keepFormatting: true, clean: false };
    const range = document.createRange();
    range.setStart(content, 0);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    paste(content, 'text', html);
    expect(content.innerHTML).toBe(result);
    expect(window.getSelection()!.anchorNode).toBe(content.lastElementChild);
  });

  it.each([
    ['a list: at its end', '<ul><li>a</li><li>b</li></ul>', '<p>start </p><ul><li>a</li><li>b|</li></ul><p>end</p>', 'start end'],
    ['a table: below it', '<table><tbody><tr><td>c</td></tr></tbody></table>', '<p>start </p><table><tbody><tr><td>c</td></tr></tbody></table><p>|end</p>', 'start end'],
    ['a table that is last: on a new line', '<table><tbody><tr><td>c</td></tr></tbody></table>', '<p>start </p><table><tbody><tr><td>c</td></tr></tbody></table><p>|<br></p>', 'start '],
  ])('goes on after %s', async (_name, html, result, text) => {
    const { el, content } = await mount(`<p>${text}</p>`, 'start', 6);
    el.config.paste = { keepFormatting: true, clean: false };
    paste(content, 'x', html);
    window.getSelection()!.getRangeAt(0).insertNode(document.createTextNode('|'));
    expect(content.innerHTML).toBe(result);
  });

  it('pastes paragraphs into a list item as lines', async () => {
    const { el, content } = await mount('<ul><li>item</li></ul>', 'item', 4);
    el.config.paste = { keepFormatting: true, clean: false };
    paste(content, 'a\n\nb', '<p>a</p><p>b</p>');
    expect(content.innerHTML).toBe('<ul><li>itema<br>b</li></ul>');
  });
});
