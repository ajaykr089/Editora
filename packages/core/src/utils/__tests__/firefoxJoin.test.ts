import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { joinBlocks, joinSelectedBlocks, keepTextInFirefoxJoin } from '../firefoxJoin';

const FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:162.0) Gecko/20100101 Firefox/162.0';
const CHROME = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36';
const LINE = 'The <b>bold</b> end';

const actAsFirefox = () => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(FIREFOX);
let userAgent: ReturnType<typeof actAsFirefox>;
beforeEach(() => {
  userAgent = actAsFirefox();
});
afterEach(() => {
  userAgent.mockRestore();
  document.body.innerHTML = '';
});

/** An editor with `html`, and the range from `[` to `]` in it. */
function editor(html: string): { root: HTMLElement; range: Range } {
  const root = document.createElement('div');
  root.contentEditable = 'true';
  root.innerHTML = html;
  document.body.append(root);
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const spots: Record<string, [Text, number]> = {};
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    for (const mark of '[]') {
      const at = node.data.indexOf(mark);
      if (at < 0) continue;
      node.data = node.data.replace(mark, '');
      spots[mark] = [node, at];
    }
  }
  range.setStart(...spots['[']);
  range.setEnd(...spots[']']);
  return { root, range };
}

function caretOffset(root: HTMLElement): number {
  const selection = getSelection()!;
  expect(selection.isCollapsed).toBe(true);
  const before = document.createRange();
  before.selectNodeContents(root);
  before.setEnd(selection.anchorNode!, selection.anchorOffset);
  return before.toString().length;
}

/** A `beforeinput` whose target range is `range`, as the browser reports it, with the caret at its end. */
function beforeInput(inputType: string, range: Range, selected = false): InputEvent {
  const selection = getSelection()!;
  selection.removeAllRanges();
  if (selected) selection.addRange(range.cloneRange());
  else selection.collapse(range.endContainer, range.endOffset);
  const event = new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'getTargetRanges', { value: () => [range] });
  return event;
}

describe('joinBlocks', () => {
  const cases: Array<[name: string, html: string, joined: string, caret: number]> = [
    ['a paragraph into a heading', `<h2>Service[</h2><p>]${LINE}</p>`, `<h2>Service${LINE}</h2>`, 7],
    ['with a line break at the end', `<h2>Service[</h2><p>]${LINE}<br></p>`, `<h2>Service${LINE}</h2>`, 7],
    ['only the first line', '<h2>Service[</h2><p>]One <b>b</b><br>Two</p>', '<h2>ServiceOne <b>b</b></h2><p>Two</p>', 7],
    ['a line that starts bold', '<h2>Service[</h2><p><b>]bold</b> and <i>it</i></p>', '<h2>Service<b>bold</b> and <i>it</i></h2>', 7],
    ['a paragraph into a list item', `<ul><li>One[</li></ul><p>]${LINE}</p>`, `<ul><li>One${LINE}</li></ul>`, 3],
    ['the only list item', `<h2>x[</h2><ul><li>]${LINE}</li></ul>`, `<h2>x${LINE}</h2>`, 1],
    ['one of two list items', `<h2>x[</h2><ul><li>]${LINE}</li><li>two</li></ul>`, `<h2>x${LINE}</h2><ul><li>two</li></ul>`, 1],
    ['a list item with a list in it', `<h2>x[</h2><ul><li>]${LINE}<ul><li>b</li></ul></li></ul>`, `<h2>x${LINE}</h2><ul><li><ul><li>b</li></ul></li></ul>`, 1],
    ['a quote', `<h2>x[</h2><blockquote><p>]${LINE}</p></blockquote>`, `<h2>x${LINE}</h2>`, 1],
    ['behind italic text, not into it', `<h2>Ser<i>vice[</i></h2><p>]${LINE}</p>`, `<h2>Ser<i>vice</i>${LINE}</h2>`, 7],
    ['a selection', '<h2>Ser[vice</h2><p>mid</p><p>Th]e <b>bold</b> end</p>', '<h2>Sere <b>bold</b> end</h2>', 3],
    ['a selection that ends in bold text', '<h2>Ser[vice</h2><p>The <b>bo]ld</b> end</p>', '<h2>Ser<b>ld</b> end</h2>', 3],
    ['a selection of a whole italic word', '<h2>Ser<i>[vice</i></h2><p>Th]e <b>bold</b> end</p>', '<h2>Sere <b>bold</b> end</h2>', 3],
    ['a selection that ends inside a mention', '<h2>x[y</h2><p>Hi <span contenteditable="false">@An]n</span> <b>b</b></p>', '<h2>x<span contenteditable="false">@Ann</span> <b>b</b></h2>', 1],
    ['a selection that starts inside a mention', '<h2>x <span contenteditable="false">@A[nn</span> y</h2><p>Th]e <b>b</b></p>', '<h2>x <span contenteditable="false">@Ann</span>e <b>b</b></h2>', 6],
    ['a mention', '<h2>x[</h2><p>]Hi <span contenteditable="false">@a</span></p>', '<h2>xHi <span contenteditable="false">@a</span></h2>', 1],
  ];
  it.each(cases)('joins %s', (_name, html, joined, caret) => {
    const { root, range } = editor(html);
    expect(joinBlocks(root, range)).toBe(true);
    expect(root.innerHTML).toBe(joined);
    expect(caretOffset(root)).toBe(caret);
  });

  it.each([
    ['blocks of the same kind', `<p>One[</p><p>]${LINE}</p>`],
    ['plain text', '<h2>One[</h2><p>]Two</p>'],
    ['a range inside one block', `<p>[x]${LINE}</p>`],
    ['a table cell and the paragraph below', `<table><tbody><tr><td>c[</td></tr></tbody></table><p>]${LINE}</p>`],
    ['a block that cannot be edited', `<h2 contenteditable="false">x[</h2><p>]${LINE}</p>`],
  ])('leaves %s to the browser', (_name, html) => {
    const { root, range } = editor(html);
    const before = root.innerHTML;
    expect(joinBlocks(root, range)).toBe(false);
    expect(root.innerHTML).toBe(before);
  });

  it('moves the elements themselves, not copies', () => {
    const { root, range } = editor(`<h2>x[</h2><p>]${LINE}</p>`);
    const bold = root.querySelector('b');
    joinBlocks(root, range);
    expect(root.querySelector('b')).toBe(bold);
  });
});

