import { beforeEach, describe, expect, it } from 'vitest';
import { liftListsOutOfParagraphs, unwrapSelectedListItems } from '../listMarkup';

// Chromium answers a list command in a heading with the list inside it (`<h2><ul>...</ul></h2>`), which is not
// valid HTML: parsed again, it leaves an empty heading and the items lose the heading's look. These are the
// shapes it leaves (checked in Chromium), built node by node since innerHTML would re-parse them.

let root: HTMLElement;

const block = (tag: string, ...children: Array<string | Node>) => {
  const el = document.createElement(tag);
  children.forEach((child) => el.append(typeof child === 'string' ? document.createTextNode(child) : child));
  return el;
};
const list = (tag: 'ul' | 'ol', ...items: Array<string | Array<string | Node>>) =>
  block(tag, ...items.map((item) => block('li', ...(typeof item === 'string' ? [item] : item))));

beforeEach(() => {
  document.body.innerHTML = '<div id="root" contenteditable="true"></div>';
  root = document.getElementById('root') as HTMLElement;
});

describe('a list the browser put in a heading', () => {
  it('comes out, and its item keeps the heading', () => {
    root.append(block('h2', list('ul', 'Quarterly goals')));
    liftListsOutOfParagraphs(root);
    expect(root.innerHTML).toBe('<ul><li><h2>Quarterly goals</h2></li></ul>');
  });

  it('gives every item a heading of its own when two headings were made one list', () => {
    root.append(block('h3', list('ol', 'First', 'Second')));
    liftListsOutOfParagraphs(root);
    expect(root.innerHTML).toBe('<ol><li><h3>First</h3></li><li><h3>Second</h3></li></ol>');
  });

  it('keeps formatting, attributes, and text beside the list in headings of their own', () => {
    const heading = block('h2', 'Before', list('ul', ['Mixed ', block('b', 'bold'), ' text']), 'after');
    heading.setAttribute('style', 'text-align: center;');
    root.append(heading);
    liftListsOutOfParagraphs(root);
    expect(root.innerHTML).toBe(
      '<h2 style="text-align: center;">Before</h2>' +
        '<ul><li><h2 style="text-align: center;">Mixed <b>bold</b> text</h2></li></ul>' +
        '<h2 style="text-align: center;">after</h2>',
    );
  });

  it('keeps the heading id once, on the first block made from it', () => {
    const heading = block('h2', list('ul', 'One', 'Two'));
    heading.id = 'goals';
    root.append(heading);
    liftListsOutOfParagraphs(root);
    expect(root.innerHTML).toBe('<ul><li><h2 id="goals">One</h2></li><li><h2>Two</h2></li></ul>');

    root.innerHTML = '';
    const withText = block('h2', 'Intro', list('ul', 'One'));
    withText.id = 'intro';
    root.append(withText);
    liftListsOutOfParagraphs(root);
    expect(root.innerHTML).toBe('<h2 id="intro">Intro</h2><ul><li><h2>One</h2></li></ul>');
  });

  it('leaves a nested list beside the heading in its item', () => {
    root.append(block('h2', list('ul', ['Parent', list('ul', 'Child')])));
    liftListsOutOfParagraphs(root);
    expect(root.innerHTML).toBe('<ul><li><h2>Parent</h2><ul><li>Child</li></ul></li></ul>');
  });

  it('does the same for preformatted text', () => {
    root.append(block('pre', list('ul', 'code line')));
    liftListsOutOfParagraphs(root);
    expect(root.innerHTML).toBe('<ul><li><pre>code line</pre></li></ul>');
  });

  it('is valid HTML: parsing it again gives the same document', () => {
    root.append(block('h3', list('ul', 'First', 'Second')));
    liftListsOutOfParagraphs(root);
    const before = root.innerHTML;
    root.innerHTML = before;
    expect(root.innerHTML).toBe(before);
  });

  it('switches off back into the headings it was made from', () => {
    root.append(block('h3', list('ul', 'First', 'Second')));
    liftListsOutOfParagraphs(root);
    const range = document.createRange();
    range.setStart(root.querySelectorAll('h3')[0].firstChild!, 1);
    range.setEnd(root.querySelectorAll('h3')[1].firstChild!, 2);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    unwrapSelectedListItems(root, 'UL');
    expect(root.innerHTML).toBe('<h3>First</h3><h3>Second</h3>');
  });
});
