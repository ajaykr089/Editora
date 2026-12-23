import { afterEach, describe, expect, it, vi } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { BlocksLibraryPlugin } from '../BlocksLibraryPlugin.native';

const blocks = [
  { id: 'intro', label: 'Intro', html: '<h2>Title</h2><p>Body</p>' },
  { id: 'phrase', label: 'Phrase', html: '<strong>really</strong>' },
  { id: 'bad', label: 'Bad', html: '<p onclick="a()">Hello</p><script>b()</script><a href="javascript:c()">x</a>' },
];
const insert = (html: string, at: string, id: string) => {
  const made = testEditor(html, [BlocksLibraryPlugin({ blocks })]);
  if (at) made.select(at, true);
  else getSelection()!.collapse(made.editor.querySelector('p')!, 0);
  expect(made.run('insertBlockSnippet', id)).toBe(true);
  return made.editor.innerHTML;
};
afterEach(() => {
  document.body.innerHTML = '';
});

describe('blocks library', () => {
  it('puts blocks after the block the caret is in', () => {
    expect(insert('<p>one two</p><p>end</p>', 'two', 'intro')).toBe('<p>one two</p><h2>Title</h2><p>Body</p><p>end</p>');
    expect(insert('<ul><li>a</li><li>b</li></ul>', 'a', 'intro')).toBe('<ul><li>a</li><li>b</li></ul><h2>Title</h2><p>Body</p>');
    expect(insert('<table><tbody><tr><td><p>cell</p></td></tr></tbody></table>', 'cell', 'intro')).toContain('<td><p>cell</p><h2>Title</h2><p>Body</p></td>');
  });

  it('takes the place of an empty paragraph', () => {
    expect(insert('<p><br></p>', '', 'intro')).toBe('<h2>Title</h2><p>Body</p>');
  });

  it('puts a phrase into the sentence, and the caret after blocks at the end of their text', () => {
    expect(insert('<p>I am sure</p>', 'sure', 'phrase')).toBe('<p>I am <strong>really</strong>sure</p>');
    insert('<p>one</p>', 'one', 'intro');
    expect(getSelection()!.anchorNode!.textContent).toBe('Body');
  });

  it('inserts nothing that runs', () => {
    expect(insert('<p>one</p>', 'one', 'bad')).toBe('<p>one</p><p>Hello</p><a>x</a>');
  });

  it('says when no blocks were set up', async () => {
    const { run } = testEditor('<p>a</p>', [BlocksLibraryPlugin()]);
    run('toggleBlocksLibraryPanel', true);
    await vi.waitFor(() => expect(document.querySelector('.rte-blocks-library-panel')!.textContent).toContain('No blocks have been set up'));
  });
});
