import { afterEach, describe, expect, it } from 'vitest';
import { BlockquotePlugin } from '../../blockquote/src/BlockquotePlugin.native';
import { ChecklistPlugin } from '../../checklist/src/ChecklistPlugin.native';
import { ClearFormattingPlugin } from '../../clear-formatting/src/ClearFormattingPlugin.native';
import { DirectionPlugin } from '../../direction/src/DirectionPlugin.native';
import { HeadingPlugin } from '../../heading/src/HeadingPlugin.native';
import { IndentPlugin } from '../../indent/src/IndentPlugin.native';
import { meantRange } from '../meantRange';
import { testEditor } from './testEditor';

afterEach(() => { document.body.innerHTML = ''; });

/** What a triple click on the first paragraph selects in Chrome and Safari. */
const tripleClick = (html: string, plugins: any[] = []) => {
  const made = testEditor(html, plugins);
  const range = document.createRange();
  range.setStart(made.editor.children[0], 0);
  range.setEnd(made.editor.children[1], 0);
  getSelection()!.removeAllRanges();
  getSelection()!.addRange(range);
  return { ...made, range };
};

describe('the range that was meant', () => {
  const ends = (html: string) => {
    const { range } = tripleClick(html);
    const meant = meantRange(range);
    return [meant.endContainer.nodeName, meant.endOffset, meant.toString()];
  };
  it('ends with the last thing before the paragraph it only touches', () => {
    expect(ends('<p>one</p><p>two</p>')).toEqual(['#text', 3, 'one']);
    expect(ends('<p>a <b>one</b></p><p>two</p>')).toEqual(['#text', 3, 'a one']);
    expect(ends('<p><img></p><p>two</p>')).toEqual(['P', 1, '']);
    expect(ends('<p><br></p><p>two</p>')).toEqual(['P', 0, '']);
  });

  it('is the selection itself when that holds something of the last paragraph', () => {
    const { editor, range } = tripleClick('<p>one</p><p>two</p>');
    range.setEnd(editor.children[1].firstChild!, 1);
    expect(meantRange(range)).toBe(range);
    const images = tripleClick('<p>one</p><p><img>two</p>');
    images.range.setEnd(images.editor.children[1], 1);
    expect(meantRange(images.range)).toBe(images.range);
  });
});

it.each([
  ['heading', HeadingPlugin, 'setBlockType', 'h2'],
  ['quote', BlockquotePlugin, 'toggleBlockquote', undefined],
  ['checklist', ChecklistPlugin, 'toggleChecklist', undefined],
  ['direction', DirectionPlugin, 'setDirectionRTL', undefined],
  ['clear formatting', ClearFormattingPlugin, 'clearFormatting', undefined],
  ['indent', IndentPlugin, 'increaseIndent', undefined],
])('%s after a triple click changes the one paragraph', (_name, plugin, command, value) => {
  const next = '<p style="text-align: right;">two</p>';
  const first = '<p style="text-align: left;"><b>one</b></p>';
  const { editor, run } = tripleClick(first + next, [plugin()]);
  run(command, value);
  expect(editor.innerHTML.startsWith(first)).toBe(false);
  expect(editor.innerHTML.endsWith(next)).toBe(true);
});
