/**
 * The element to place a status box or panel in so it stays in a corner of the editor. The editor container
 * (`[data-lce-editor-container]`) is what scrolls: a box positioned inside it scrolled away with the code. Its host
 * does not scroll; it is made a positioning context when it is not one already.
 */
export function overlayHost(contentElement: HTMLElement): HTMLElement | null {
  const editorContainer = contentElement.closest('[data-lce-editor-container="true"]') as HTMLElement | null;
  if (!editorContainer) return null;
  const host = editorContainer.parentElement;
  if (!host) return editorContainer;
  const position = window.getComputedStyle(host).position;
  if (!position || position === 'static') host.style.position = 'relative';
  return host;
}
