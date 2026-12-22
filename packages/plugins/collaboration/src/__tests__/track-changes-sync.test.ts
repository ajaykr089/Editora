import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { YjsDomBinding } from '../YjsDomBinding';
import { TrackChangesPlugin } from '../../../track-changes/src/TrackChangesPlugin.native';
import { EDITOR_PLUGINS } from '../../../shared/editorPlugins';

// Suggestions are markup in the shared document, so they reach collaborators with their author and survive
// concurrent edits; deciding one on either side reaches the other.

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function connect(a: Y.Doc, b: Y.Doc): () => void {
  const onA = (update: Uint8Array, origin: unknown) => origin !== 'relay' && Y.applyUpdate(b, update, 'relay');
  const onB = (update: Uint8Array, origin: unknown) => origin !== 'relay' && Y.applyUpdate(a, update, 'relay');
  a.on('update', onA);
  b.on('update', onB);
  return () => {
    a.off('update', onA);
    b.off('update', onB);
  };
}

const cleanups: Array<() => void> = [];
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  document.querySelectorAll('.rte-track-card').forEach((card) => card.remove());
  document.body.innerHTML = '';
});

function client(author: string, doc: Y.Doc, html = '') {
  const plugin = TrackChangesPlugin({ author, includeTimestamp: false });
  const root = document.createElement('div');
  root.setAttribute('data-editora-editor', 'true');
  (root as any)[EDITOR_PLUGINS] = [plugin];
  const content = document.createElement('div');
  content.className = 'rte-content';
  content.setAttribute('contenteditable', 'true');
  content.innerHTML = html;
  root.appendChild(content);
  document.body.appendChild(root);
  const binding = new YjsDomBinding(content, doc, doc.getXmlFragment('content'));
  cleanups.push(() => binding.destroy());
  const context = { contentElement: content };
  const run = (command: string, value?: unknown) => (plugin.commands as any)[command](value, context);
  run('toggleTrackChanges');
  return { content, run };
}

function caretIn(root: Node, text: string, offset: number) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if ((node as Text).data === text) {
      const range = document.createRange();
      range.setStart(node, offset);
      range.collapse(true);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(range);
      return;
    }
  }
  throw new Error(`no text node "${text}"`);
}

const type = (content: HTMLElement, data: string) =>
  content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data, bubbles: true, cancelable: true }));
const backspace = (content: HTMLElement) =>
  content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));

const markers = (content: HTMLElement) =>
  Array.from(content.querySelectorAll('[data-track-change]')).map((marker) => ({
    kind: marker.getAttribute('data-track-change'),
    author: marker.getAttribute('data-track-author'),
    text: marker.textContent,
    locked: marker.getAttribute('contenteditable'),
  }));

describe('suggestions between collaborators', () => {
  it("reach the other side as the same change, with its author", async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const ana = client('Ana', docA, '<p>The fox ran.</p>');
    await tick();
    const bob = client('Bob', docB);
    await tick();

    caretIn(ana.content, 'The fox ran.', 4);
    type(ana.content, 'quick ');
    await tick();

    expect(bob.content.innerHTML).toBe(ana.content.innerHTML);
    expect(markers(bob.content)).toEqual([{ kind: 'insert', author: 'Ana', text: 'quick ', locked: 'false' }]);
  });

  // Formatting is stored as attributes on the paragraph's text, so marking text up is a format operation, not a
  // delete and re-insert of the text around it: both reviewers' changes survive and nothing is repeated.
  it('keep both reviewers\' changes when they edit the same sentence at the same time', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    let disconnect = connect(docA, docB);
    const ana = client('Ana', docA, '<p>The fox ran.</p>');
    await tick();
    const bob = client('Bob', docB);
    await tick();
    disconnect();

    // Offline from each other: Ana inserts a word, Bob deletes another one in the same sentence.
    caretIn(ana.content, 'The fox ran.', 4);
    type(ana.content, 'quick ');
    caretIn(bob.content, 'The fox ran.', 11);
    for (let i = 0; i < 3; i += 1) backspace(bob.content);
    await tick();

    disconnect = connect(docA, docB);
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA), 'relay');
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB), 'relay');
    await tick();
    cleanups.push(disconnect);

    expect(ana.content.innerHTML).toBe(bob.content.innerHTML);
    expect(markers(ana.content)).toEqual([
      { kind: 'insert', author: 'Ana', text: 'quick ', locked: 'false' },
      { kind: 'delete', author: 'Bob', text: 'ran', locked: 'false' },
    ]);
    expect(ana.content.textContent).toBe('The quick fox ran.');
  });

  it('a decision on one side reaches the other', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const ana = client('Ana', docA, '<p>The fox ran.</p>');
    await tick();
    const bob = client('Bob', docB);
    await tick();

    caretIn(ana.content, 'The fox ran.', 4);
    type(ana.content, 'quick ');
    await tick();

    expect(bob.run('acceptTrackChange', bob.content.querySelector('.rte-track-insert'))).toBe(true);
    await tick();
    expect(ana.content.innerHTML).toBe('<p>The quick fox ran.</p>');
  });
});

describe('formatting suggestions between collaborators', () => {
  const format = (before: string, inner: string) =>
    `<span class="rte-track-format" data-track-change="format" data-track-group="g1" data-track-author="Ann" data-track-before="${before}">${inner}</span>`;

  it('reach the other side wrapping the formatting they changed, so rejecting there puts the text back', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const a = client('Ann', docA, '<p>The quick fox.</p>');
    const b = client('Ben', docB);
    await tick();
    a.content.innerHTML = `<p>The ${format('quick', '<b>quick</b>')} fox.</p>`;
    await tick();
    await tick();
    const marker = b.content.querySelector('.rte-track-format');
    expect(marker?.innerHTML).toBe('<b>quick</b>');
    b.run('rejectAllTrackChanges');
    await tick();
    await tick();
    expect(b.content.innerHTML).toBe('<p>The quick fox.</p>');
    expect(a.content.innerHTML).toBe('<p>The quick fox.</p>');
  });

  it('do not open inside formatting that runs on before them', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    cleanups.push(connect(docA, docB));
    const a = client('Ann', docA, '<p><b>Very</b> quick fox.</p>');
    const b = client('Ben', docB);
    await tick();
    a.content.innerHTML = `<p><b>Very </b>${format('quick', '<b>quick</b>')} fox.</p>`;
    await tick();
    await tick();
    expect(b.content.querySelector('.rte-track-format')?.innerHTML).toBe('<b>quick</b>');
    b.run('rejectAllTrackChanges');
    await tick();
    await tick();
    expect(b.content.querySelector('b')?.textContent).toBe('Very ');
    expect(b.content.textContent).toBe('Very quick fox.');
  });
});
