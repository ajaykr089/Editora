import { afterEach, describe, expect, it } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { ChecklistPlugin } from '../ChecklistPlugin.native';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('checklist command', () => {
  it('puts the caret beside the box on an empty line, not behind the line break that holds it open', () => {
    const { editor, run } = testEditor('<p>one</p><p><br></p>', [ChecklistPlugin()]);
    getSelection()!.collapse(editor.lastChild, 0);
    run('toggleChecklist');
    const range = getSelection()!.getRangeAt(0);
    const item = editor.querySelector('li[data-type="checklist-item"]')!;
    expect(item.contains(range.startContainer)).toBe(true);
    const behind = range.cloneRange();
    behind.setEndAfter(item.lastChild!);
    expect(behind.cloneContents().querySelector('br')).not.toBeNull();
  });

  it('turns paragraphs into items and back, with the same words selected', () => {
    const { editor, run, select } = testEditor('<p>one</p><p>two</p>', [ChecklistPlugin()]);
    select('one');
    getSelection()!.getRangeAt(0).setEnd(editor.lastChild!.firstChild!, 3);
    run('toggleChecklist');
    const items = Array.from(editor.querySelectorAll('ul[data-type="checklist"] > li'));
    expect(items.map((item) => [item.textContent, item.getAttribute('data-checked')])).toEqual([['one', 'false'], ['two', 'false']]);
    expect(getSelection()!.toString()).toContain('one');
    expect(editor.lastElementChild!.contains(getSelection()!.focusNode)).toBe(true);
    run('toggleChecklist');
    expect(editor.querySelector('ul')).toBeNull();
    expect(Array.from(editor.querySelectorAll('p')).map((p) => p.textContent)).toEqual(['one', 'two']);
  });

  it('keeps a list inside an item when the checklist is turned off', () => {
    const { editor, run, select } = testEditor('<ul><li>one<ul><li>nested</li></ul></li><li>two</li></ul>', [ChecklistPlugin()]);
    select('one');
    run('toggleChecklist');
    run('toggleChecklist');
    expect(editor.innerHTML).toBe('<p>one</p><ul><li>nested</li></ul><p>two</p>');
  });

  it.each([
    ['a suggestion', '<span data-track-change="insert">one</span>', '<br>'],
    ['a link', '<a href="https://e.test/">one</a>', '<br>'],
    ['a comment', '<span data-comment-id="c">one</span>', '<br>'],
    ['bold text', '<strong>one</strong>', '<strong><br></strong>'],
    ['a bold suggestion', '<span data-track-change="insert"><strong>one</strong></span>', '<strong><br></strong>'],
  ])('makes an item to type in behind %s', (_, html, next) => {
    const { editor } = testEditor(`<ul data-type="checklist"><li data-type="checklist-item" data-checked="false"><p>${html}</p></li></ul>`, [ChecklistPlugin()]);
    ChecklistPlugin().init!({} as never);
    const text = document.createTreeWalker(editor.querySelector('p')!, NodeFilter.SHOW_TEXT).nextNode()!;
    getSelection()!.collapse(text, 3);
    editor.querySelector('li')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect([...editor.querySelectorAll('li > p')].map((line) => line.innerHTML)).toEqual([html, next]);
  });

  it('keeps the tick with the text when a line is made above it', () => {
    const { editor, select } = testEditor(
      '<ul data-type="checklist"><li data-type="checklist-item" data-checked="true"><p>done</p></li></ul>',
      [ChecklistPlugin()],
    );
    select('done');
    getSelection()!.collapseToStart();
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const items = Array.from(editor.querySelectorAll('li'));
    expect(items.map((item) => [item.textContent, item.getAttribute('data-checked')])).toEqual([['', 'false'], ['done', 'true']]);
  });

  it('puts the caret in the new item of an empty line', () => {
    const { editor, run } = testEditor('<p>before</p><p><br></p>', [ChecklistPlugin()]);
    getSelection()!.collapse(editor.lastElementChild, 0);
    run('toggleChecklist');
    expect(editor.querySelector('li')!.contains(getSelection()!.anchorNode)).toBe(true);
  });

  it.each([
    ['a paragraph', '<p>one</p><p>two</p>'],
    ['bold text', '<p>one</p><p><strong>two</strong></p>'],
    ['a heading', '<p>one</p><h2>two</h2>'],
    ['a checklist item', '<p>one</p><ul data-type="checklist"><li data-type="checklist-item" data-checked="false"><p>two</p></li></ul>'],
  ])('keeps the caret in its line, wherever it is in %s', (_, html) => {
    for (const offset of [0, 1, 3]) {
      document.body.innerHTML = '';
      const { editor, run, select } = testEditor(html, [ChecklistPlugin()]);
      select('two', true);
      getSelection()!.collapse(getSelection()!.anchorNode, offset);
      run('toggleChecklist');
      const { anchorNode, anchorOffset } = getSelection()!;
      expect([anchorNode!.textContent, anchorOffset]).toEqual(['two', offset]);
      expect(editor.textContent).toBe('onetwo');
    }
  });
});
