import { shiftHeld } from '../../plugins/shared/shiftHeld';
import { caretOfDeletion } from './deletion';

const LIST = 'ul[data-type="checklist"]';
const ITEM = 'li[data-type="checklist-item"]';
const elementOf = (node: Node): Element | null => (node.nodeType === 1 ? (node as Element) : node.parentElement);

/** The checklist item a selection starts in, when it is one of `content`'s. */
export function itemAt(content: HTMLElement, range: Range | null): HTMLElement | null {
  const item = range && elementOf(range.startContainer)?.closest<HTMLElement>('li');
  return item && item.matches(ITEM) && content.contains(item) ? item : null;
}

export const isChecked = (item: HTMLElement): boolean => item.getAttribute('data-checked') === 'true';

export function toggleChecked(item: HTMLElement): void {
  item.setAttribute('data-checked', String(!isChecked(item)));
}

/** The item whose box is under a finger. The box is drawn by the stylesheet, before the first line. */
export function boxAt(content: HTMLElement, event: { target: EventTarget | null; clientX: number; clientY: number }): HTMLElement | null {
  if (content.contentEditable !== 'true' || !(event.target instanceof Element) || !content.contains(event.target)) return null;
  const item = event.target.closest<HTMLElement>(ITEM);
  if (!item) return null;
  const { left, right, top } = item.getBoundingClientRect();
  const { direction, paddingInlineStart, lineHeight, fontSize } = getComputedStyle(item);
  const line = parseFloat(lineHeight) || parseFloat(fontSize) * 1.6;
  const beside = (direction === 'rtl' ? right - event.clientX : event.clientX - left) < parseFloat(paddingInlineStart);
  return beside && event.clientY - top < Math.max(line, 40) ? item : null;
}

/** Puts back a caret that was in an element which has been moved. */
function keepCaret(change: () => void): void {
  const selection = document.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const at = range && ([range.startContainer, range.startOffset, range.endContainer, range.endOffset] as const);
  // Beside a mark of a suggestion it is in the paragraph itself, which may be replaced.
  const before = range?.collapsed && range.startContainer.nodeType === 1 ? range.startContainer.childNodes[range.startOffset - 1] : null;
  change();
  if (at && at[0].isConnected && at[2].isConnected) selection!.setBaseAndExtent(...at);
  else if (before?.isConnected) selection!.collapse(before.parentNode, [...before.parentNode!.childNodes].indexOf(before) + 1);
}

/** Makes the checklist an item is in a bulleted or numbered one. */
export function convertChecklist(item: HTMLElement, tag: 'ul' | 'ol'): void {
  const list = item.closest<HTMLElement>(LIST);
  if (!list) return;
  keepCaret(() => {
    const other = document.createElement(tag);
    [...list.children].forEach((child) => {
      child.removeAttribute('data-type');
      child.removeAttribute('data-checked');
      // A plain list has its text right in the item.
      const only = [...child.children].filter(({ tagName }) => tagName === 'P');
      if (only.length === 1) only[0].replaceWith(...only[0].childNodes);
      other.append(child);
    });
    list.replaceWith(other);
  });
}

/** Takes one item out of its checklist, as a paragraph between what was above and below it. */
function takeOut(item: HTMLElement): void {
  const list = item.closest<HTMLElement>(LIST);
  if (!list || item.parentElement !== list) return;
  keepCaret(() => {
    const below = list.cloneNode(false) as HTMLElement;
    while (item.nextSibling) below.append(item.nextSibling);
    const parts = [...item.childNodes].filter((node) => node.nodeType === 1 || node.textContent?.trim());
    const blocks = parts.map((node) => {
      if (node.nodeType === 1 && (node as Element).matches('p, ul, ol, h1, h2, h3, h4, h5, h6, blockquote, figure, table')) return node;
      const paragraph = document.createElement('p');
      paragraph.append(node);
      return paragraph;
    });
    if (!blocks.length) blocks.push(Object.assign(document.createElement('p'), { innerHTML: '<br>' }));
    item.remove();
    list.after(...blocks, ...(below.firstElementChild ? [below] : []));
    if (!list.firstElementChild) list.remove();
  });
}

const APPLE = /Apple/.test(navigator.vendor);
/** How far a finger may slip and still tap. */
const SLIP = 12;

export class Checklists {
  /** The items there were before the key that is being handled. */
  private known = new WeakSet<Element>();
  /** Shift+Enter, which Safari reports as a new paragraph, is a line in the same item. */
  private lineBreak = false;

  constructor(
    private content: HTMLElement,
    private record: (before: string) => void,
    private ticked: () => void,
    /** Whether the change being made is someone else's, in a shared document. */
    private isOthers: () => boolean,
  ) {
    content.addEventListener('beforeinput', this.beforeInput, true);
    content.addEventListener('keydown', this.keyDown, true);
    content.addEventListener('compositionstart', this.remember);
    content.addEventListener('input', this.remember);
    document.addEventListener('selectionchange', this.remember);
    // Before the editor records what was typed.
    window.addEventListener('input', this.newItems, true);
    // Ticking a box is not writing: it must not open the keyboard.
    content.addEventListener('mousedown', (event) => boxAt(content, event) && event.preventDefault());
    content.addEventListener('touchstart', this.touchStart, { passive: !APPLE });
    content.addEventListener('touchmove', this.touchMove, { passive: true });
    content.addEventListener('touchend', this.touchEnd, { passive: false });
  }

