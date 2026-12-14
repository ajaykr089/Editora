import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEditor, CodeFoldingExtension } from '../index';

// Any edit used to open every fold: the core dropped them all before applying the text, so typing one character
// at the top of a file unfolded everything below it.
let container: HTMLElement;
let editor: ReturnType<typeof createEditor>;

const source = ['interface User {', '  id: number;', '}', '', 'function greet() {', '  const a = 1;', '  return a;', '}', '', 'const done = true;'].join('\n');

const surface = () => editor.getView().getContentElement();
const type = (text: string) => {
  for (const ch of text) {
    surface().dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
  }
};
const frames = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};
const placeholders = () => surface().querySelectorAll('[data-lce-fold-placeholder]').length;
const folds = () => editor.getFolds().map((fold) => `${fold.start.line}:${fold.start.column}-${fold.end.line}:${fold.end.column}`);

beforeEach(async () => {
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, writable: true, value: () => [] });
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, writable: true, value: () => new DOMRect() });
  (globalThis as any).__raf = globalThis.requestAnimationFrame;
  let frame = 0;
  (globalThis as any).requestAnimationFrame = (callback: FrameRequestCallback) => {
    queueMicrotask(() => callback(performance.now()));
    return ++frame;
  };
  container = document.createElement('div');
  document.body.appendChild(container);
  editor = createEditor(container, { value: source, extensions: [new CodeFoldingExtension()] });
  surface().focus();
  editor.setCursor({ line: 4, column: 3 });
  await frames();
  editor.executeCommand('fold');
  await frames();
});

afterEach(() => {
  editor.destroy();
  container.remove();
  (globalThis as any).requestAnimationFrame = (globalThis as any).__raf;
  delete (Range.prototype as any).getClientRects;
  delete (Range.prototype as any).getBoundingClientRect;
});

describe('folds through an edit', () => {
  it('keeps a fold below the edit, moved with the text', async () => {
    const before = folds();
    expect(before).toHaveLength(1);
    editor.setCursor({ line: 0, column: 0 });
    type('export ');
    await frames();
    expect(editor.getValue().startsWith('export interface User {')).toBe(true);
    expect(folds()).toEqual(before);
    expect(placeholders()).toBe(1);

    editor.setCursor({ line: 2, column: 1 });
    surface().dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertParagraph', bubbles: true, cancelable: true }));
    await frames();
    expect(folds().map((key) => key.split(':')[0])).toEqual([String(Number(before[0].split(':')[0]) + 1)]);
    expect(placeholders()).toBe(1);
  });

  it('keeps a fold above the edit', async () => {
    const before = folds();
    editor.setCursor({ line: 9, column: 17 });
    type(' && ok');
    await frames();
    expect(editor.getValue().endsWith('const done = true && ok;')).toBe(true);
    expect(folds()).toEqual(before);
    expect(placeholders()).toBe(1);
  });

  it('still opens a fold that the edit reaches into', async () => {
    editor.setCursor({ line: 4, column: 0 });
    editor.setSelection({ start: { line: 3, column: 0 }, end: { line: 6, column: 3 } });
    type('x');
    await frames();
    expect(folds()).toEqual([]);
    expect(placeholders()).toBe(0);
  });
});
