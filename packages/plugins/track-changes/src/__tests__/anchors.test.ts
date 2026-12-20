import { afterEach, describe, expect, it } from 'vitest';
import { TrackChangesPlugin } from '../TrackChangesPlugin.native';
import { EDITOR_PLUGINS } from '../../../shared/editorPlugins';

// Suggestions live in the document as insert/delete markers, so they move with their text. These tests edit the
// text around and across them, the cases where suggestion anchoring usually breaks: typing next to someone else's
// suggestion, rewriting a sentence that holds one, deleting across paragraphs and across another reviewer's
// deletion.

const INS = (author: string, text: string) =>
  `<span class="rte-track-insert" data-track-change="insert" contenteditable="false" data-track-author="${author}">${text}</span>`;
const DEL = (author: string, html: string) =>
  `<span class="rte-track-delete" data-track-change="delete" contenteditable="false" data-track-author="${author}">${html}</span>`;
const JOIN = (author: string) =>
  `<span class="rte-track-para" data-track-change="join" contenteditable="false" data-track-author="${author}"></span>`;

function editor(html: string, author = 'Bob') {
  const plugin = TrackChangesPlugin({ author, includeTimestamp: false });
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', 'true');
  (root as any)[EDITOR_PLUGINS] = [plugin];
  const content = document.createElement('div');
  content.className = 'rte-content';
  content.setAttribute('contenteditable', 'true');
  content.innerHTML = html;
  root.appendChild(content);
  document.body.appendChild(root);
  const context = { contentElement: content };
  expect(plugin.commands!.toggleTrackChanges(undefined, context)).toBe(true);
  const run = (command: string) => (plugin.commands as any)[command](undefined, context);
  return { content, plugin, run };
}

/** The text node holding `text` (first match) under `root`. */
function textNode(root: Node, text: string): Text {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if ((node as Text).data.includes(text)) return node as Text;
  }
  throw new Error(`no text node with "${text}"`);
}

function select(start: [Node, number], end: [Node, number] = start) {
  const range = document.createRange();
  range.setStart(start[0], start[1]);
  range.setEnd(end[0], end[1]);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Put the caret (or selection) at `|` markers in a text node: `at(content, 'hel|lo')`. */
function at(root: Node, marked: string) {
  const parts = marked.split('|');
  const text = textNode(root, parts.join(''));
  const base = text.data.indexOf(parts.join(''));
  const start = base + parts[0].length;
  const end = parts.length === 3 ? start + parts[1].length : start;
  select([text, start], [text, end]);
}

function input(content: HTMLElement, inputType: string, data?: string) {
  const event = new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true });
  content.dispatchEvent(event);
  return event.defaultPrevented;
}

const type = (content: HTMLElement, text: string) => input(content, 'insertText', text);

afterEach(() => {
  document.body.innerHTML = '';
});

describe('typing near a suggestion', () => {
  it('puts text typed mid-word at the caret, not into a suggestion earlier in the paragraph', () => {
    const { content } = editor(`<p>${INS('Ana', 'very ')}hello world</p>`);
    at(content, 'hel|lo world');
    type(content, 'X');
    expect(content.innerHTML).toBe(`<p>${INS('Ana', 'very ')}hel${INS('Bob', 'X')}lo world</p>`);
  });

  it('puts text typed mid-word at the caret, not into a suggestion later in the paragraph', () => {
    const { content } = editor(`<p>hello world${INS('Ana', ' again')}</p>`);
    at(content, 'hel|lo world');
    type(content, 'X');
    expect(content.innerHTML).toBe(`<p>hel${INS('Bob', 'X')}lo world${INS('Ana', ' again')}</p>`);
  });

  it("does not add to another reviewer's suggestion when typing right after it", () => {
    const { content } = editor(`<p>a${INS('Ana', 'bc')}d</p>`);
    const p = content.querySelector('p')!;
    select([p, 2]);
    type(content, 'X');
    expect(content.innerHTML).toBe(`<p>a${INS('Ana', 'bc')}${INS('Bob', 'X')}d</p>`);
  });

  it('keeps adding to your own suggestion as you type', () => {
    const { content } = editor('<p>ad</p>');
    at(content, 'a|d');
    type(content, 'b');
    type(content, 'c');
    expect(content.innerHTML).toBe(`<p>a${INS('Bob', 'bc')}d</p>`);
  });
});

