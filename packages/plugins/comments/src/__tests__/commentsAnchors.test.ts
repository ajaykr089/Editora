import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CommentsPlugin, addCommentCommand, deleteComment, getAllComments, reopenComment, resolveComment } from '../CommentsPlugin.native';
import { COMMENTS_CSS } from '../styles';

// Which text a comment is on: the highlight must not take paragraphs apart, and must not grow with what is typed
// behind it. What a browser does with a keystroke is written out here, since jsdom does not edit.

let root: HTMLElement;
let content: HTMLElement;
let plugin: ReturnType<typeof CommentsPlugin>;

const anchors = () => Array.from(content.querySelectorAll<HTMLElement>('.rte-comment-anchor'));
/** The document with only what matters of a highlight: `[text]`, and `[#text]` for the one with the id. */
const shape = () => {
  const copy = content.cloneNode(true) as HTMLElement;
  Array.from(copy.querySelectorAll('.rte-comment-anchor')).reverse().forEach((anchor) => {
    anchor.replaceWith(anchor.id ? '[#' : '[', ...Array.from(anchor.childNodes), ']');
  });
  return copy.innerHTML;
};

function find(text: string): [Text, number] {
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const at = (walker.currentNode as Text).data.indexOf(text);
    if (at !== -1) return [walker.currentNode as Text, at];
  }
  throw new Error(`no "${text}"`);
}

