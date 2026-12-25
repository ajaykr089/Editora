import { afterEach, describe, expect, it } from 'vitest';
import { listFromLine } from '../listMarkup';

function make(html: string, tag: 'UL' | 'OL', pick: (root: HTMLElement) => [Node, number]) {
  document.body.innerHTML = `<div contenteditable="true">${html}</div>`;
  const root = document.body.firstElementChild as HTMLElement;
  getSelection()!.collapse(...pick(root));
  const done = listFromLine(root, tag);
  return { root, done, html: root.innerHTML, caret: getSelection()! };
}
const line = (n: number) => (root: HTMLElement): [Node, number] => [root.children[n], 0];

afterEach(() => {
  document.body.innerHTML = '';
});

describe('a list made of the line the caret is in', () => {
  it('has the caret in the new item', () => {
    const { html, caret, root } = make('<p>One</p><p><br></p>', 'UL', line(1));
    expect(html).toBe('<p>One</p><ul><li><br></li></ul>');
    expect(root.querySelector('li')!.contains(caret.anchorNode)).toBe(true);
  });

  it('goes on with the list above or below it', () => {
    expect(make('<ul><li>One</li></ul><p><br></p>', 'UL', line(1)).html).toBe('<ul><li>One</li><li><br></li></ul>');
    expect(make('<p>Zero</p><ol><li>One</li></ol>', 'OL', line(0)).html).toBe('<ol><li>Zero</li><li>One</li></ol>');
    expect(make('<ul><li>One</li></ul><p>Two</p><ul><li>Three</li></ul>', 'UL', line(1)).html).toBe('<ul><li>One</li><li>Two</li><li>Three</li></ul>');
  });

  it('leaves lists of another kind, and checklists, alone', () => {
    expect(make('<ol><li>One</li></ol><p>Two</p>', 'UL', line(1)).html).toBe('<ol><li>One</li></ol><ul><li>Two</li></ul>');
    expect(make('<ul data-type="checklist"><li>One</li></ul><p>Two</p>', 'UL', line(1)).html).toBe('<ul data-type="checklist"><li>One</li></ul><ul><li>Two</li></ul>');
  });

  it('keeps a mark of a suggestion in the same line, with the caret behind it', () => {
    const mark = '<span data-track-change="split" contenteditable="false"></span>';
    const { html, caret } = make(`<p>One</p><p>${mark}<br></p>`, 'UL', (root) => [root.children[1], 1]);
    expect(html).toBe(`<p>One</p><ul><li>${mark}<br></li></ul>`);
    expect([caret.anchorNode!.nodeName, caret.anchorOffset]).toEqual(['LI', 1]);
  });

  it('keeps the alignment and the direction', () => {
    expect(make('<p dir="rtl" style="text-align: center;">One</p>', 'UL', line(0)).html).toBe('<ul><li dir="rtl" style="text-align: center;">One</li></ul>');
  });

  it('does nothing in an item, or with text selected', () => {
    expect(make('<ul><li>One</li></ul>', 'UL', (root) => [root.querySelector('li')!, 0]).done).toBe(false);
    document.body.innerHTML = '<div><p>One</p><p>Two</p></div>';
    const root = document.body.firstElementChild as HTMLElement;
    getSelection()!.setBaseAndExtent(root.firstChild!, 0, root.lastChild!, 1);
    expect(listFromLine(root, 'UL')).toBe(false);
  });
});
