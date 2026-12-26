import { activeSelection } from '../ui/shadowSelection';

/**
 * Sets `range` where typing goes on after a pasted block: at the end of a paragraph or a list, below a table. Right
 * after the block itself, the text would be outside every paragraph. Returns false for what is not a block.
 */
function caretBeside(block: Element, range: Range): boolean {
  if (block.matches('p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote,pre')) {
    let last = block;
    while (last.lastElementChild?.matches('p,h1,h2,h3,h4,h5,h6,ul,ol,li,blockquote')) last = last.lastElementChild;
    range.selectNodeContents(last);
    range.collapse(false);
    return true;
  }
  if (!block.matches('table,hr,figure')) return false;
  let next = block.nextElementSibling;
  if (!next) {
    next = document.createElement('p');
    next.innerHTML = '<br>';
    block.after(next);
  }
  if (!next.matches('p,h1,h2,h3,h4,h5,h6')) return false;
  range.setStart(next, 0);
  range.collapse(true);
  return true;
}

/**
 * Puts HTML at the caret of an editor, in place of what is selected, and the caret after it. Pasted paragraphs become
 * paragraphs of the document: the one the caret is in is split around them. Returns false when nothing is selected.
 */
export function insertHTMLAtCaret(content: HTMLElement, html: string): boolean {
  const selection = activeSelection();
  if (!selection?.rangeCount) return false;
  const range = selection.getRangeAt(0);
  range.deleteContents();

  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = html;

  const fragment = document.createDocumentFragment();
  while (tempDiv.firstChild) {
    fragment.appendChild(tempDiv.firstChild);
  }

  // Paragraphs pasted into a paragraph went inside it (<p>start <p>one</p><p>two</p>end</p>): the browser then
  // left the rest of the line ("end") outside any paragraph, with an empty one after it. Split the paragraph
  // at the caret and put the pasted blocks between the halves, the first and last joining the text around them.
  // One pasted paragraph is a run of text: it goes inline, so the line stays one line. In an empty editor there is no
  // line yet: the paragraph is the first one.
  const meaningful = Array.from(fragment.childNodes).filter(
    (node) => !(node.nodeType === Node.TEXT_NODE && !(node.textContent || '').trim()),
  );
  const empty = !content.firstElementChild && !content.textContent?.trim();
  if (!empty && meaningful.length === 1 && meaningful[0] instanceof Element && meaningful[0].tagName === 'P') {
    const only = meaningful[0];
    while (fragment.firstChild) fragment.removeChild(fragment.firstChild);
    while (only.firstChild) fragment.appendChild(only.firstChild);
  }

  const blockSelector = 'p,h1,h2,h3,h4,h5,h6,div,blockquote,li,td,th,pre';
  const hasBlocks = Array.from(fragment.children).some((child) => child.matches(`${blockSelector},ul,ol,table,hr,figure`));
  const startElement =
    range.startContainer.nodeType === Node.ELEMENT_NODE
      ? (range.startContainer as Element)
      : range.startContainer.parentElement;
  const block = startElement?.closest(blockSelector);
  const insideBlock = block && block !== content && content.contains(block) ? (block as HTMLElement) : null;

  if (!hasBlocks || !insideBlock) {
    const last = fragment.lastChild;
    range.insertNode(fragment);
    if (last instanceof Element && caretBeside(last, range)) {
      // Done.
    } else if (last && last.isConnected) {
      range.setStartAfter(last);
      range.collapse(true);
    } else {
      range.collapse(false);
    }
  } else if (insideBlock.matches('li,td,th,pre')) {
    // Blocks cannot go inside these: keep the text, a line per pasted block.
    const inline = document.createDocumentFragment();
    Array.from(fragment.childNodes).forEach((node, index) => {
      if (index > 0) inline.appendChild(document.createElement('br'));
      inline.appendChild(document.createTextNode(node.textContent || ''));
    });
    const last = inline.lastChild;
    range.insertNode(inline);
    if (last) range.setStartAfter(last);
    range.collapse(true);
  } else {
    const hasContent = (element: Element) =>
      (element.textContent || '').replace(/\u200B/g, '').trim() !== '' ||
      element.querySelector('img,video,audio,iframe,svg,canvas,input,hr,table') !== null;
    const tailRange = document.createRange();
    tailRange.setStart(range.endContainer, range.endOffset);
    tailRange.setEnd(insideBlock, insideBlock.childNodes.length);
    const tail = insideBlock.cloneNode(false) as HTMLElement;
    tail.appendChild(tailRange.extractContents());
    // Pasted in front of everything there was, `tail` is that block, not a half of it.
    const atStart = !hasContent(insideBlock);
    if (!atStart) tail.removeAttribute('id');
    insideBlock.after(tail);

    const pasted = Array.from(fragment.childNodes);
    insideBlock.after(fragment);
    let caretNode: Node | null = pasted[pasted.length - 1] || null;
    let caretAtEndOf: Element | null = null;

    const first = pasted[0];
    if (first instanceof Element && first.tagName === 'P' && hasContent(insideBlock)) {
      while (first.firstChild) insideBlock.appendChild(first.firstChild);
      if (caretNode === first) caretAtEndOf = insideBlock;
      first.remove();
    }
    const final = pasted[pasted.length - 1];
    if (final instanceof Element && final.isConnected && final.tagName === 'P' && hasContent(tail)) {
      caretNode = final.lastChild;
      if (atStart) {
        // The text keeps its own block, which may be a heading or have an alignment.
        tail.prepend(...Array.from(final.childNodes));
        final.remove();
      } else {
        while (tail.firstChild) final.appendChild(tail.firstChild);
        tail.remove();
      }
    }
    if (!hasContent(insideBlock) && insideBlock.isConnected && !caretAtEndOf) insideBlock.remove();
    if (tail.isConnected && !hasContent(tail)) tail.remove();

    if (caretAtEndOf && !caretNode?.isConnected) {
      range.selectNodeContents(caretAtEndOf);
      range.collapse(false);
    } else if (caretNode && caretNode.isConnected) {
      if (caretNode.nodeType === Node.TEXT_NODE) range.setStart(caretNode, (caretNode as Text).length);
      else if (caretNode instanceof Element && caretNode.matches(blockSelector)) {
        range.selectNodeContents(caretNode);
        range.collapse(false);
      } else if (!(caretNode instanceof Element) || !caretBeside(caretNode, range)) range.setStartAfter(caretNode);
      range.collapse(true);
    }
  }
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}
