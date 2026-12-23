import { useEffect, type RefObject } from 'react';

const SCROLLERS = '.md-code-block, .md-front-matter pre, .md-math-display';

/**
 * A code block (or a formula) wider than the preview scrolls sideways, and a keyboard can only scroll what it
 * can focus: some browsers focus a scrolling element by themselves, Safari does not. So the ones that do
 * overflow are tab stops, and only those: a document of short code blocks does not get a stop for each.
 */
export function useScrollableCode(preview: RefObject<HTMLElement>, html: string): void {
  useEffect(() => {
    const root = preview.current;
    if (!root) return undefined;
    const update = () => {
      const blocks = Array.from(root.querySelectorAll<HTMLElement>(SCROLLERS));
      // All read before any is written, so that a long document is laid out once.
      const wide = blocks.map((block) => block.scrollWidth > block.clientWidth);
      blocks.forEach((block, i) => {
        if (wide[i]) block.setAttribute('tabindex', '0');
        // Not taken from under a keyboard user when the pane gets wider.
        else if (block.hasAttribute('tabindex') && block !== document.activeElement) block.removeAttribute('tabindex');
      });
    };
    update();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(update);
    observer.observe(root);
    return () => observer.disconnect();
  }, [preview, html]);
}
