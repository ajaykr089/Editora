import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { YjsDomBinding } from '../YjsDomBinding';

// A photo that is uploading is a stand-in in the document of the person adding it. The others would only see something
// that never loads, and a client that takes stand-ins it does not know out of its document would end the upload.

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const STAND_IN = '<figure class="rte-media" data-rte-media-pending="u1" contenteditable="false"></figure>';
const PHOTO = '<figure class="rte-media"><img src="https://e.test/a.jpg"></figure>';

function makePair(html: string) {
  const make = (start: string, doc: Y.Doc) => {
    const root = document.createElement('div');
    root.setAttribute('contenteditable', 'true');
    root.innerHTML = start;
    document.body.appendChild(root);
    return { root, doc, binding: new YjsDomBinding(root, doc, doc.getXmlFragment('content')) };
  };
  const [a, b] = [new Y.Doc(), new Y.Doc()];
  a.on('update', (update: Uint8Array, origin: unknown) => origin !== 'relay' && Y.applyUpdate(b, update, 'relay'));
  b.on('update', (update: Uint8Array, origin: unknown) => origin !== 'relay' && Y.applyUpdate(a, update, 'relay'));
  return { mine: make(html, a), other: make('', b) };
}
const fragment = (html: string) => document.createRange().createContextualFragment(html);

afterEach(() => {
  document.body.innerHTML = '';
});

describe('what only one client shows', () => {
  it.each([
    ['between paragraphs', '<p>One</p><p>Two</p>', ':scope > p:last-child'],
    ['in a table cell', '<table><tbody><tr><td><p>One</p><p>Two</p></td></tr></tbody></table>', 'td > p:last-child'],
    ['in a cell of plain text', '<table><tbody><tr><td>One<b>Two</b></td></tr></tbody></table>', 'b'],
    ['in a list item', '<ul><li><p>One</p><ul><li>Two</li></ul></li></ul>', 'li > ul'],
  ])('is not shared: %s', async (_name, html, before) => {
    const { mine, other } = makePair(html);
    expect(other.root.innerHTML).toBe(html);
    mine.root.querySelector(before)!.before(fragment(STAND_IN));
    await tick();
    expect(other.root.innerHTML).toBe(html);
    // It stays where it is while others write.
    const text = [...other.root.querySelectorAll('p, td, li, b')].reverse().find((element) => element.textContent === 'Two')!;
    text.append(' more');
    await tick();
    expect(mine.root.textContent).toBe('OneTwo more');
    expect(mine.root.querySelectorAll('[data-rte-media-pending]')).toHaveLength(1);
    expect(mine.root.innerHTML.indexOf('pending')).toBeLessThan(mine.root.innerHTML.indexOf('Two'));
    // Stored: now it is there for everyone, in its place.
    mine.root.querySelector('[data-rte-media-pending]')!.replaceWith(fragment(PHOTO));
    await tick();
    expect(other.root.innerHTML).toBe(mine.root.innerHTML);
    expect(other.root.innerHTML).toMatch(/One.*<img.*Two/);
  });

  it('keeps the caret behind it where it is', async () => {
    const { mine, other } = makePair('<p>One</p><p>Two</p>');
    mine.root.firstElementChild!.after(fragment(STAND_IN));
    await tick();
    const text = mine.root.lastElementChild!.firstChild!;
    document.getSelection()!.collapse(text, 3);
    other.root.lastElementChild!.firstChild!.nodeValue = 'xTwo';
    await tick();
    const { anchorNode, anchorOffset } = document.getSelection()!;
    expect([anchorNode!.textContent, anchorOffset]).toEqual(['xTwo', 4]);
  });

  it('leaves one from an older client in the shared document, and does not show it', async () => {
    const { mine, other } = makePair('<p>One</p>');
    const shared = other.doc.getXmlFragment('content');
    const old = new Y.XmlElement('figure');
    old.setAttribute('data-rte-media-pending', 'x');
    shared.insert(1, [old]);
    await tick();
    expect(mine.root.querySelector('figure')).toBeNull();
    mine.root.firstElementChild!.append('!');
    await tick();
    expect(shared.toArray()).toHaveLength(2);
    shared.delete(1, 1);
    await tick();
    expect(mine.root.innerHTML).toBe('<p>One!</p>');
  });
});
