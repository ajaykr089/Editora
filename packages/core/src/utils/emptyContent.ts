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
 */
export function ensureParagraphForTyping(root: HTMLElement): void {
  const hasBlock = Array.from(root.childNodes).some(
    (node) => node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName !== 'BR'
  );
  if (hasBlock) return;
  if ((root.textContent || '').replace(/\u200B/g, '').trim()) return;
  const paragraph = document.createElement('p');
  paragraph.appendChild(document.createElement('br'));
  root.replaceChildren(paragraph);
  const selection = activeSelection();
  if (!selection) return;
  const range = document.createRange();
  range.setStart(paragraph, 0);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Input types that insert content at the caret, and so need a block to insert into. */
export const TYPING_INPUT_TYPE = /^insert(Text|Paragraph|LineBreak|ReplacementText|CompositionText)$/;
