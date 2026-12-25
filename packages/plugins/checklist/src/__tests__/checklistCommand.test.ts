import { afterEach, describe, expect, it } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { ChecklistPlugin } from '../ChecklistPlugin.native';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('checklist command', () => {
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
