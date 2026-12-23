import { afterEach, describe, expect, it, vi } from 'vitest';
import { DirectionPlugin } from '../../direction/src/DirectionPlugin.native';
import { IndentPlugin } from '../../indent/src/IndentPlugin.native';
import { LineHeightPlugin } from '../../line-height/src/LineHeightPlugin.native';
import { PageBreakPlugin } from '../../page-break/src/PageBreakPlugin.native';
import { TextAlignmentPlugin } from '../../text-alignment/src/TextAlignmentPlugin.native';
import { testEditor } from './testEditor';

const LIST = '<ul><li>one<ul><li>inner</li></ul></li><li>two</li></ul>';
const plugins = () => [DirectionPlugin(), IndentPlugin(), LineHeightPlugin(), PageBreakPlugin(), TextAlignmentPlugin()];

/** Every command that changes whole blocks, with what it leaves on one. */
const BLOCK_COMMANDS: [string, unknown, string][] = [
  ['increaseIndent', undefined, 'style="padding-left: 40px;"'],
  ['setLineHeight', '2', 'style="line-height: 2;"'],
  ['setTextAlignment', 'center', 'style="text-align: center;"'],
  ['setDirectionRTL', undefined, 'dir="rtl"'],
];

let record: ReturnType<typeof vi.fn>;
const open = (html: string) => {
  const made = testEditor(html, plugins());
  const steps: string[] = [];
  record = vi.fn(() => { steps.push('history'); });
  (window as any).execEditorCommand = record;
  const seen: string[] = [];
  made.editor.addEventListener('input', () => { steps.push('input'); seen.push(made.editor.innerHTML); });
  return { ...made, steps, seen };
};

/** From the start of `from` to the end of `to`. */
const selectAcross = (editor: HTMLElement, from: string, to: string) => {
  const find = (text: string) => {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if ((walker.currentNode as Text).data.includes(text)) return walker.currentNode as Text;
    throw new Error(text);
  };
  const range = document.createRange();
  range.setStart(find(from), 0);
  range.setEnd(find(to), find(to).data.length);
  getSelection()!.removeAllRanges();
  getSelection()!.addRange(range);
};

afterEach(() => {
  document.body.innerHTML = '';
  delete (window as any).execEditorCommand;
});

describe.each(BLOCK_COMMANDS)('%s', (command, value, mark) => {
  it('changes the paragraph with the caret, in one step of the history that is recorded before the app is told', () => {
    const { editor, run, select, steps, seen } = open('<p>one</p><p>two</p>');
    select('one', true);
    expect(run(command, value)).toBe(true);
    expect(editor.innerHTML).toBe(`<p ${mark}>one</p><p>two</p>`);
    expect(steps).toEqual(['history', 'input']);
    expect(record.mock.calls[0]).toEqual(['recordDomTransaction', editor, '<p>one</p><p>two</p>', editor.innerHTML]);
    expect(seen).toEqual([editor.innerHTML]);
  });

  it('changes every selected paragraph once, in a quote too', () => {
    const { editor, run } = open('<p>one</p><blockquote><p>two</p></blockquote><p>three</p><p>four</p>');
    selectAcross(editor, 'one', 'three');
    run(command, value);
    expect(editor.innerHTML).toBe(`<p ${mark}>one</p><blockquote><p ${mark}>two</p></blockquote><p ${mark}>three</p><p>four</p>`);
  });

  it('works in the editor with the caret when there are two', () => {
    const first = open('<p>one</p>');
    const second = open('<p>two</p>');
    second.select('two', true);
    second.run(command, value);
    expect(first.editor.innerHTML).toBe('<p>one</p>');
    expect(second.editor.innerHTML).toContain(mark);
  });
});

describe('indent', () => {
  it('goes back to clean markup', () => {
    const { editor, run, select } = open('<p>one</p>');
    select('one', true);
    run('increaseIndent');
    run('increaseIndent');
    expect(editor.innerHTML).toContain('80px');
    run('decreaseIndent');
    run('decreaseIndent');
    expect(editor.innerHTML).toBe('<p>one</p>');
    expect(run('decreaseIndent')).toBe(false);
  });

  it('indents from the right in a right-to-left paragraph', () => {
    const { editor, run, select } = open('<p dir="rtl" style="direction: rtl">one</p>');
    select('one', true);
    run('increaseIndent');
    expect(editor.querySelector('p')!.style.paddingRight).toBe('40px');
    expect(editor.querySelector('p')!.style.paddingLeft).toBe('');
  });

  it('indents nested items with the item they are in, not twice', () => {
    const { editor, run } = open(LIST);
    selectAcross(editor, 'one', 'two');
    run('increaseIndent');
    expect(Array.from(editor.querySelectorAll<HTMLElement>('li')).map((item) => item.style.paddingLeft)).toEqual(['40px', '', '40px']);
  });
});

