import { formulaSourceOf } from '../markdown/math';
import { labelFrom } from '../markdown/richFootnotes';

/**
 * Copying from the rich surface. A typeset formula copies as the scattered characters it is drawn with, so when the
 * selection has one (or a footnote reference) the clipboard gets its markdown instead: readable anywhere, and a
 * formula again when pasted here. Any other copy is left to the browser.
 */
export function copyRichSelection(event: ClipboardEvent): void {
  const editable = (event.target as Element | null)?.closest?.<HTMLElement>('.md-rich-editor [contenteditable="true"]');
  const selection = window.getSelection();
  if (!event.clipboardData || !editable || !selection || selection.isCollapsed || selection.rangeCount === 0) return;
  const range = selection.getRangeAt(0);
  if (!editable.contains(range.commonAncestorContainer)) return;

  const copy = document.createElement('div');
  copy.append(range.cloneContents());
  const pieces = copy.querySelectorAll('[data-md-tex], [data-md-ref]');
  if (pieces.length === 0) return;
  pieces.forEach((piece) => {
    const label = labelFrom(piece, 'data-md-ref');
    const source = formulaSourceOf(piece) || (label && `[^${label}]`);
    if (!source) return;
    const block = piece.matches('div, pre');
    const text = document.createElement(block ? 'pre' : 'span');
    text.textContent = source;
    piece.replaceWith(text);
  });

  // Laid out, out of sight, because only what is laid out has its line breaks in `innerText`.
  copy.style.cssText = 'position:fixed;left:-99999px;top:0;';
  editable.parentElement!.append(copy);
  const plain = copy.innerText ?? copy.textContent ?? '';
  copy.remove();
  event.clipboardData.setData('text/plain', plain);
  event.clipboardData.setData('text/html', copy.innerHTML);
  event.preventDefault();
  if (event.type === 'cut') document.execCommand('delete');
}
