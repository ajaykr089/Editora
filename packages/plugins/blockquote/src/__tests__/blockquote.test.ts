import { afterEach, describe, expect, it } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { BlockquotePlugin } from '../BlockquotePlugin.native';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('blockquote', () => {
  it('goes on and off around the same selected words', () => {
    const { editor, run, select } = testEditor('<p>one two</p><p>end</p>', [BlockquotePlugin()]);
    select('two');
    run('toggleBlockquote');
    expect(editor.innerHTML).toBe('<blockquote><p>one two</p></blockquote><p>end</p>');
    expect(getSelection()!.toString()).toBe('two');
    run('toggleBlockquote');
    expect(editor.innerHTML).toBe('<p>one two</p><p>end</p>');
    expect(getSelection()!.toString()).toBe('two');
  });

  it('does nothing in a read-only editor', () => {
    const { editor, run, select } = testEditor('<p>one</p>', [BlockquotePlugin()]);
    select('one');
    editor.setAttribute('contenteditable', 'false');
    expect(run('toggleBlockquote')).toBe(false);
    expect(editor.innerHTML).toBe('<p>one</p>');
  });
});
