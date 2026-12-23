// Moves the editor to a line. The editor's ref has no such method, so this works on what it draws: the
// source text when it is on screen, otherwise the preview, whose blocks carry the line they start on.

const scrollerOf = (
  el: HTMLElement,
  within: HTMLElement,
): HTMLElement | null => {
  for (
    let node: HTMLElement | null = el;
    node && node !== within;
    node = node.parentElement
  )
    if (
      node.scrollHeight > node.clientHeight + 1 &&
      /auto|scroll/.test(getComputedStyle(node).overflowY)
    )
      return node;
  return null;
};

const smooth = (): ScrollBehavior =>
  matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/** Selects the line in the source, or scrolls the preview to it. False when neither is on screen. */
export function jumpToLine(root: HTMLElement, line: number): boolean {
  const mode = root.querySelector<HTMLElement>(".md-editor-body")?.dataset.mode;
  const box = root.querySelector<HTMLElement>('.md-source [role="textbox"]');
  if (box && mode !== "preview") {
    // The code editor keeps every line in a block of its own.
    const block = box.querySelectorAll<HTMLElement>("[data-lce-line]")[line];
    if (!block) return false;
    box.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(block);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    const scroller = scrollerOf(box, root);
    if (scroller)
      scroller.scrollTop +=
        block.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top -
        24;
    return true;
  }
  const preview = root.querySelector<HTMLElement>(".md-preview");
  if (!preview) return false;
  let block: HTMLElement | null = null;
  for (const el of preview.querySelectorAll<HTMLElement>("[data-md-line]"))
    if (Number(el.dataset.mdLine) <= line) block = el;
  if (!block) return false;
  preview.scrollTo({
    top:
      preview.scrollTop +
      block.getBoundingClientRect().top -
      preview.getBoundingClientRect().top -
      16,
    behavior: smooth(),
  });
  preview.focus({ preventScroll: true });
  return true;
}
