import { cleanPaste } from '../../paste-cleaner/src/clean';
import { ANCHOR, wrapText, type Comments } from './comments';
import { createMention, MENTION } from './mentions';

const ITEM = 'li[data-type="checklist-item"]';

/**
 * Cleans what was copied. The cleaner knows formatting only: a mention would come out of it as text that names nobody,
 * a checklist as bullets, and text that was cut to go somewhere else without the comment on it.
 */
function clean(html: string, text: string, comments: Comments): string {
  if (!/data-mention|checklist-item|rte-comment-anchor/.test(html)) return cleanPaste({ html, text }, { markdown: false }).html;
  const copied = new DOMParser().parseFromString(html, 'text/html');
  // A character no text has stands in for each.
  const mentions = [...copied.querySelectorAll<HTMLElement>(MENTION)].map((mention) => {
    mention.replaceWith('\uE0F0');
    return createMention(mention.dataset.mentionId ?? '', mention.textContent ?? '').outerHTML;
  });
  copied.querySelectorAll(ITEM).forEach((item) => {
    (item.querySelector('p') ?? item).prepend(item.getAttribute('data-checked') === 'true' ? '\uE0F1' : '\uE0F2');
  });
  const anchors = [...copied.querySelectorAll<HTMLElement>(ANCHOR)].filter((anchor) => comments.isMissing(anchor));
  anchors.forEach((anchor, index) => {
    anchor.prepend(`\uE0F3${index}\uE0F4`);
    anchor.append(`\uE0F5${index}\uE0F4`);
  });
  const cleaned = cleanPaste({ html: copied.documentElement.outerHTML, text }, { markdown: false }).html;
  const pasted = new DOMParser().parseFromString(cleaned.replace(/\uE0F0/g, () => mentions.shift() ?? ''), 'text/html').body;
  pasted.querySelectorAll('li').forEach((item) => {
    const mark = /^\s*([\uE0F1\uE0F2])/.exec(item.textContent ?? '')?.[1];
    if (!mark) return;
    item.setAttribute('data-type', 'checklist-item');
    item.setAttribute('data-checked', String(mark === '\uE0F1'));
    if (item.parentElement!.localName === 'ul') item.parentElement!.setAttribute('data-type', 'checklist');
    // The text of an item is in a paragraph. A list under it is not.
    if (!item.querySelector(':scope > p')) {
      const line = document.createElement('p');
      while (item.firstChild && !(item.firstChild as Element).matches?.('ul, ol')) line.append(item.firstChild);
      item.prepend(line);
    }
  });
  anchors.forEach((anchor, index) => {
    const [from, to] = ['\uE0F3', '\uE0F5'].map((mark) => takeOut(pasted, `${mark}${index}\uE0F4`));
    if (!from || !to) return;
    const range = pasted.ownerDocument.createRange();
    range.setStartAfter(from);
    range.setEndBefore(to);
    wrapText(range, (count) => {
      const part = document.createElement('span');
      if (!count && anchor.id) part.id = anchor.id;
      part.className = anchor.className;
      part.title = anchor.title;
      part.setAttribute('data-comment-id', anchor.getAttribute('data-comment-id') ?? '');
      return part;
    });
  });
  return pasted.innerHTML.replace(/[\uE0F1\uE0F2]/g, '');
}

/** Takes a mark out of the text, and returns an empty text that stands where it was. */
function takeOut(root: HTMLElement, mark: string): Text | null {
  const texts = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let text = texts.nextNode() as Text | null; text; text = texts.nextNode() as Text | null) {
    const at = text.data.indexOf(mark);
    if (at < 0) continue;
    const place = text.splitText(at);
    place.splitText(mark.length);
    place.data = '';
    return place;
  }
  return null;
}

/**
 * Word, Google Docs and web pages put far more on the clipboard than the text and its formatting. The editor, or track
 * changes, pastes as ever, but finds the cleaned HTML there.
 */
export function cleanPastes(content: HTMLElement, comments: Comments): void {
  document.addEventListener(
    'paste',
    (event) => {
      const html = event.clipboardData?.getData('text/html');
      if (!html || !content.contains(event.target as Node)) return;
      const text = event.clipboardData!.getData('text/plain');
      const data = new DataTransfer();
      data.setData('text/html', clean(html, text, comments));
      data.setData('text/plain', text);
      Object.defineProperty(event, 'clipboardData', { value: data });
    },
    // Before the editor's own handler reads it.
    true,
  );
}