  /** A tap. Returns whether it was on a box. */
  tap(event: MouseEvent): boolean {
    const item = boxAt(this.content, event);
    if (!item) return false;
    this.toggle(item);
    this.ticked();
    return true;
  }

  private touch: { item: HTMLElement; x: number; y: number; at: number; last: number; writing: boolean } | null = null;

  private touchStart = (event: TouchEvent): void => {
    const [touch] = event.touches;
    const item = event.touches.length === 1 ? boxAt(this.content, touch) : null;
    // While writing, iOS moves the caret to a finger whatever becomes of the touch, unless it is taken as it begins.
    const writing = APPLE && document.activeElement === this.content && event.cancelable;
    this.touch = item && { item, x: touch.clientX, y: touch.clientY, at: event.timeStamp, last: touch.clientY, writing };
    if (item && writing) event.preventDefault();
  };

  /** A touch that was taken no longer scrolls the page: that is done here. */
  private touchMove = (event: TouchEvent): void => {
    const { touch } = this;
    if (!touch?.writing) return;
    const { clientX, clientY } = event.touches[0];
    if (touch.last === touch.y && Math.hypot(clientX - touch.x, clientY - touch.y) <= SLIP) return;
    window.scrollBy(0, touch.last - clientY);
    touch.last = clientY;
  };

  private touchEnd = (event: TouchEvent): void => {
    const { touch } = this;
    this.touch = null;
    const [end] = event.changedTouches;
    // Not a scroll that began there, nor a long press.
    if (!touch || !event.cancelable || event.touches.length || event.timeStamp - touch.at > 600) return;
    if (touch.last !== touch.y || Math.hypot(end.clientX - touch.x, end.clientY - touch.y) > SLIP || !this.content.contains(touch.item)) return;
    event.preventDefault();
    this.toggle(touch.item);
    this.ticked();
  };

  toggle(item: HTMLElement): void {
    const before = this.content.innerHTML;
    toggleChecked(item);
    this.record(before);
  }

  private remember = (): void => {
    this.content.querySelectorAll(ITEM).forEach((item) => this.known.add(item));
  };

  private beforeInput = (event: InputEvent): void => {
    this.remember();
    if (event.inputType === 'insertParagraph' && event.cancelable && !this.lineBreak && this.paragraph()) {
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (event.inputType.startsWith('deleteContentBackward')) this.backspace(event, caretOfDeletion(this.content, event));
  };

  /**
   * An iPhone's Return after a word, and Google's keyboard, ask for a new paragraph without a key press. The checklist
   * goes by the key: it is given one.
   */
  private paragraph(): boolean {
    const selection = document.getSelection();
    if (!selection?.rangeCount || !itemAt(this.content, selection.getRangeAt(0))) return false;
    return !this.content.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  }

  /** Safari says nothing before it deletes at the start of the document, where there is nothing to delete. */
  private keyDown = (event: KeyboardEvent): void => {
    const { key, isComposing, altKey, ctrlKey, metaKey } = event;
    const shift = shiftHeld(event);
    if (key !== 'Shift') this.lineBreak = key === 'Enter' && shift;
    const selection = document.getSelection();
    if (key !== 'Backspace' || isComposing || altKey || ctrlKey || metaKey || !selection?.rangeCount || !selection.isCollapsed) return;
    this.backspace(event, selection.getRangeAt(0));
  };

  /** Backspace at the start of an item takes it out of the list, as in the other lists. The browsers join it to the one before. */
  private backspace(event: Event, caret: Range | null): void {
    const item = itemAt(this.content, caret);
    if (!caret || !item) return;
    const head = document.createRange();
    head.selectNodeContents(item);
    head.setEnd(caret.startContainer, caret.startOffset);
    if (head.toString().replace(/[\u200B\uFEFF]/g, '') || head.cloneContents().querySelector('img, br, table')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const before = this.content.innerHTML;
    takeOut(item);
    this.record(before);
  }

  /** The browser's own Enter copies the item, and its tick. A phone keyboard can bring one without a key press. */
  newItems = (event?: Event): void => {
    if (this.isOthers()) return;
    const type = (event as InputEvent | undefined)?.inputType ?? 'insertParagraph';
    if (!/^insert(Paragraph|Text|CompositionText|LineBreak)/.test(type)) return;
    this.content.querySelectorAll<HTMLElement>(`${ITEM}[data-checked="true"]`).forEach((item) => {
      const previous = item.previousElementSibling;
      if (!this.known.has(item) && previous && this.known.has(previous)) item.setAttribute('data-checked', 'false');
    });
  };
}
