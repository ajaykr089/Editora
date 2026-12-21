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
