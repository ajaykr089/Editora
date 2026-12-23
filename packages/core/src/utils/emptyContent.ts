import { activeSelection } from '../ui/shadowSelection';
/**
 * The editor's empty state. An editor with a placeholder is kept truly empty (no <p><br></p>) so the
 * `:empty::before` placeholder shows, which means the first keystroke has no block to type into.
 */

/** True when there is no text and no embedded or block content: only whitespace, <br> and empty blocks. */
export function isStructurallyEmpty(el: HTMLElement): boolean {
  const text = (el.textContent || '').replace(/\u200B/g, '').trim();
  if (text.length > 0) return false;
  return !el.querySelector('img, video, audio, table, iframe, hr, pre, blockquote, ul, ol, figure, math, svg');
}

/**
 * When the editor holds no block yet (empty, or only whitespace/<br>), put an empty paragraph in it and the
 * caret inside, so the next insertion lands in a <p>. Without it, typing into an empty editor put bare text
 * at the root ("Hello<p>Second line</p>"). Leaves real content alone.
 *
 * Returns the paragraph it made, for `gatherTypedText`. For composed text, call it on `compositionstart`: moving the
 * text once it is there would end the composition.
 */
export function ensureParagraphForTyping(root: HTMLElement): HTMLElement | null {
  const hasBlock = Array.from(root.childNodes).some(
    (node) => node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName !== 'BR'
  );
  if (hasBlock) return null;
  if ((root.textContent || '').replace(/\u200B/g, '').trim()) return null;
  const paragraph = document.createElement('p');
  paragraph.appendChild(document.createElement('br'));
  root.replaceChildren(paragraph);
  const selection = activeSelection();
  if (!selection) return paragraph;
  const range = document.createRange();
  range.setStart(paragraph, 0);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  return paragraph;
}

const BLOCKS = 'p, div, h1, h2, h3, h4, h5, h6, ul, ol, table, blockquote, pre, figure, hr';

/**
 * WebKit settles where typed text goes before it sends `beforeinput`, so the text lands in front of the paragraph
 * made there: "H<p><br></p>". Call this on the `input` that follows, to move the text into `paragraph`.
 */
export function gatherTypedText(root: HTMLElement, paragraph: HTMLElement | null): void {
  if (!paragraph || paragraph.parentNode !== root || paragraph.textContent) return;
  const typed: Node[] = [];
  for (let node = root.firstChild; node && node !== paragraph; node = node.nextSibling) typed.push(node);
  if (!typed.some((node) => node.textContent)) return;
  if (typed.some((node) => node instanceof Element && node.matches(BLOCKS))) return;

  const selection = activeSelection();
  const caretNode = selection?.anchorNode ?? null;
  const caretOffset = selection?.anchorOffset ?? 0;
  paragraph.replaceChildren(...typed);
  if (!selection) return;
  if (caretNode && caretNode !== paragraph && paragraph.contains(caretNode)) {
    selection.collapse(caretNode, caretOffset);
  } else {
    selection.selectAllChildren(paragraph);
    selection.collapseToEnd();
  }
}

/** Input types that insert content at the caret, and so need a block to insert into. */
export const TYPING_INPUT_TYPE = /^insert(Text|Paragraph|LineBreak|ReplacementText|CompositionText)$/;
