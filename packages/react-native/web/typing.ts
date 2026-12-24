import type { EditorCommand, EditorState } from '../src/protocol';
import { report } from './commands';
import { modernize, setStyle, styleAt, styleTyping, type StyleName } from './styles';

export type InlineFormat = 'bold' | 'italic' | 'underline' | 'strikethrough';

const FORMATS: Record<InlineFormat, string> = {
  bold: 'bold',
  italic: 'italic',
  underline: 'underline',
  strikethrough: 'strikeThrough',
};

type Wanted = InlineFormat | StyleName;
const isStyle = (name: Wanted): name is StyleName => name === 'color' || name === 'highlight';

/** Runs a change of typed text as typing: it is one step of the history with the letters around it. */
export function asTyping(run: () => void): void {
  const host = window as unknown as { execEditorCommand?: (...args: unknown[]) => unknown };
  const original = host.execEditorCommand;
  if (!original) {
    run();
    return;
  }
  host.execEditorCommand = (command, ...args) =>
    command === 'recordDomTransaction' ? original(command, ...args.slice(0, 3), { inputType: 'insertText', selectionCollapsed: true }) : original(command, ...args);
  try {
    run();
  } finally {
    host.execEditorCommand = original;
  }
}

export const isInlineFormat = (name: EditorCommand): name is InlineFormat => name in FORMATS;

/**
 * Links and suggestions are drawn underlined or struck through. The browser takes that for formatting of the text: it
 * reports Underline as on in a suggestion, and turns it off when asked to underline. page.css leaves the lines out meanwhile.
 */
export function withoutDrawnLines<T>(run: () => T): T {
  const { classList } = document.documentElement;
  const nested = classList.contains('no-drawn-lines');
  classList.add('no-drawn-lines');
  try {
    return run();
  } finally {
    if (!nested) classList.remove('no-drawn-lines');
  }
}

export function hasFormat(name: InlineFormat): boolean {
  try {
    return withoutDrawnLines(() => document.queryCommandState(FORMATS[name]));
  } catch {
    return false;
  }
}

/** Where the caret is, counted in text, so that it survives the document being rebuilt around it. */
interface Position {
  text: number;
  blocks: number;
}

const BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li, pre, blockquote';
const visible = (text: string) => text.replace(/[\u200B\uFEFF]/g, '');

function caretPosition(content: HTMLElement): Position | null {
  const selection = document.getSelection();
  if (!selection?.rangeCount) return null;
  const caret = selection.getRangeAt(0);
  if (!caret.collapsed || !content.contains(caret.startContainer)) return null;
  const before = document.createRange();
  before.selectNodeContents(content);
  before.setEnd(caret.startContainer, caret.startOffset);
  const blocks = Array.from(content.querySelectorAll(BLOCKS)).filter((block) => before.intersectsNode(block)).length;
  return { text: visible(before.toString()).length, blocks };
}

function textRange(content: HTMLElement, from: number, to: number): Range | null {
  const range = document.createRange();
  const texts = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  let at = 0;
  let started = false;
  for (let node = texts.nextNode() as Text | null; node; node = texts.nextNode() as Text | null) {
    for (let i = 0; i < node.length; i += 1) {
      if (!visible(node.data[i])) continue;
      if (!started && at === from) {
        range.setStart(node, i);
        started = true;
      }
      at += 1;
      if (at === to) {
        range.setEnd(node, i + 1);
        return started ? range : null;
      }
    }
  }
  return null;
}

/**
 * The formatting turned on or off at the caret, for the text typed next. The browser keeps this too, but only until the
 * caret is set again: a phone keyboard that picks up the word before the caret, or a tap that brings the keyboard back,
 * makes it forget. So it is remembered here, and put on the typed text when the browser did not.
 */
export class TypingFormats {
  private wanted = new Map<Wanted, boolean | string | null>();
  private at: Position | null = null;
  private typing = false;

  constructor(
    private content: () => HTMLElement | null,
    private toggle: (name: InlineFormat) => void,
  ) {}

