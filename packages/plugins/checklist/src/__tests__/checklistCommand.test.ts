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

  it('keeps a list inside an item when the checklist is turned off', () => {
    const { editor, run, select } = testEditor('<ul><li>one<ul><li>nested</li></ul></li><li>two</li></ul>', [ChecklistPlugin()]);
    select('one');
    run('toggleChecklist');
    run('toggleChecklist');
    expect(editor.innerHTML).toBe('<p>one</p><ul><li>nested</li></ul><p>two</p>');
  });

  it('puts the caret in the new item of an empty line', () => {
    const { editor, run } = testEditor('<p>before</p><p><br></p>', [ChecklistPlugin()]);
    getSelection()!.collapse(editor.lastElementChild, 0);
    run('toggleChecklist');
    expect(editor.querySelector('li')!.contains(getSelection()!.anchorNode)).toBe(true);
  });
});
