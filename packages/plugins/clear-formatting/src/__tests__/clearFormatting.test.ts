import { afterEach, describe, expect, it } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { ClearFormattingPlugin } from '../ClearFormattingPlugin.native';

const clear = (html: string, text: string) => {
  const { editor, run, select } = testEditor(html, [ClearFormattingPlugin()]);
  select(text);
  run('clearFormatting');
  return [editor.innerHTML, getSelection()!.toString()];
};
afterEach(() => {
  document.body.innerHTML = '';
});

describe('clear formatting', () => {
  it('clears the selected words only, and keeps them selected', () => {
    expect(clear('<p><strong>one two three</strong></p>', 'two')).toEqual(['<p><strong>one </strong>two<strong> three</strong></p>', 'two']);
    expect(clear('<p><em><b>one two</b></em></p>', 'one')).toEqual(['<p>one<em><b> two</b></em></p>', 'one']);
  });

  it('clears styles and turns a heading into a paragraph', () => {
    expect(clear('<h2 style="color:red">Title</h2><p>after</p>', 'Title')).toEqual(['<p>Title</p><p>after</p>', 'Title']);
    expect(clear('<p><span style="color:red">red</span></p>', 'red')[0]).toBe('<p>red</p>');
  });
});