describe('text alignment', () => {
  it('refuses a value that is not an alignment', () => {
    const { editor, run, select } = open('<p>one</p>');
    select('one', true);
    expect(run('setTextAlignment', 'left; color: red')).toBe(false);
    expect(editor.innerHTML).toBe('<p>one</p>');
  });

  it('aligns table cells', () => {
    const { editor, run } = open('<table><tbody><tr><td>one</td><td>two</td></tr></tbody></table>');
    selectAcross(editor, 'one', 'two');
    run('setTextAlignment', 'right');
    expect(editor.querySelectorAll('td[style="text-align: right;"]')).toHaveLength(2);
  });
});

describe('page break', () => {
  it('goes after the block and leaves a line to write on', () => {
    const { editor, run, select, steps } = open('<p>one</p>');
    select('one', true);
    expect(run('insertPageBreak')).toBe(true);
    expect(Array.from(editor.children).map((child) => child.className || child.tagName)).toEqual(['P', 'rte-page-break', 'P']);
    expect(getSelection()!.getRangeAt(0).startContainer).toBe(editor.lastElementChild);
    expect(steps).toEqual(['history', 'input']);
  });

  it('goes after the whole list, never between its items', () => {
    const { editor, run, select } = open(`${LIST}<p>end</p>`);
    select('inner', true);
    run('insertPageBreak');
    expect(Array.from(editor.children).map((child) => child.tagName)).toEqual(['UL', 'DIV', 'P']);
    expect(editor.querySelector('ul .rte-page-break')).toBeNull();
  });

  it('is deleted with Backspace after it, but not in a read-only editor', () => {
    const { editor, run, select } = open('<p>one</p><p>two</p>');
    select('one', true);
    run('insertPageBreak');
    const press = () => {
      select('two', true);
      const event = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true });
      editor.dispatchEvent(event);
    };
    editor.setAttribute('contenteditable', 'false');
    press();
    expect(editor.querySelectorAll('.rte-page-break')).toHaveLength(1);
    editor.setAttribute('contenteditable', 'true');
    press();
    expect(editor.innerHTML).toBe('<p>one</p><p>two</p>');
  });

  it('leaves Backspace and Delete to the text when the caret is not next to the break', () => {
    const { editor, run, select } = open('<p>one</p><p>two</p>');
    select('one', true);
    run('insertPageBreak');
    const at = (node: Node, offset: number, key: string) => {
      getSelection()!.collapse(node, offset);
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      editor.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(at(editor.lastElementChild!.firstChild!, 3, 'Backspace')).toBe(false);
    expect(at(editor.firstElementChild!.firstChild!, 0, 'Delete')).toBe(false);
    expect(editor.querySelectorAll('.rte-page-break')).toHaveLength(1);
    expect(at(editor.firstElementChild!.firstChild!, 3, 'Delete')).toBe(true);
    expect(editor.innerHTML).toBe('<p>one</p><p>two</p>');
  });

  it('does nothing in a read-only editor', () => {
    const { editor, run, select } = open('<p>one</p>');
    select('one', true);
    editor.setAttribute('contenteditable', 'false');
    expect(run('insertPageBreak')).toBe(false);
    expect(editor.innerHTML).toBe('<p>one</p>');
  });
});

it.each(BLOCK_COMMANDS)('%s after a triple click changes the one paragraph', (command, value, mark) => {
  const { editor, run } = open('<p>one</p><p>two</p>');
  const range = document.createRange();
  range.setStart(editor.firstChild!.firstChild!, 0);
  range.setEnd(editor.lastChild!, 0);
  getSelection()!.removeAllRanges();
  getSelection()!.addRange(range);
  run(command, value);
  expect(editor.innerHTML).toBe(`<p ${mark}>one</p><p>two</p>`);
});
