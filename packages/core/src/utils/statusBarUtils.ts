/**
 * Utility functions for status bar calculations
 */

/** Elements that start a line of their own. */
const BLOCKS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'CAPTION', 'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'FIGCAPTION', 'FIGURE',
  'FOOTER', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION',
  'SUMMARY', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL'
]);
/** Blocks that are a line even with nothing in them. The others only hold lines. */
const EMPTY_LINES = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'DT', 'DD', 'TD', 'TH', 'PRE', 'DIV']);
const NOT_TEXT = new Set(['SCRIPT', 'STYLE', 'TEMPLATE']);
/** Zero-width characters the editor uses to hold the caret. Nobody typed them. */
const INVISIBLE = /[\u200b\ufeff]/g;

/**
 * The lines of a document as a reader sees them: one for each paragraph, heading, list item and table cell, and one
 * more for each line break in them. `textContent` has no line ends at all, so "one" and "two" in two paragraphs
 * read as the single word "onetwo". With `point`, also says on which line and column it is.
 */
function readLines(root: HTMLElement, point?: { node: Node; offset: number }) {
  const lines: string[] = [];
  let current = '';
  let position: { line: number; column: number } | null = null;

  const here = () => (position = { line: lines.length + 1, column: current.length + 1 });
  const endLine = () => {
    lines.push(current);
    current = '';
  };
  const add = (text: string, pre: boolean) => {
    const parts = pre ? text.split('\n') : [text.replace(/\n/g, ' ')];
    parts.forEach((part, index) => {
      if (index) endLine();
      current += part.replace(INVISIBLE, '');
    });
  };

  const visit = (node: Node, pre: boolean) => {
    if (node.nodeType === 3) {
      const text = node.nodeValue || '';
      if (point?.node !== node) return add(text, pre);
      add(text.slice(0, point.offset), pre);
      here();
      return add(text.slice(point.offset), pre);
    }
    if (node.nodeType !== 1 || NOT_TEXT.has((node as Element).tagName)) return;

    const tag = (node as Element).tagName;
    const block = node !== root && BLOCKS.has(tag);
    if (block) {
      if (current.trim()) endLine();
      else current = '';
    }
    const before = lines.length;
    const inPre = pre || tag === 'PRE';
    let index = 0;
    for (let child = node.firstChild; child; child = child.nextSibling, index++) {
      if (point?.node === node && point.offset === index) here();
      if (child.nodeName === 'BR') endLine();
      else visit(child, inPre);
    }
    if (point?.node === node && point.offset >= index && !position) {
      // A <br> at the end of a block only holds the line open: the caret after it is still on that line.
      if (node.lastChild?.nodeName === 'BR' && !current) {
        position = { line: lines.length, column: (lines[lines.length - 1] || '').length + 1 };
      } else here();
    }
    if (block) {
      if (current.trim() || (lines.length === before && EMPTY_LINES.has(tag))) endLine();
      else current = '';
    }
  };

  visit(root, false);
  if (current.trim() || !lines.length) endLine();
  const found = position as { line: number; column: number } | null;
  if (found && found.line > lines.length) {
    return { lines, position: { line: lines.length, column: lines[lines.length - 1].length + 1 } };
  }
  return { lines, position: found };
}

/** The text of a document, with a line end between its paragraphs, list items and table cells. */
export function getContentText(contentElement: HTMLElement): string {
  return readLines(contentElement).lines.join('\n');
}

/**
 * Get cursor position (line and column) from the start of a range within a content element
 */
export function getCursorPosition(contentElement: HTMLElement, range: Range): { line: number; column: number } {
  return (
    readLines(contentElement, { node: range.startContainer, offset: range.startOffset }).position ?? { line: 1, column: 1 }
  );
}

/**
 * Get text offset from a DOM node and offset within a root element
 */
export function getTextOffset(rootElement: HTMLElement, node: Node, offset: number): number {
  let textOffset = 0;
  const walker = document.createTreeWalker(
    rootElement,
    NodeFilter.SHOW_TEXT,
    null
  );

  let currentNode = walker.firstChild();
  while (currentNode) {
    if (currentNode === node) {
      textOffset += offset;
      break;
    } else if (currentNode.nodeType === Node.TEXT_NODE) {
      textOffset += currentNode.textContent?.length || 0;
    }
    currentNode = walker.nextNode();
  }

  return textOffset;
}

/**
 * Count the lines of a document: its paragraphs, headings, list items and table cells, and the line breaks in them
 */
export function countLines(contentElement: HTMLElement): number {
  return readLines(contentElement).lines.length;
}

/** Chinese and Japanese write no spaces between words. Like word processors do, each character counts as one. */
const UNSPACED = /[\u3005-\u3007\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;

/**
 * Calculate word and character counts from text. For the text of an editor pass `getContentText()`: line ends
 * separate words and are not counted as characters.
 */
export function calculateTextStats(text: string): { words: number; chars: number } {
  const unspaced = text.match(UNSPACED)?.length ?? 0;
  const words = unspaced + text.replace(UNSPACED, ' ').split(/\s+/).filter((word) => /[^\s\u3000-\u303f\uff00-\uff0f\uff1a-\uff20]/.test(word)).length;
  return { words, chars: text.length };
}

/**
 * Get selection information from a range. `endPosition` is where the selection ends, when that is known to be on
 * another line.
 */
export function getSelectionInfo(
  range: Range,
  cursorPosition: { line: number; column: number },
  endPosition?: { line: number; column: number }
) {
  const selectedText = range.toString();
  const end = endPosition ?? { line: cursorPosition.line, column: cursorPosition.column + selectedText.length };
  return {
    startLine: cursorPosition.line,
    startColumn: cursorPosition.column,
    endLine: end.line,
    endColumn: end.column,
    selectedChars: selectedText.length,
    selectedWords: calculateTextStats(selectedText).words
  };
}