function select(first: string, last = first): void {
  const range = document.createRange();
  range.setStart(...find(first));
  const [node, at] = find(last);
  range.setEnd(node, at + last.length);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

function comment(html: string, first: string, last = first): string {
  content.innerHTML = html;
  select(first, last);
  return addCommentCommand('Ann', 'A note');
}

const caret = (node: Node, offset: number) => window.getSelection()!.collapse(node, offset);
const caretBehind = (text: string) => {
  const [node, at] = find(text);
  caret(node, at + text.length);
};
const fire = (type: string, inputType: string, data: string | null = null) => {
  const event = new InputEvent(type, { bubbles: true, cancelable: type === 'beforeinput', inputType, data });
  content.dispatchEvent(event);
  return event;
};
/** Types as the browsers do: into the text the caret is in, or at the end of the text before it. */
function type(text: string, into?: Text): void {
  Array.from(text).forEach((letter, index) => {
    fire('beforeinput', 'insertText', letter);
    const selection = window.getSelection()!;
    const node = index === 0 && into ? into : (selection.focusNode as Text);
    const at = node === selection.focusNode ? selection.focusOffset : node.length;
    node.insertData(at, letter);
    caret(node, at + 1);
    fire('input', 'insertText', letter);
  });
}

beforeEach(() => {
  document.body.innerHTML = '<div class="rte-editor"><div class="rte-content" contenteditable="true"></div></div>';
  root = document.querySelector('.rte-editor') as HTMLElement;
  content = document.querySelector('.rte-content') as HTMLElement;
  plugin = CommentsPlugin();
  (window as any).__editoraCommandEditorRoot = root;
});

afterEach(() => {
  plugin.destroy?.();
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = '';
});

describe('a comment on text in several paragraphs', () => {
  it('leaves the paragraphs whole, with one highlight in each and the id on the first', () => {
    const id = comment('<p>One two</p><p>three four</p>', 'two', 'three');
    expect(shape()).toBe('<p>One [#two]</p><p>[three] four</p>');
    expect(anchors().map((anchor) => anchor.getAttribute('data-comment-id'))).toEqual([id, id]);
    expect(getAllComments()[0]).toMatchObject({ anchorId: anchors()[0].id, selectedText: 'two three' });
  });

  it('is resolved, reopened and deleted in every one', () => {
    const id = comment('<p>One two</p><p>three four</p>', 'two', 'three');
    const resolved = () => anchors().map((anchor) => anchor.classList.contains('rte-comment-anchor-resolved'));
    resolveComment(id, 'Ann');
    expect(resolved()).toEqual([true, true]);
    reopenComment(id);
    expect(resolved()).toEqual([false, false]);
    deleteComment(id);
    expect(content.innerHTML).toBe('<p>One two</p><p>three four</p>');
  });

  it('goes into list items and table cells, and not between them', () => {
    comment('<ul>\n<li>aa bb</li>\n<li>cc</li>\n</ul><table><tbody><tr><td>dd</td><td>ee ff</td></tr></tbody></table>', 'bb', 'ee');
    expect(shape()).toBe('<ul>\n<li>aa [#bb]</li>\n<li>[cc]</li>\n</ul><table><tbody><tr><td>[dd]</td><td>[ee] ff</td></tr></tbody></table>');
  });
});

describe('a comment in one paragraph', () => {
  it('has one highlight around formatting that is commented on as a whole', () => {
    comment('<p>One <b>two</b> three four</p>', 'One', 'three');
    expect(shape()).toBe('<p>[#One <b>two</b> three] four</p>');
  });

  it('does not cut a link in two', () => {
    comment('<p>One <a href="#x">two three</a></p>', 'One', 'two');
    expect(shape()).toBe('<p>[#One ]<a href="#x">[two] three</a></p>');
  });

  it('takes a formula, an image and a line break in as they are', () => {
    const formula = '<span class="math" contenteditable="false"><i>x</i></span>';
    comment(`<p>One ${formula}<img src="a.png">two<br>three four</p>`, 'One', 'three');
    expect(shape()).toBe(`<p>[#One ${formula}<img src="a.png">two<br>three] four</p>`);
  });

  it('marks part of a suggestion, not all of it', () => {
    const insert = (text: string) => `<span class="rte-track-insert" data-track-change="insert" contenteditable="false">${text}</span>`;
    comment(`<p>One ${insert('two three')}</p>`, 'two');
    expect(shape()).toBe(`<p>One ${insert('[#two] three')}</p>`);
  });

  it('on part of another comment stays inside it', () => {
    comment('<p>One two three</p>', 'One two');
    select('two', 'three');
    addCommentCommand('Ben', 'Another');
    expect(shape()).toBe('<p>[#One [#two]][ three]</p>');
  });
});

describe('typing behind a comment', () => {
  it('is not part of the comment', () => {
    comment('<p>One two four</p>', 'two');
    caretBehind('two');
    type('XY z');
    expect(shape()).toBe('<p>One [#two]XY z four</p>');
  });

  it('is not part of it either when the caret is on the other side of the edge', () => {
    comment('<p>One two four</p>', 'two');
    caret(find(' four')[0], 0);
    type('XY', find('two')[0]);
    expect(shape()).toBe('<p>One [#two]XY four</p>');
  });

  it('stays bold in bold text, and leaves two comments that end there', () => {
    comment('<p>One <b>two</b></p>', 'One', 'two');
    select('two');
    addCommentCommand('Ben', 'Another');
    caretBehind('two');
    type('XY');
    expect(shape()).toBe('<p>[#One <b>[#two]</b>]<b>XY</b></p>');
  });

  it('is in the document as it stays before the editor records the step', () => {
    comment('<p>One two</p>', 'two');
    let recorded = '';
    content.addEventListener('input', () => (recorded = shape()), { once: true });
    caretBehind('two');
    type('X');
    expect(recorded).toBe('<p>One [#two]X</p>');
  });

  it('is part of the comment in the middle of it, and when it takes the place of its text', () => {
    comment('<p>One two four</p>', 'two');
    caretBehind('tw');
    type('X');
    expect(shape()).toBe('<p>One [#twXo] four</p>');

    select('twXo');
    fire('beforeinput', 'insertText', '2');
    const node = find('twXo')[0];
    node.data = '2';
    caret(node, 1);
    fire('input', 'insertText', '2');
    type('.0 b');
    expect(shape()).toBe('<p>One [#2.0 b] four</p>');

    // Going away and coming back, it is typing behind the comment again.
    caretBehind('One');
    fire('beforeinput', 'insertText', '!');
    caretBehind('2.0 b');
    type('X');
    expect(shape()).toBe('<p>One [#2.0 b]X four</p>');
  });

  it('is still the comment when the host builds the content anew after each keystroke, as React does', () => {
    comment('<p>One two four</p>', 'two');
    caretBehind('two');
    fire('beforeinput', 'deleteContentBackward');
    const node = find('two')[0];
    node.data = 'tw';
    caret(node, 2);
    const rebuild = () => {
      content.innerHTML = String(content.innerHTML);
      const anchor = anchors()[0].firstChild as Text;
      caret(anchor, anchor.length);
    };
    content.addEventListener('input', rebuild);
    fire('input', 'deleteContentBackward');
    type('oo');
    content.removeEventListener('input', rebuild);
    expect(shape()).toBe('<p>One [#twoo] four</p>');
  });

  it('a composed word leaves the comment when it is finished', async () => {
    comment('<p>One two</p>', 'two');
    caretBehind('two');
    const node = find('two')[0];
    content.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    fire('beforeinput', 'insertCompositionText', '日');
    node.data = 'two日';
    caret(node, 4);
    fire('input', 'insertCompositionText', '日');
    expect(shape()).toBe('<p>One [#two日]</p>');
    content.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(shape()).toBe('<p>One [#two]日</p>');
  });

  it('Enter leaves no empty highlight in the new paragraph, and no second id', () => {
    comment('<p>One two</p>', 'two');
    caretBehind('two');
    fire('beforeinput', 'insertParagraph');
    const copy = anchors()[0].cloneNode() as HTMLElement;
    copy.innerHTML = '<br>';
    const paragraph = document.createElement('p');
    paragraph.append(copy);
    content.append(paragraph);
    caret(copy, 0);
    fire('input', 'insertParagraph');
    expect(shape()).toBe('<p>One [#two]</p><p><br></p>');
    expect(window.getSelection()!.focusNode).toBe(paragraph);
  });

  it('with track changes on, the caret is behind the comment before the suggestion is made', () => {
    comment('<p>One two four</p>', 'two');
    content.setAttribute('data-track-changes', 'true');
    caretBehind('two');
    fire('beforeinput', 'insertText', 'X');
    const { focusNode, focusOffset } = window.getSelection()!;
    expect([focusNode, focusOffset]).toEqual([content.firstChild, 2]);
  });

  it('Undo and loading a document are left alone', () => {
    comment('<p>One two</p>', 'two');
    const old = '<p>One</p><span id="old" class="rte-comment-anchor" data-comment-id="old"><p>two</p><p>three</p></span><p><span class="rte-comment-anchor" data-comment-id="old"></span>four</p>';
    content.innerHTML = old;
    content.dispatchEvent(new Event('input', { bubbles: true }));
    expect(content.innerHTML).toBe(old);
  });
});

it('no highlight is a background color, which Chrome and Safari give to what is typed after its text is deleted', () => {
  const rules = COMMENTS_CSS.match(/\.rte-comment-anchor[\w.-]* \{[^}]*\}/g)!;
  expect(rules.length).toBeGreaterThan(1);
  rules.forEach((rule) => expect(rule).not.toMatch(/background(-color)?: *(rgb|#)/));
});
