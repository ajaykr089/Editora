import { afterEach, describe, expect, it } from 'vitest';
import { JOIN_INPUT_TYPE, rememberInlineStyles, removeJoinStyles } from '../joinStyles';

const FONT = 'Inter, sans-serif';

function editor(html: string): HTMLElement {
  const root = document.createElement('div');
  root.contentEditable = 'true';
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

function caretIn(node: Node, offset: number): void {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  getSelection()!.removeAllRanges();
  getSelection()!.addRange(range);
}

/** Does what Chromium's join does: moves the second paragraph's text into the first, wrapped in a span. */
function browserJoin(root: HTMLElement, style: string): Text {
  const [first, second] = Array.from(root.querySelectorAll('p'));
  const span = document.createElement('span');
  span.setAttribute('style', style);
  const moved = second.firstChild as Text;
  span.append(moved);
  first.append(span);
  second.remove();
  return moved;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('removeJoinStyles', () => {
  it('runs for the edits that can join blocks', () => {
    for (const type of ['deleteContentBackward', 'deleteContentForward', 'deleteWordBackward', 'insertParagraph', 'insertText']) {
      expect(JOIN_INPUT_TYPE.test(type)).toBe(true);
    }
    expect(JOIN_INPUT_TYPE.test('formatBold')).toBe(false);
    expect(JOIN_INPUT_TYPE.test('historyUndo')).toBe(false);
  });

  it('unwraps the span a join made when its style changes nothing', () => {
    const root = editor(`<p style="font-family: ${FONT}">Second paragraph.</p><p style="font-family: ${FONT}">Third paragraph.</p>`);
    caretIn(root.querySelectorAll('p')[1].firstChild!, 0);
    const before = rememberInlineStyles(root);
    const moved = browserJoin(root, `font-family: ${FONT}`);
    caretIn(moved, 0);
    expect(removeJoinStyles(root, before)).toBe(true);
    expect(root.innerHTML).toBe(`<p style="font-family: ${FONT}">Second paragraph.Third paragraph.</p>`);
    // The caret stays at the join.
    expect(getSelection()!.anchorNode).toBe(moved);
    expect(getSelection()!.anchorOffset).toBe(0);
  });

  it('keeps a span whose style does change the text', () => {
    const root = editor(`<p style="font-family: ${FONT}">One.</p><p>Two.</p>`);
    caretIn(root.querySelectorAll('p')[1].firstChild!, 0);
    const before = rememberInlineStyles(root);
    const moved = browserJoin(root, 'font-family: Georgia, serif');
    caretIn(moved, 0);
    expect(removeJoinStyles(root, before)).toBe(false);
    expect(root.querySelector('span')?.getAttribute('style')).toBe('font-family: Georgia, serif');
  });

  it('leaves spans that were there before the edit alone', () => {
    const root = editor(`<p style="font-family: ${FONT}">A <span style="font-family: ${FONT}">word</span>.</p><p>Next.</p>`);
    caretIn(root.querySelectorAll('p')[1].firstChild!, 0);
    const before = rememberInlineStyles(root);
    caretIn(root.querySelector('p')!.firstChild!, 1);
    expect(removeJoinStyles(root, before)).toBe(false);
    expect(root.querySelector('span')).not.toBeNull();
  });

  it('keeps a span with a class, taking only its redundant style', () => {
    const root = editor(`<p style="font-family: ${FONT}">One.</p><p>Two.</p>`);
    caretIn(root.querySelectorAll('p')[1].firstChild!, 0);
    const before = rememberInlineStyles(root);
    const moved = browserJoin(root, `font-family: ${FONT}`);
    moved.parentElement!.className = 'mention';
    caretIn(moved, 0);
    expect(removeJoinStyles(root, before)).toBe(true);
    expect(root.querySelector('p')!.innerHTML).toBe('One.<span class="mention">Two.</span>');
  });

  it('takes the redundant style the join wrote on a bold or link, and keeps the rest', () => {
    const root = editor(`<p style="font-family: ${FONT}">One.</p><p>Two <b>bold</b> <a href="#x">link</a>.</p>`);
    caretIn(root.querySelectorAll('p')[1].firstChild!, 0);
    const before = rememberInlineStyles(root);
    const [first, second] = Array.from(root.querySelectorAll('p'));
    second.querySelector('b')!.setAttribute('style', `font-family: ${FONT}`);
    second.querySelector('a')!.setAttribute('style', `font-family: ${FONT}; color: red`);
    first.append(...Array.from(second.childNodes));
    second.remove();
    caretIn(first.childNodes[1], 0);
    expect(removeJoinStyles(root, before)).toBe(true);
    expect(first.innerHTML).toBe('One.Two <b>bold</b> <a href="#x" style="color: red;">link</a>.');
  });

  it('leaves a style the author had set before the edit', () => {
    const root = editor(`<p style="font-family: ${FONT}">One <b style="font-family: ${FONT}">b</b>.</p><p>Two.</p>`);
    caretIn(root.querySelectorAll('p')[1].firstChild!, 0);
    const before = rememberInlineStyles(root);
    caretIn(root.querySelector('p')!.firstChild!, 1);
    expect(removeJoinStyles(root, before)).toBe(false);
    expect(root.querySelector('b')!.getAttribute('style')).toBe(`font-family: ${FONT}`);
  });

  it('does nothing without a note from before the edit', () => {
    const root = editor(`<p style="font-family: ${FONT}"><span style="font-family: ${FONT}">x</span></p>`);
    caretIn(root.querySelector('span')!.firstChild!, 0);
    expect(removeJoinStyles(root, null)).toBe(false);
  });
});

describe('the look of the block that went away', () => {
  const LOOKS = '<style>h2 { font-size: 24px; color: rgb(10, 10, 10); } p, li { font-size: 16px; color: rgb(51, 51, 51); }</style>';
  const GIVEN = 'font-size: 16px; color: rgb(51, 51, 51);';

  function page(html: string): HTMLElement {
    document.head.innerHTML = LOOKS;
    return editor(html);
  }
  afterEach(() => {
    document.head.innerHTML = '';
  });

  /** Joins the second block to the first as the browsers do, with `moved` as what they make of its content. */
  function join(root: HTMLElement, moved: string, inputType = 'deleteContentBackward'): void {
    const [first, second] = [root.children[0], root.children[1]];
    if (getSelection()!.isCollapsed && inputType === 'deleteContentBackward') caretIn(second, 0);
    const before = rememberInlineStyles(root, inputType);
    const at = first.childNodes.length;
    first.insertAdjacentHTML('beforeend', moved);
    second.remove();
    caretIn(first, at);
    removeJoinStyles(root, before);
  }

  it('leaves plain text with the look of the block it joins', () => {
    const root = page('<h2>Service</h2><p>The burner</p>');
    join(root, `<span style="${GIVEN}">The burner</span>`);
    expect(root.innerHTML).toBe('<h2>ServiceThe burner</h2>');
  });

  it('does so for Delete at the end of the block above, and for a list item', () => {
    const root = page('<h2>Service</h2><li>One item</li>');
    caretIn(root.children[0].firstChild!, 7);
    join(root, `<span style="${GIVEN}">One item</span>`, 'deleteContentForward');
    expect(root.innerHTML).toBe('<h2>ServiceOne item</h2>');
  });

  it('does so for a selection over two blocks', () => {
    const root = page('<h2>Service</h2><p>The burner</p>');
    const [heading, paragraph] = Array.from(root.children);
    getSelection()!.setBaseAndExtent(heading.firstChild!, 3, paragraph.firstChild!, 4);
    const before = rememberInlineStyles(root, 'insertText');
    heading.innerHTML = `Serx<span style="${GIVEN}">burner</span>`;
    paragraph.remove();
    caretIn(heading.firstChild!, 4);
    expect(removeJoinStyles(root, before)).toBe(true);
    expect(root.innerHTML).toBe('<h2>Serxburner</h2>');
  });

  it('takes a value copied from a rule, which computes to something else in the new block', () => {
    const root = page('<p>Before</p><h2>Head</h2>');
    join(root, '<span style="font-size: 1.5em; color: rgb(10, 10, 10);">Head</span>');
    expect(root.innerHTML).toBe('<p>BeforeHead</p>');
  });

  it('keeps what the author set on spans, bold text and links', () => {
    const root = page('<h2>Service</h2><p>The <span style="color: red;">red</span> <b style="font-size: 30px;">big</b> <a href="#x">link</a></p>');
    join(
      root,
      `<span style="${GIVEN}">The </span><span style="font-size: 16px; color: red;">red</span><span style="${GIVEN}"> </span>` +
        `<b style="color: rgb(51, 51, 51); font-size: 30px;">big</b><span style="${GIVEN}"> </span><a href="#x" style="${GIVEN}">link</a>`,
    );
    expect(root.innerHTML).toBe('<h2>ServiceThe <span style="color: red;">red</span> <b style="font-size: 30px;">big</b> <a href="#x">link</a></h2>');
  });

  it('keeps a style the author set even when it is the same as that of the block', () => {
    const root = page(`<h2>Service</h2><p>The <span style="${GIVEN}">same</span></p>`);
    join(root, `<span style="${GIVEN}">The </span><span style="${GIVEN}">same</span>`);
    expect(root.innerHTML).toBe(`<h2>ServiceThe <span style="${GIVEN}">same</span></h2>`);
  });

  it('takes the background a quote gave its text', () => {
    const root = page('<h2>Service</h2><blockquote style="background-color: rgb(240, 240, 240);"><p>Quoted</p></blockquote>');
    caretIn(root.children[0].firstChild!, 7);
    join(root, `<span style="background-color: rgb(240, 240, 240); ${GIVEN}">Quoted</span>`, 'deleteContentForward');
    expect(root.innerHTML).toBe('<h2>ServiceQuoted</h2>');
  });

  it('keeps a color or size chosen for the text being typed', () => {
    for (const style of [GIVEN, 'font-size: 24px;']) {
      const root = page('<h2>Service</h2><p>The burner</p>');
      const paragraph = root.children[1];
      caretIn(paragraph.firstChild!, 0);
      const before = rememberInlineStyles(root, 'insertText');
      paragraph.insertAdjacentHTML('afterbegin', `<span style="${style}">x</span>`);
      caretIn(paragraph.firstChild!.firstChild!, 1);
      expect(removeJoinStyles(root, before)).toBe(false);
      expect(paragraph.innerHTML).toBe(`<span style="${style}">x</span>The burner`);
      root.remove();
    }
  });
});
