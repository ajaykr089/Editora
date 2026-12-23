import { afterEach, describe, expect, it, vi } from 'vitest';
import { withUneditablesHeld } from '../../../src/utils/inlineFormatting';

const FIREFOX = 'Mozilla/5.0 (Macintosh; rv:140.0) Gecko/20100101 Firefox/140.0';

const setup = (html: string) => {
  document.body.innerHTML = `<div contenteditable="true">${html}</div>`;
  const editor = document.body.firstElementChild as HTMLElement;
  const range = document.createRange();
  range.selectNodeContents(editor.querySelector('p')!);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  return editor;
};

describe('formatting around uneditable pieces', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const html = '<p>a <span contenteditable="false">x<i contenteditable="false">y</i></span> b</p><p><span contenteditable="false">z</span></p>';

  it('holds the pieces in the selection while Firefox formats, unheard, and puts them back', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(FIREFOX);
    const editor = setup(html);
    const piece = editor.querySelector('span')!;
    const heard = vi.fn();
    editor.addEventListener('input', heard);
    withUneditablesHeld(editor, () => {
      expect(editor.innerHTML).toBe('<p>a <img> b</p><p><span contenteditable="false">z</span></p>');
      expect(window.getSelection()!.toString()).toBe('a  b');
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(editor.innerHTML).toBe(html);
    expect(editor.querySelector('span')).toBe(piece);
    expect(heard).not.toHaveBeenCalled();
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('puts the pieces back when the command throws', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(FIREFOX);
    const editor = setup(html);
    expect(() => withUneditablesHeld(editor, () => { throw new Error('no'); })).toThrow('no');
    expect(editor.innerHTML).toBe(html);
  });

  it('changes nothing in other browsers', () => {
    const editor = setup(html);
    withUneditablesHeld(editor, () => expect(editor.innerHTML).toBe(html));
  });
});
