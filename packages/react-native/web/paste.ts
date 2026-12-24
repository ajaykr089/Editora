import { cleanPaste } from '../../paste-cleaner/src/clean';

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
      data.setData('text/html', cleanPaste({ html, text }, { markdown: false }).html);
      data.setData('text/plain', text);
      Object.defineProperty(event, 'clipboardData', { value: data });
    },
    // Before the editor's own handler reads it.
    true,
  );
}
