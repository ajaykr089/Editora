/**
 * Lets a box scroll sideways only while its content is wider than its place, and makes it a tab stop for that time: a
 * box that scrolls but holds nothing focusable cannot be scrolled from the keyboard (WCAG 2.1.1). Left visible
 * otherwise, so shadows and turning corners are not cut off.
 *
 * The box needs a style for `[data-wide]` with `overflow`. Returns a function that stops watching.
 */
export function scrollWhenWide(box: HTMLElement, content: HTMLElement, name: () => string): () => void {
  const sync = () => {
    // Two pixels are a border or rounding. offsetWidth leaves out transforms, so a turning child does not count.
    const wide = content.offsetWidth > box.clientWidth + 2;
    if (wide === box.hasAttribute('data-wide')) return;
    if (wide) {
      box.setAttribute('data-wide', '');
      box.setAttribute('tabindex', '0');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', `${name()} (scrollable)`);
    } else {
      for (const attribute of ['data-wide', 'tabindex', 'role', 'aria-label']) box.removeAttribute(attribute);
    }
  };
  sync();
  if (typeof ResizeObserver === 'undefined') return () => {};
  const observer = new ResizeObserver(sync);
  observer.observe(box);
  observer.observe(content);
  return () => observer.disconnect();
}
