// A copy of packages/core/src/utils/editorOutput.ts, for plugins (which import only types from core): keep the two
// the same.

/**
 * Editing chrome that plugins put *inside* the editable element (the table plugin's column and
 * table resize handles) and that must never reach saved/emitted HTML.
 */
const UI_ARTIFACT_SELECTOR = '.resize-handle, .table-resize-handle, [data-rte-media-pending]';
const UI_ARTIFACT_HINT = /resize-handle|data-rte-media-pending|rte-media|data-translation-segment-id|rte-data-binding|rte-conditional-|data-rte-selected-object|rte-footnote|rte-merge-tag-selected|object-selected|selected-embed-object/;

/**
 * Bookkeeping attributes plugins put on the author's own elements. The translation workflow plugin numbers every
 * paragraph (`data-translation-segment-id`) as soon as it is loaded, so with `plugins="all"` every saved paragraph
 * carried one. The numbers are only meaningful while the page is open; a locked segment keeps its lock through
 * `data-translation-locked`, which stays.
 */
const BOOKKEEPING_ATTRIBUTES = ['data-translation-segment-id'];

/** What makes a data token or a conditional block a control while editing. On a published page it is only text. */
const CONTROL_ATTRIBUTES = ['role', 'tabindex', 'aria-label', 'aria-hidden', 'spellcheck', 'draggable'];

/**
 * A preview shows one reader's values and branches in place: the document keeps its tokens and both branches.
 */
function endPreviews(root: DocumentFragment): void {
  const plain = (element: Element, ...more: string[]) => [...CONTROL_ATTRIBUTES, ...more].forEach((name) => element.removeAttribute(name));

  root.querySelectorAll<HTMLElement>('.rte-data-binding[data-binding-key]').forEach((token) => {
    plain(token);
    if (!token.matches('.rte-data-binding-preview, .rte-data-binding-missing')) return;
    token.classList.remove('rte-data-binding-preview', 'rte-data-binding-missing');
    token.textContent = `{{${token.getAttribute('data-binding-key')}}}`;
  });

  root.querySelectorAll<HTMLElement>('.rte-conditional-block').forEach((block) => {
    const preview = block.classList.contains('rte-conditional-preview');
    block.classList.remove('rte-conditional-preview');
    plain(block);
    Array.from(block.children).forEach((part) => {
      plain(part, 'contenteditable');
      if (preview && (part.getAttribute('data-slot') === 'if' || block.getAttribute('data-has-else') === 'true')) part.classList.remove('rte-conditional-hidden');
    });
  });
}

/** How a formula, an embed, a merge tag or a footnote looks while it is selected. */
const SELECTED_CLASSES = ['rte-merge-tag-selected', 'math-object-selected', 'rte-selected-embed-object', 'rte-footnote-selected', 'rte-footnote-highlighted'];

/** The marks of what is selected right now, and the editing of notes: a reader must not be able to type in them. */
function endSelection(root: DocumentFragment): void {
  root.querySelectorAll(SELECTED_CLASSES.map((name) => `.${name}`).join()).forEach((element) => {
    element.classList.remove(...SELECTED_CLASSES);
    if (!element.classList.length) element.removeAttribute('class');
  });
  root.querySelectorAll('[data-rte-selected-object]').forEach((element) => element.removeAttribute('data-rte-selected-object'));
  root.querySelectorAll('.rte-footnotes, .rte-footnotes [contenteditable], .rte-footnote-ref').forEach((element) => element.removeAttribute('contenteditable'));
}

/**
 * Remove editing-only elements from editor HTML before it leaves the editor (onChange,
 * content-change, getContent/getHTML, autosave).
 *
 * The table plugin attaches drag handles as real children of the cells and of the table wrapper
 * while the caret is in a table, and gives each header cell `position: relative` to anchor them.
 * Without this they showed up in every `onChange` value taken while editing a table.
 *
 * The media manager marks what it is still uploading (`data-rte-media-pending`) and makes captioned media
 * (`figure.rte-media`) atomic while editing with `contenteditable`: the first goes, the second is undone, and a
 * caption nobody wrote in is dropped, so none of it reaches saved HTML.
 *
 * Data tokens and conditional blocks are saved as they are without a preview (`endPreviews`).
 *
 * Returns the input untouched (no parse) when it contains no such artifact.
 */
export function stripEditorUiArtifacts(html: string): string {
  if (!html || !UI_ARTIFACT_HINT.test(html)) return html;

  // <template> parses into an inert fragment: no scripts, no image loads, no handlers.
  const template = document.createElement('template');
  template.innerHTML = html;

  const holders = new Set<HTMLElement>();
  template.content.querySelectorAll(UI_ARTIFACT_SELECTOR).forEach((node) => {
    const parent = node.parentElement;
    if (parent && (parent.tagName === 'TD' || parent.tagName === 'TH')) holders.add(parent);
    node.remove();
  });

  // The anchor style the plugin added for the handle; drop it so the cell is as the author left it.
  holders.forEach((cell) => {
    if (cell.style.position === 'relative') {
      cell.style.removeProperty('position');
      if (!cell.getAttribute('style')?.trim()) cell.removeAttribute('style');
    }
  });

  BOOKKEEPING_ATTRIBUTES.forEach((name) => {
    template.content.querySelectorAll(`[${name}]`).forEach((element) => element.removeAttribute(name));
  });

  endPreviews(template.content);
  endSelection(template.content);

  template.content.querySelectorAll('figure.rte-media').forEach((figure) => {
    figure.removeAttribute('contenteditable');
    const caption = figure.querySelector(':scope > figcaption');
    if (!caption) return;
    caption.removeAttribute('contenteditable');
    // An empty caption is a leftover of switching captions on and not writing one.
    if (!caption.textContent?.trim() && !caption.querySelector('img, video, a')) caption.remove();
  });

  return template.innerHTML;
}

/** `el.innerHTML` without editing-only artifacts. */
export function getCleanEditorHTML(el: Element | null | undefined): string {
  return el ? stripEditorUiArtifacts(el.innerHTML) : '';
}