describe('keepTextInFirefoxJoin', () => {
  function listen(root: HTMLElement) {
    const inputs: string[] = [];
    root.addEventListener('beforeinput', (event) => keepTextInFirefoxJoin(root, event as InputEvent));
    root.addEventListener('input', (event) => inputs.push((event as InputEvent).inputType));
    return inputs;
  }

  it('makes the join for Backspace and Delete, and reports it once', () => {
    for (const type of ['deleteContentBackward', 'deleteContentForward']) {
      const { root, range } = editor(`<h2>Service[</h2><p>]${LINE}</p>`);
      const inputs = listen(root);
      const event = beforeInput(type, range);
      root.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(root.innerHTML).toBe(`<h2>Service${LINE}</h2>`);
      expect(inputs).toEqual([type]);
    }
  });

  it('joins the selected blocks before typed text goes in, which the browser still inserts', () => {
    const { root, range } = editor('<h2>Ser[vice</h2><p>Th]e <b>bold</b> end</p>');
    const inputs = listen(root);
    const event = beforeInput('insertText', range, true);
    root.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(root.innerHTML).toBe('<h2>Sere <b>bold</b> end</h2>');
    expect(caretOffset(root)).toBe(3);
    expect(inputs).toEqual([]);
  });

  it('leaves the edit to a plugin that cancels the event, also one that listens later', () => {
    const { root, range } = editor(`<h2>Service[</h2><p>]${LINE}</p>`);
    const inputs = listen(root);
    root.addEventListener('beforeinput', (event) => event.preventDefault());
    const before = root.innerHTML;
    root.dispatchEvent(beforeInput('deleteContentBackward', range));
    expect(root.innerHTML).toBe(before);
    expect(inputs).toEqual([]);
  });

  it('leaves word deletion at the edge of a block to the browser', () => {
    for (const type of ['deleteWordBackward', 'deleteWordForward']) {
      const { root, range } = editor(`<h2>[Service</h2><p>]${LINE}</p>`);
      listen(root);
      const event = beforeInput(type, range);
      root.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(root.querySelector('p')).not.toBeNull();
    }
  });

  it('joins the blocks text is cut or dragged out of', () => {
    for (const type of ['deleteByCut', 'deleteByDrag']) {
      const { root, range } = editor('<h2>Ser[vice</h2><p>Th]e <b>bold</b> end</p>');
      const inputs = listen(root);
      root.dispatchEvent(beforeInput(type, range, true));
      expect(root.innerHTML).toBe('<h2>Sere <b>bold</b> end</h2>');
      expect(inputs).toEqual([type]);
    }
  });

  it('does nothing in other browsers', () => {
    userAgent.mockReturnValue(CHROME);
    const { root, range } = editor('<h2>Ser[vice</h2><p>Th]e <b>bold</b> end</p>');
    listen(root);
    const before = root.innerHTML;
    const event = beforeInput('deleteContentBackward', range, true);
    root.dispatchEvent(event);
    joinSelectedBlocks(root);
    expect(event.defaultPrevented).toBe(false);
    expect(root.innerHTML).toBe(before);
  });
});

describe('joinSelectedBlocks', () => {
  it('joins what is selected, with the caret at the join', () => {
    const { root, range } = editor('<h2>Ser[vice</h2><p>Th]e <b>bold</b> end</p>');
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    joinSelectedBlocks(root);
    expect(root.innerHTML).toBe('<h2>Sere <b>bold</b> end</h2>');
    expect(caretOffset(root)).toBe(3);
  });
});

it('is the same as the copy the plugins use', () => {
  const code = (path: string) =>
    readFileSync(resolve(__dirname, path), 'utf8').replace(/^\/\/.*\n/, '').replace(/from '.*shadowSelection'/, '');
  expect(code('../../../../plugins/shared/firefoxJoin.ts')).toBe(code('../firefoxJoin.ts'));
});
