import { cleanPaste } from '../../paste-cleaner/src/clean';
import { createMention, MENTION } from './mentions';

const ITEM = 'li[data-type="checklist-item"]';

/**
 * Cleans what was copied. The cleaner knows formatting only: a mention would come out of it as text that names nobody,
 * and a checklist as bullets.
 */
function clean(html: string, text: string): string {
  if (!/data-mention|checklist-item/.test(html)) return cleanPaste({ html, text }, { markdown: false }).html;
  const copied = new DOMParser().parseFromString(html, 'text/html');
  // A character no text has stands in for each.
  const mentions = [...copied.querySelectorAll<HTMLElement>(MENTION)].map((mention) => {
    mention.replaceWith('\uE0F0');
    return createMention(mention.dataset.mentionId ?? '', mention.textContent ?? '').outerHTML;
  });
  copied.querySelectorAll(ITEM).forEach((item) => {
    (item.querySelector('p') ?? item).prepend(item.getAttribute('data-checked') === 'true' ? '\uE0F1' : '\uE0F2');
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
  return pasted.innerHTML.replace(/[\uE0F1\uE0F2]/g, '');
}

/**
 * Word, Google Docs and web pages put far more on the clipboard than the text and its formatting. The editor, or track
 * changes, pastes as ever, but finds the cleaned HTML there.
 */
export function cleanPastes(content: HTMLElement): void {
  document.addEventListener(
    'paste',
    (event) => {
      const html = event.clipboardData?.getData('text/html');
      if (!html || !content.contains(event.target as Node)) return;
      const text = event.clipboardData!.getData('text/plain');
      const data = new DataTransfer();
      data.setData('text/html', clean(html, text));
      data.setData('text/plain', text);
      Object.defineProperty(event, 'clipboardData', { value: data });
    },
    // Before the editor's own handler reads it.
    true,
  );
}
