import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnchorPlugin } from '../../anchor/src/AnchorPlugin.native';
import { CodeSamplePlugin } from '../../code-sample/src/CodeSamplePlugin.native';
import { EmbedIframePlugin } from '../../embed-iframe/src/EmbedIframePlugin.native';
import { EmojisPlugin } from '../../emojis/src/EmojisPlugin.native';
import { FootnotePlugin } from '../../footnote/src/FootnotePlugin.native';
import { FullscreenPlugin } from '../../fullscreen/src/FullscreenPlugin.native';
import { PreviewPlugin } from '../../preview/src/PreviewPlugin.native';
import { PrintPlugin } from '../../print/src/PrintPlugin.native';
import { SpecialCharactersPlugin } from '../../special-characters/src/SpecialCharactersPlugin.native';
import { getCleanEditorHTML } from '../editorOutput';
import { testEditor } from './testEditor';

let steps: string[];
const open = (html: string, plugin: any) => {
  const made = testEditor(html, [plugin]);
  made.editor.addEventListener('input', () => steps.push('input'));
  return made;
};
const press = (target: EventTarget, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

beforeEach(() => {
  steps = [];
  (window as any).execEditorCommand = () => { steps.push('history'); };
});
afterEach(() => {
  document.body.innerHTML = '';
  delete (window as any).execEditorCommand;
  vi.restoreAllMocks();
});

describe('footnote', () => {
  const add = (editor: ReturnType<typeof open>, before: string, note: string) => {
    editor.select(before, true);
    editor.run('insertFootnote', note);
  };
  const numbers = (editor: HTMLElement) => Array.from(editor.querySelectorAll('.rte-footnote-ref')).map((ref) => ref.textContent);
  const notes = (editor: HTMLElement) => Array.from(editor.querySelectorAll('.rte-footnote-content')).map((note) => note.textContent);

  it('numbers the notes in the order of the text', () => {
    const made = open('<p>one two</p>', FootnotePlugin());
    add(made, 'two', 'second');
    add(made, 'one', 'first');
    expect(numbers(made.editor)).toEqual(['1', '2']);
    expect(notes(made.editor)).toEqual(['first', 'second']);
    expect(steps).toEqual(['history', 'input', 'history', 'input']);
  });

  it('drops the note when its reference is deleted with the text around it', () => {
    const made = open('<p>one</p><p>two</p>', FootnotePlugin());
    add(made, 'one', 'first');
    add(made, 'two', 'second');
    made.editor.firstElementChild!.remove();
    let seen = '';
    made.editor.addEventListener('input', () => { seen = made.editor.innerHTML; });
    made.editor.dispatchEvent(new Event('input', { bubbles: true }));
    expect(notes(made.editor)).toEqual(['second']);
    expect(numbers(made.editor)).toEqual(['1']);
    expect(seen).not.toContain('first');
  });

  it('saves notes a reader cannot type in, and can edit them again once they are loaded', () => {
    const made = open('<p>one</p>', FootnotePlugin());
    add(made, 'one', 'first');
    const saved = getCleanEditorHTML(made.editor);
    expect(saved).not.toContain('contenteditable');
    const loaded = open(saved, FootnotePlugin());
    loaded.editor.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    expect(loaded.editor.querySelector('.rte-footnote-content')!.getAttribute('contenteditable')).toBe('true');
    expect(loaded.editor.querySelector('.rte-footnotes')!.getAttribute('contenteditable')).toBe('false');
    expect(getCleanEditorHTML(loaded.editor)).toBe(saved);
  });

  it('deletes the note with Backspace right after its number, and only letters further on', () => {
    const made = open('<p>one two</p>', FootnotePlugin());
    add(made, 'two', 'first');
    const text = made.editor.querySelector('.rte-footnote-ref')!.nextSibling!;
    const backspace = (offset: number) => {
      getSelection()!.collapse(text, offset);
      const event = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true });
      made.editor.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(backspace(3)).toBe(false);
    expect(numbers(made.editor)).toEqual(['1']);
    expect(backspace(0)).toBe(true);
    expect(made.editor.innerHTML).toBe('<p>one two</p>');
  });

  it('treats the note as text, not HTML, and does nothing in a read-only editor', () => {
    const made = open('<p>one</p>', FootnotePlugin());
    add(made, 'one', '<img src=x onerror=alert(1)>');
    expect(made.editor.querySelector('img')).toBeNull();
    const html = made.editor.innerHTML;
    made.editor.setAttribute('contenteditable', 'false');
    add(made, 'one', 'no');
    expect(made.editor.innerHTML).toBe(html);
  });
});

describe('emojis and special characters', () => {
  it.each([
    ['openEmojiDialog', () => EmojisPlugin(), '.emojis-item'],
    ['insertSpecialCharacter', () => SpecialCharactersPlugin(), '.special-characters-item'],
  ])('%s puts what was chosen where the caret was, in one step', (command, plugin, item) => {
    const { editor, run, select } = open('<p>one two</p>', plugin());
    select('two', true);
    run(command);
    const choice = document.querySelector<HTMLElement>(item)!;
    const text = (choice.dataset.emoji || choice.dataset.char || choice.textContent || '').trim();
    choice.click();
    expect(editor.innerHTML).toBe(`<p>one ${text}two</p>`);
    expect(steps).toEqual(['history', 'input']);
  });

  it.each([
    ['openEmojiDialog', () => EmojisPlugin(), '.emojis-item'],
    ['insertSpecialCharacter', () => SpecialCharactersPlugin(), '.special-characters-item'],
  ])('%s closes on Escape and changes nothing', (command, plugin, item) => {
    const { editor, run, select } = open('<p>one</p>', plugin());
    select('one', true);
    run(command);
    press(document.querySelector(item)!, 'Escape');
    expect(document.querySelector(item)).toBeNull();
    expect(editor.innerHTML).toBe('<p>one</p>');
  });
});

