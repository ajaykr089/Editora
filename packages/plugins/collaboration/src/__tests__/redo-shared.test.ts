import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { YjsDomBinding } from '../YjsDomBinding';

// What one person undoes and does again is the same text in the same place. For the others it must not look like text
// that was moved.

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function makePair(html: string) {
  const make = (start: string, doc: Y.Doc) => {
    const root = document.createElement('div');
    root.setAttribute('contenteditable', 'true');
    root.innerHTML = start;
    document.body.appendChild(root);
    const fragment = doc.getXmlFragment('content');
    const binding = new YjsDomBinding(root, doc, fragment);
    const manager = new Y.UndoManager(fragment, { trackedOrigins: new Set([binding]) });
    return { root, doc, binding, undo: () => binding.runHistory(manager, false), redo: () => binding.runHistory(manager, true), manager };
  };
  const [a, b] = [new Y.Doc(), new Y.Doc()];
  a.on('update', (update: Uint8Array, origin: unknown) => origin !== 'relay' && Y.applyUpdate(b, update, 'relay'));
  b.on('update', (update: Uint8Array, origin: unknown) => origin !== 'relay' && Y.applyUpdate(a, update, 'relay'));
  return { a: make(html, a), b: make('', b) };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Redo in a shared document', () => {
  it.each([[' more', 1], [' a good deal more', 1], [' more', 3]])('brings back %j for everyone, %i times', async (text, times) => {
    const { a, b } = makePair('<p>One</p><p>Two</p>');
    const node = a.root.firstElementChild!.firstChild as Text;
    for (const letter of text) {
      node.appendData(letter);
      await tick();
    }
    b.root.lastElementChild!.firstChild!.nodeValue = 'Two too';
    await tick();
    for (let i = 0; i < times; i += 1) {
      a.undo();
      await tick();
      expect(b.root.innerHTML).toBe('<p>One</p><p>Two too</p>');
      a.redo();
      await tick();
      expect(a.root.innerHTML).toBe(`<p>One${text}</p><p>Two too</p>`);
      expect(b.root.innerHTML).toBe(`<p>One${text}</p><p>Two too</p>`);
    }
    a.undo();
    await tick();
    expect(b.root.innerHTML).toBe('<p>One</p><p>Two too</p>');
  });

  it('brings back a paragraph', async () => {
    const { a, b } = makePair('<p>One</p>');
    a.root.insertAdjacentHTML('beforeend', '<p>Another paragraph</p>');
    await tick();
    a.undo();
    await tick();
    a.redo();
    await tick();
    expect(b.root.innerHTML).toBe('<p>One</p><p>Another paragraph</p>');
    expect(a.root.innerHTML).toBe('<p>One</p><p>Another paragraph</p>');
  });

  it('brings back what was deleted, after Undo and Redo of that', async () => {
    const { a, b } = makePair('<p>One more word</p>');
    (a.root.firstElementChild!.firstChild as Text).data = 'One';
    await tick();
    for (const [step, html] of [['undo', '<p>One more word</p>'], ['redo', '<p>One</p>'], ['undo', '<p>One more word</p>']] as const) {
      a[step]();
      await tick();
      expect(a.root.innerHTML).toBe(html);
      expect(b.root.innerHTML).toBe(html);
    }
  });

  it('keeps cut text that is pasted elsewhere, once the others have seen it go', async () => {
    const { a, b } = makePair('<p>One more word</p><p>Two</p>');
    const [one, two] = [...a.root.children].map((p) => p.firstChild as Text);
    one.deleteData(3, 5);
    await tick(20);
    two.insertData(3, ' more');
    await tick();
    expect(a.root.innerHTML).toBe('<p>One word</p><p>Two more</p>');
    expect(b.root.innerHTML).toBe('<p>One word</p><p>Two more</p>');
  });
});