  clear(): void {
    this.wanted.clear();
    this.at = null;
  }

  /** What the toolbar shows: the choice made, over what the browser reports. */
  applyTo<T extends Partial<EditorState>>(state: T): T {
    return this.wanted.size ? { ...state, ...Object.fromEntries(this.wanted) } : state;
  }

  /** A formatting button. With text selected it formats that. */
  press(name: InlineFormat): void {
    const content = this.content();
    const position = content && caretPosition(content);
    if (!position) {
      this.clear();
      withoutDrawnLines(() => this.toggle(name));
      return;
    }
    this.checkCaret();
    const on = !(this.wanted.get(name) ?? hasFormat(name));
    this.want(name, on, position);
  }

  /** A colour, or null for none. With text selected it goes on that. */
  pick(name: StyleName, value: string | null): void {
    const content = this.content();
    const position = content && caretPosition(content);
    if (!position) {
      this.clear();
      setStyle(name, value);
      return;
    }
    this.checkCaret();
    this.want(name, value, position);
  }

  private want(name: Wanted, value: boolean | string | null, position: Position): void {
    this.wanted.set(name, value);
    this.at = position;
    this.remind();
  }

  /** Text is on its way in: until it has settled, the caret moving on is no reason to forget. */
  typingStarted(): void {
    if (this.wanted.size) this.typing = true;
  }

  /** The caret moved. Somewhere else, the choice no longer holds. Back in the same place, the browser is told again. */
  caretMoved(): void {
    if (!this.wanted.size || this.typing) return;
    this.checkCaret();
    if (this.wanted.size) this.remind();
  }

  /** The typed text is in the document, and marked if changes are tracked. */
  settle(): void {
    this.typing = false;
    const content = this.content();
    if (!this.wanted.size || !content || !this.at) return;
    const now = caretPosition(content);
    if (!now) {
      this.clear();
      return;
    }
    if (this.wanted.has('color')) {
      const before = content.innerHTML;
      if (modernize(content)) asTyping(() => report(content, before));
    }
    const { text: from } = this.at;
    this.at = now;
    if (now.text <= from) {
      // Enter goes on in the next line as before. Deleting ends it, as in the browsers.
      if (now.text < from) this.clear();
      else this.remind();
      return;
    }
    const selection = document.getSelection()!;
    this.wanted.forEach((value, name) => {
      const typed = textRange(content, from, now.text);
      if (!typed) return;
      const caret = selection.getRangeAt(0).cloneRange();
      selection.removeAllRanges();
      selection.addRange(typed);
      if (!this.has(typed, name, value)) {
        if (isStyle(name)) asTyping(() => setStyle(name, value as string | null));
        else withoutDrawnLines(() => this.toggle(name));
        const end = textRange(content, now.text - 1, now.text);
        if (end) {
          selection.collapse(end.endContainer, end.endOffset);
          return;
        }
      }
      selection.removeAllRanges();
      selection.addRange(caret);
    });
    this.remind();
  }

  private has(typed: Range, name: Wanted, value: boolean | string | null): boolean {
    if (!isStyle(name)) return hasFormat(name) === value;
    const content = this.content()!;
    const texts = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      if (typed.intersectsNode(node) && visible((node as Text).data) && styleAt(content, node, name) !== value) return false;
    }
    return true;
  }

  private checkCaret(): void {
    const content = this.content();
    const now = content && caretPosition(content);
    if (!now || !this.at || now.text !== this.at.text || now.blocks !== this.at.blocks) this.clear();
  }

  /** Sets the browser's own choice, so the letters look right as they are typed. */
  private remind(): void {
    if (document.activeElement !== this.content()) return;
    this.wanted.forEach((on, name) => {
      if (isStyle(name)) {
        // There is no asking for none: the letters are cleaned once they are there.
        if (typeof on === 'string') styleTyping(name, on);
      } else if (hasFormat(name) !== on) withoutDrawnLines(() => document.execCommand(FORMATS[name], false));
    });
  }
}
