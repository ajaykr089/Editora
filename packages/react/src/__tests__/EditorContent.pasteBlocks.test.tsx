import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { EditoraEditor } from '../index';

// Paragraphs pasted with their formatting went inside the paragraph or heading the caret was in. Saved, that HTML reads
// back as something else: a browser ends the outer paragraph where the inner one begins.

if (!(globalThis as any).ResizeObserver) {
  (globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

afterEach(cleanup);

async function pasteAt(html: string, word: string, offset: number, pasted: string) {
  const { container } = render(<EditoraEditor defaultValue={html} plugins={[]} paste={{ keepFormatting: true, clean: false }} />);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const content = container.querySelector('.rte-content') as HTMLElement;
  const range = document.createRange();
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  while (node && !node.data.includes(word)) node = walker.nextNode() as Text | null;
  if (node) range.setStart(node, node.data.indexOf(word) + offset);
  else range.setStart(content, 0);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  const event = new Event('paste', { bubbles: true, cancelable: true }) as any;
  event.clipboardData = { getData: (type: string) => (type === 'text/html' ? pasted : 'text') };
  content.dispatchEvent(event);
  const caret = window.getSelection()!.getRangeAt(0);
  const before = document.createRange();
  before.selectNodeContents(content);
  before.setEnd(caret.startContainer, caret.startOffset);
  return { html: content.innerHTML, before: before.toString() };
}

const TWO = '<p>first</p><p>second</p>';

describe('<EditoraEditor> pastes blocks where they fit', () => {
  it.each([
    ['the middle of a paragraph', '<p>start end</p>', 'start', 6, TWO, '<p>start first</p><p>secondend</p>', 'start firstsecond'],
    ['the end of a paragraph', '<p>start</p>', 'start', 5, TWO, '<p>startfirst</p><p>second</p>', 'startfirstsecond'],
    ['the start of a heading', '<p>One</p><h2 id="t">Head</h2>', 'Head', 0, TWO, '<p>One</p><p>first</p><h2 id="t">secondHead</h2>', 'Onefirstsecond'],
    ['a line, as one paragraph', '<p>start end</p>', 'start', 6, '<p>mid <b>b</b> </p>', '<p>start mid <b>b</b> end</p>', 'start mid b '],
    ['a paragraph, as a list', '<p>start</p>', 'start', 5, '<ul><li>a</li></ul>', '<p>start</p><ul><li>a</li></ul>', 'starta'],
    ['a list item', '<ul><li>item</li></ul>', 'item', 4, TWO, '<ul><li>itemfirst<br>second</li></ul>', 'itemfirstsecond'],
  ])('into %s', async (_name, html, word, offset, pasted, result, caret) => {
    const done = await pasteAt(html, word, offset, pasted);
    expect(done.html).toBe(result);
    expect(done.before).toBe(caret);
  });
});
