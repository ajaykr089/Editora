import { textDirection } from '../../react-native-viewer/src/parse';
import { selectedTextBlocks } from '../../plugins/shared/blockPlacement';
import { applyInlineStyle } from '../../plugins/shared/inlineStyle';
import type { TextAlign } from '../src/protocol';

export type StyleName = 'color' | 'highlight';

const STYLES: Record<StyleName, { property: string; command: string }> = {
  color: { property: 'color', command: 'foreColor' },
  highlight: { property: 'background-color', command: 'hiliteColor' },
};
/** What a style of the words can sit on. A paragraph's own colour is not these words'. */
const INLINE = /^(SPAN|FONT|MARK|A|B|STRONG|I|EM|U|INS|S|STRIKE|DEL|SUB|SUP|SMALL|CODE)$/;
const ALIGNABLE = 'p, div, h1, h2, h3, h4, h5, h6, li, blockquote, pre, td, th';

let paint: CanvasRenderingContext2D | null = null;

/** A colour as #rrggbb (or rgba() when it is see-through), or null when it is none. */
export function colorOf(value: string): string | null {
  paint ??= document.createElement('canvas').getContext('2d');
  if (!paint || !value) return null;
  // One that is not a colour leaves what was there.
  paint.fillStyle = '#000000';
  paint.fillStyle = value;
  const first = paint.fillStyle;
  paint.fillStyle = '#ffffff';
  paint.fillStyle = value;
  return first === paint.fillStyle ? first : null;
}

export function styleAt(content: HTMLElement, node: Node | null, name: StyleName): string | null {
  const { property } = STYLES[name];
  let element = node && (node.nodeType === 1 ? (node as HTMLElement) : node.parentElement);
  for (; element && element !== content; element = element.parentElement) {
    if (!INLINE.test(element.tagName)) return null;
    const value = element.style.getPropertyValue(property) || (name === 'color' && element.tagName === 'FONT' ? element.getAttribute('color') : '');
    if (value) return colorOf(value);
    if (name === 'highlight' && element.tagName === 'MARK') return '#ffff00';
  }
  return null;
}

/** Of the selected words. null takes the style off. */
export function setStyle(name: StyleName, value: string | null): boolean {
  return applyInlineStyle(STYLES[name].property, value ?? '');
}

/** Asks the browser to give what is typed next a style. */
export function styleTyping(name: StyleName, value: string): void {
  const { command } = STYLES[name];
  if (colorOf(document.queryCommandValue(command)) === value) return;
  document.execCommand(command, false, value);
}

/** The browsers write <font> for a color that is typed in. Returns whether there was one. */
export function modernize(content: HTMLElement): boolean {
  const fonts = content.querySelectorAll<HTMLElement>('font[color]:not([face], [size])');
  if (!fonts.length) return false;
  const selection = document.getSelection();
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection ?? {};
  fonts.forEach((font) => {
    const span = document.createElement('span');
    span.style.color = font.getAttribute('color')!;
    span.append(...font.childNodes);
    font.replaceWith(span);
  });
  if (anchorNode?.isConnected && focusNode?.isConnected) selection!.setBaseAndExtent(anchorNode, anchorOffset!, focusNode, focusOffset!);
  return true;
}

/** How the text at `start` is aligned: by itself, to the side it runs from. null when there is no text there. */
export function alignmentAt(content: HTMLElement, start: Element | null): TextAlign | null {
  for (let element = start as HTMLElement | null; element && element !== content; element = element.parentElement) {
    const { textAlign } = element.style;
    if (textAlign) return /^(left|center|right|justify)$/.test(textAlign) ? (textAlign as TextAlign) : null;
  }
  return start && ((textDirection(start.textContent!) ?? getComputedStyle(start).direction) === 'rtl' ? 'right' : 'left');
}

/** Of the selected paragraphs. null leaves them to the side their text runs from. */
export function setAlignment(content: HTMLElement, range: Range, align: TextAlign | null): void {
  selectedTextBlocks(content, range, ALIGNABLE).forEach((block) => {
    if (align) block.style.textAlign = align;
    else block.style.removeProperty('text-align');
    if (!block.getAttribute('style')) block.removeAttribute('style');
  });
}
