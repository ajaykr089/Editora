import { afterEach, describe, expect, it } from 'vitest';
import { restoreSelectionOffsets, saveSelectionOffsets } from '../selectionOffsets';

/** Saves the caret, puts `after` in place of the content, and says which block the caret is in then. */
function rebuilt(before: string, block: number, after = before) {
  document.body.innerHTML = `<div>${before}</div>`;
  const root = document.body.firstElementChild as HTMLElement;
  getSelection()!.collapse(root.querySelectorAll('p, li, h2')[block], 0);
  const saved = saveSelectionOffsets(root);
  root.innerHTML = after;
  restoreSelectionOffsets(root, saved);
  const node = getSelection()!.anchorNode!;
  const element = (node instanceof Element ? node : node.parentElement!).closest('p, li, h2');
  return Array.from(root.querySelectorAll('p, li, h2')).indexOf(element!);
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the caret, when the content is replaced', () => {
  it('stays on an empty line, which has no characters to count', () => {
    expect(rebuilt('<p>One</p><p><br></p><p>Two</p>', 1)).toBe(1);
    expect(rebuilt('<p>One</p><p><br></p><p><br></p><p>Two</p>', 2)).toBe(2);
    expect(rebuilt('<p><br></p>', 0)).toBe(0);
  });

  it('stays on it when it has become a list item or a heading', () => {
    expect(rebuilt('<p>One</p><p><br></p>', 1, '<p>One</p><ul><li><br></li></ul>')).toBe(1);
    expect(rebuilt('<p>One</p><p><br></p>', 1, '<p>One</p><h2><br></h2>')).toBe(1);
  });

  it('goes by the characters on a line with text', () => {
    expect(rebuilt('<p>One</p><p>Two</p>', 1)).toBeLessThanOrEqual(1);
    document.body.innerHTML = '<div><p>One</p><p>Two</p></div>';
    const root = document.body.firstElementChild as HTMLElement;
    getSelection()!.collapse(root.lastChild!.firstChild, 2);
    const saved = saveSelectionOffsets(root);
    root.innerHTML = '<p>One</p><p>Two</p>';
    restoreSelectionOffsets(root, saved);
    expect([getSelection()!.anchorNode!.textContent, getSelection()!.anchorOffset]).toEqual(['Two', 2]);
  });
});
