// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { calculateTextStats, countLines, getContentText, getCursorPosition, getSelectionInfo } from '../statusBarUtils';

const doc = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
};
const words = (html: string) => calculateTextStats(getContentText(doc(html))).words;
const at = (root: HTMLElement, node: Node, offset: number) => {
  const range = document.createRange();
  range.setStart(node, offset);
  return getCursorPosition(root, range);
};

describe('status bar counts', () => {
  it('keeps the words of two blocks apart', () => {
    expect(words('<p>one</p><p>two</p><p>three</p>')).toBe(3);
    expect(words('<ul><li>a b</li><li>c d</li></ul>')).toBe(4);
    expect(words('<table><tbody><tr><td>a</td><td>b</td></tr></tbody></table>')).toBe(2);
    expect(words('<p>one<br>two</p>')).toBe(2);
    expect(words('text<p>in</p>between')).toBe(3);
  });

  it('keeps a word whose letters are formatted differently in one piece', () => {
    expect(words('<p>for<strong>mat</strong>ted</p>')).toBe(1);
  });

  it('counts nothing for an empty document, and ignores caret holders', () => {
    expect(words('<p><br></p>')).toBe(0);
    expect(words('<p>\u200b</p><p>\ufeffone</p>')).toBe(1);
  });

  it('counts Chinese and Japanese by character, next to other words', () => {
    expect(words('<p>你好世界 hello</p>')).toBe(5);
    expect(words('<p>你好，世界。</p>')).toBe(4);
  });

  it('counts lines the way they look', () => {
    expect(countLines(doc('<p>a</p><p>b</p>'))).toBe(2);
    expect(countLines(doc('<p>a</p>\n  <p><br></p>\n'))).toBe(2);
    expect(countLines(doc('<p>a<br>b</p>'))).toBe(2);
    expect(countLines(doc('<ul><li><p>a</p><ul><li>b</li></ul></li></ul>'))).toBe(2);
    expect(countLines(doc('<pre>a\nb\nc</pre>'))).toBe(3);
    expect(countLines(doc(''))).toBe(1);
  });

  it('says which line and column the caret is on', () => {
    const root = doc('<h1>Title</h1><p>one <b>two</b></p><ul><li>x</li></ul><p><br></p>');
    expect(at(root, root.querySelector('h1')!.firstChild!, 0)).toEqual({ line: 1, column: 1 });
    expect(at(root, root.querySelector('b')!.firstChild!, 2)).toEqual({ line: 2, column: 7 });
    expect(at(root, root.querySelector('li')!.firstChild!, 1)).toEqual({ line: 3, column: 2 });
    expect(at(root, root.lastChild!, 0)).toEqual({ line: 4, column: 1 });
    expect(at(root, root.lastChild!, 1)).toEqual({ line: 4, column: 1 });
    expect(at(root, root, root.childNodes.length)).toEqual({ line: 4, column: 1 });
  });

  it('counts columns from a line break and in code', () => {
    const broken = doc('<p>one<br>two</p>');
    expect(at(broken, broken.querySelector('p')!.lastChild!, 1)).toEqual({ line: 2, column: 2 });
    const code = doc('<pre>ab\ncd</pre>');
    expect(at(code, code.querySelector('pre')!.firstChild!, 4)).toEqual({ line: 2, column: 2 });
  });

  it('describes a selection over several lines', () => {
    const root = doc('<p>one two</p><p>three</p>');
    const range = document.createRange();
    range.setStart(root.firstChild!.firstChild!, 4);
    range.setEnd(root.lastChild!.firstChild!, 2);
    const end = range.cloneRange();
    end.collapse(false);
    expect(getSelectionInfo(range, getCursorPosition(root, range), getCursorPosition(root, end))).toMatchObject({
      startLine: 1, startColumn: 5, endLine: 2, endColumn: 3
    });
  });
});
