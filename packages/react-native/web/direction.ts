import { textDirection } from '../../react-native-viewer/src/parse';

const BLOCKS = 'ul, ol, blockquote';
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]|\ud83a|\ud802|\ud803/;

/**
 * Bullets, numbers, boxes and the bar of a quote are on the side where the text begins, as in the viewer. CSS has that for a
 * paragraph (`unicode-bidi: plaintext`), but not for these, nor for a paragraph without text, where the caret waits. It is
 * said in a style sheet, by the place of each block, so that the document's HTML and what can be undone stay as they are.
 */
export function followText(content: HTMLElement): void {
  const sheet = document.head.appendChild(document.createElement('style'));
  let last = '';
  const read = () => {
    const rules: string[] = [];
    const text = content.textContent!.trim() || content.getAttribute('data-placeholder') || '';
    if (RIGHT_TO_LEFT.test(text)) {
      if (textDirection(text) === 'rtl') rules.push('.editora-content :is(p, h1, h2, h3, h4, h5, h6) { direction: rtl; }');
      for (const block of content.querySelectorAll<HTMLElement>(BLOCKS)) {
        // What the document says itself goes first.
        const said = block.closest('[dir]');
        const direction = said && said !== content && content.contains(said) ? undefined : textDirection(block.textContent!);
        if (direction) rules.push(`${placeOf(block, content)} { direction: ${direction}; }`);
      }
    }
    const next = rules.join('\n');
    if (next !== last) sheet.textContent = last = next;
  };
  // Before the page is painted.
  new MutationObserver(read).observe(content, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['dir', 'data-placeholder'] });
  read();
}

function placeOf(node: Element, content: HTMLElement): string {
  const steps: string[] = [];
  for (let at = node; at !== content; at = at.parentElement!) {
    let place = 1;
    for (let before = at.previousElementSibling; before; before = before.previousElementSibling) place += 1;
    steps.unshift(`:nth-child(${place})`);
  }
  return `.editora-content > ${steps.join(' > ')}`;
}
