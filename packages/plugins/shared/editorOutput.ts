// A copy of packages/core/src/utils/editorOutput.ts, for plugins (which import only types from core): keep the two
// the same.

/**
 * Editing chrome that plugins put *inside* the editable element (the table plugin's column and
 * table resize handles) and that must never reach saved/emitted HTML.
 */
const UI_ARTIFACT_SELECTOR = '.resize-handle, .table-resize-handle, [data-rte-media-pending]';
const UI_ARTIFACT_HINT = /resize-handle|data-rte-media-pending|rte-media|data-translation-segment-id/;

/**
 * Bookkeeping attributes plugins put on the author's own elements. The translation workflow plugin numbers every
 * paragraph (`data-translation-segment-id`) as soon as it is loaded, so with `plugins="all"` every saved paragraph
 * carried one. The numbers are only meaningful while the page is open; a locked segment keeps its lock through
 * `data-translation-locked`, which stays.
 */
const BOOKKEEPING_ATTRIBUTES = ['data-translation-segment-id'];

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