describe('anchor', () => {
  it('goes in where the caret was, with the caret after it', () => {
    const { editor, run, select } = open('<p>one two</p>', AnchorPlugin());
    select('two', true);
    run('insertAnchor');
    const dialog = document.querySelector('.rte-anchor-dialog-overlay')!;
    const input = dialog.querySelector('input')!;
    input.value = 'part-2';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    press(input, 'Enter');
    if (document.querySelector('.rte-anchor-dialog-overlay')) Array.from(dialog.querySelectorAll('button')).pop()!.click();
    const anchor = editor.querySelector('#part-2')!;
    expect(anchor.nextSibling!.textContent).toBe('two');
    const range = getSelection()!.getRangeAt(0);
    expect(anchor.compareDocumentPosition(range.startContainer) & Node.DOCUMENT_POSITION_PRECEDING ? range.startOffset > 0 : true).toBe(true);
    expect(steps).toEqual(['history', 'input']);
  });
});

describe('code sample', () => {
  const insert = (made: ReturnType<typeof open>, code: string) => {
    made.run('insertCodeBlock');
    document.querySelector<HTMLTextAreaElement>('.rte-code-textarea')!.value = code;
    document.querySelector<HTMLElement>('.rte-code-save-btn')!.click();
  };

  it('puts the code in as text, next to the paragraph', () => {
    const made = open('<p>one</p>', CodeSamplePlugin());
    made.select('one', true);
    insert(made, '<script>alert(1)</script>');
    expect(made.editor.querySelector('script')).toBeNull();
    expect(Array.from(made.editor.children).map((child) => child.tagName)).toEqual(['P', 'PRE', 'P']);
    expect(steps).toEqual(['history', 'input']);
  });

  it('goes after the whole list, never between its items', () => {
    const made = open('<ul><li>one</li><li>two</li></ul>', CodeSamplePlugin());
    made.select('one', true);
    insert(made, 'x = 1');
    expect(Array.from(made.editor.children).map((child) => child.tagName)).toEqual(['UL', 'PRE', 'P']);
  });
});

describe('embed', () => {
  const embed = (src: string) => {
    const made = open('<p>one</p>', EmbedIframePlugin());
    made.select('one', true);
    made.run('openEmbedIframeDialog');
    document.querySelector<HTMLInputElement>('#iframe-src')!.value = src;
    document.querySelector<HTMLElement>('#save-btn')!.click();
    return made;
  };

  it('embeds a web address, and adds https to one without it', () => {
    const { editor } = embed('www.example.com/video');
    expect(editor.querySelector('iframe')!.getAttribute('src')).toBe('https://www.example.com/video');
    expect(steps).toEqual(['history', 'input']);
  });

  it('leaves the height alone when the width is a percentage, and keeps 16:9 in pixels', () => {
    const { select, run } = open('<p>one</p>', EmbedIframePlugin());
    select('one', true);
    run('openEmbedIframeDialog');
    const width = document.querySelector<HTMLInputElement>('#iframe-width')!;
    const height = document.querySelector<HTMLInputElement>('#iframe-height')!;
    const type = (value: string) => {
      width.value = value;
      width.dispatchEvent(new Event('input', { bubbles: true }));
      width.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const before = height.value;
    type('50%');
    expect(height.value).toBe(before);
    type('640');
    expect(height.value).toBe('360px');
    press(width, 'Escape');
  });

  it.each(['javascript:alert(1)', 'data:text/html,<script>1</script>', 'http://not a url', ''])('refuses %j and says why', (src) => {
    const { editor } = embed(src);
    expect(editor.querySelector('iframe')).toBeNull();
    expect(document.querySelector('#iframe-src-error')!.textContent).toBeTruthy();
    expect(document.querySelector('#iframe-src')!.getAttribute('aria-invalid')).toBe('true');
    press(document.querySelector('#iframe-src')!, 'Escape');
    expect(document.querySelector('#iframe-src')).toBeNull();
  });
});

describe('fullscreen, preview and print', () => {
  it('fills the window, says so on the button, and Escape leaves', () => {
    const { root, run } = open('<p>one</p>', FullscreenPlugin());
    root.insertAdjacentHTML('beforeend', '<button data-command="toggleFullscreen"></button>');
    run('toggleFullscreen');
    expect(root.classList.contains('rte-fullscreen-active')).toBe(true);
    expect(root.querySelector('button')!.getAttribute('aria-pressed')).toBe('true');
    press(document.body, 'Escape');
    expect(root.classList.contains('rte-fullscreen-active')).toBe(false);
    expect(document.documentElement.classList.contains('fullscreen-active')).toBe(false);
  });

  it('previews without the scripts and closes on Escape', () => {
    const { run } = open('<p>one</p><img src="x" onerror="alert(1)">', PreviewPlugin());
    run('togglePreview');
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(document.body.innerHTML.replace(/<div data-editora-editor[\s\S]*?<\/div><\/div>/, '')).not.toContain('onerror="alert');
    press(document.activeElement || document.body, 'Escape');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('prints from a frame of its own and leaves the content alone', () => {
    const { editor, run } = open('<p>one</p>', PrintPlugin());
    expect(run('print')).toBe(true);
    expect(editor.innerHTML).toBe('<p>one</p>');
    expect(steps).toEqual([]);
  });
});