describe('rewriting text that holds a suggestion', () => {
  it("keeps another reviewer's insertion inside the deletion, so each change can still be decided on its own", () => {
    const { content, run, plugin } = editor(`<p>The ${INS('Ana', 'quick ')}fox ran.</p>`);
    const p = content.querySelector('p')!;
    select([textNode(p, 'The '), 0], [textNode(p, 'fox ran.'), 'fox ran'.length]);
    type(content, 'A cat sat');
    expect(content.innerHTML).toBe(
      `<p>${DEL('Bob', `The ${INS('Ana', 'quick ')}fox ran`)}${INS('Bob', 'A cat sat')}.</p>`,
    );

    // Rejecting the rewrite brings Ana's suggestion back exactly as it was.
    const bob = Array.from(content.querySelectorAll('[data-track-author="Bob"]'));
    bob.forEach((marker) => expect((plugin.commands as any).rejectTrackChange(marker, { contentElement: content })).toBe(true));
    expect(content.innerHTML).toBe(`<p>The ${INS('Ana', 'quick ')}fox ran.</p>`);
    void run;
  });

  it('drops your own pending insertion when you delete it, instead of marking it deleted', () => {
    const { content } = editor(`<p>The ${INS('Bob', 'quick ')}fox.</p>`);
    const p = content.querySelector('p')!;
    select([textNode(p, 'The '), 0], [textNode(p, 'fox.'), 3]);
    input(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe(`<p>${DEL('Bob', 'The fox')}.</p>`);
  });

  it('accepting all after a rewrite leaves only the new text', () => {
    const { content, run } = editor(`<p>The ${INS('Ana', 'quick ')}fox ran.</p>`);
    const p = content.querySelector('p')!;
    select([textNode(p, 'The '), 0], [textNode(p, 'fox ran.'), 'fox ran'.length]);
    type(content, 'A cat sat');
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>A cat sat.</p>');
  });

  it('rejecting all after a rewrite restores the original text', () => {
    const { content, run } = editor(`<p>The ${INS('Ana', 'quick ')}fox ran.</p>`);
    const p = content.querySelector('p')!;
    select([textNode(p, 'The '), 0], [textNode(p, 'fox ran.'), 'fox ran'.length]);
    type(content, 'A cat sat');
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>The fox ran.</p>');
  });
});

describe('deleting across structure and other deletions', () => {
  it('marks a deletion across two paragraphs inside each paragraph, and the break between them, and rejecting it restores both', () => {
    const original = '<p>first para</p><p>second para</p>';
    const { content, run } = editor(original);
    select([textNode(content, 'first'), 6], [textNode(content, 'second'), 6]);
    input(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe(`<p>first ${DEL('Bob', 'para')}</p><p>${JOIN('Bob')}${DEL('Bob', 'second')} para</p>`);
    expect(content.querySelector('.rte-track-delete p')).toBeNull();
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe(original);
  });

  it('leaves the newline between two paragraphs alone', () => {
    const original = '<p>first para</p>\n<p>second para</p>';
    const { content, run } = editor(original);
    select([textNode(content, 'first'), 6], [textNode(content, 'second'), 6]);
    input(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe(`<p>first ${DEL('Bob', 'para')}</p>\n<p>${JOIN('Bob')}${DEL('Bob', 'second')} para</p>`);
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe(original);
  });

  it('accepting a deletion across paragraphs removes the text and joins the paragraphs', () => {
    const { content, run } = editor('<p>first para</p><p>middle</p><p>second para</p>');
    select([textNode(content, 'first'), 6], [textNode(content, 'second'), 6]);
    input(content, 'deleteContentBackward');
    run('acceptAllTrackChanges');
    expect(content.innerHTML).toBe('<p>first  para</p>');
  });

  it("keeps another reviewer's deletion as theirs when a larger deletion covers it", () => {
    const { content } = editor(`<p>one ${DEL('Ana', 'two')} three</p>`);
    const p = content.querySelector('p')!;
    select([textNode(p, 'one '), 0], [textNode(p, ' three'), 6]);
    input(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe(`<p>${DEL('Bob', 'one ')}${DEL('Ana', 'two')}${DEL('Bob', ' three')}</p>`);
  });

  it("does not merge a deletion into another reviewer's deletion next to it", () => {
    const { content } = editor(`<p>${DEL('Ana', 'two')}three</p>`);
    at(content, 'three|');
    for (let i = 0; i < 5; i += 1) input(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe(`<p>${DEL('Ana', 'two')}${DEL('Bob', 'three')}</p>`);
  });

  it('merges your own neighbouring deletions into one', () => {
    const { content } = editor('<p>three</p>');
    at(content, 'three|');
    for (let i = 0; i < 5; i += 1) input(content, 'deleteContentBackward');
    expect(content.innerHTML).toBe(`<p>${DEL('Bob', 'three')}</p>`);
  });
});

describe('formatting around a suggestion', () => {
  it('deletes text that spans a bold run without moving it out of the bold', () => {
    const { content, run } = editor('<p>he<b>llo</b> world</p>');
    select([textNode(content, 'he'), 1], [textNode(content, 'llo'), 2]);
    input(content, 'deleteContentBackward');
    run('rejectAllTrackChanges');
    expect(content.innerHTML).toBe('<p>he<b>llo</b> world</p>');
  });
});
