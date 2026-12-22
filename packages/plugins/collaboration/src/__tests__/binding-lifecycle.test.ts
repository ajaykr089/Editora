import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { YjsDomBinding } from '../YjsDomBinding';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function makePeer(html: string, doc = new Y.Doc()) {
  const root = document.createElement('div');
  root.setAttribute('contenteditable', 'true');
  root.innerHTML = html;
  document.body.appendChild(root);
  const fragment = doc.getXmlFragment('content');
  return { root, doc, fragment, binding: new YjsDomBinding(root, doc, fragment) };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('binding lifecycle', () => {
  it('stops touching the DOM and the doc once destroy() has been called', async () => {
    const doc = new Y.Doc();
    const peer = makePeer('<p>one</p>', doc);
    let inputs = 0;
    peer.root.addEventListener('input', () => inputs++);

    peer.binding.destroy();

    // Remote update after teardown (the doc outlives the binding when the caller supplied it).
    const remote = new Y.Doc();
    Y.applyUpdate(remote, Y.encodeStateAsUpdate(doc));
    (remote.getXmlFragment('content').get(0) as Y.XmlElement).insert(0, [new Y.XmlText('remote ')]);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote));
    await tick();

    expect(peer.root.textContent).toBe('one');
    expect(inputs).toBe(0);

    // And a local edit after teardown is no longer mirrored into the doc.
    const before = Y.encodeStateVector(doc);
    peer.root.innerHTML = '<p>changed locally</p>';
    await tick();
    await tick();
    expect(Y.encodeStateVector(doc)).toEqual(before);
  });

  it('does not sync a mutation that was already queued when destroy() ran', async () => {
    const doc = new Y.Doc();
    const peer = makePeer('<p>one</p>', doc);
    const before = Y.encodeStateVector(doc);

    peer.root.innerHTML = '<p>two</p>';
    peer.binding.destroy();
    await tick();
    await tick();

    expect(Y.encodeStateVector(doc)).toEqual(before);
  });
});

describe('clients that may not start a room (reviewers and viewers, with a server that checks roles)', () => {
  it('show an empty room as empty instead of writing their own starting content into it', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>Placeholder the page rendered.</p>';
    document.body.appendChild(root);
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment('content');
    const writes: Uint8Array[] = [];
    doc.on('update', (update: Uint8Array) => writes.push(update));
    const binding = new YjsDomBinding(root, doc, fragment, { canSeed: false, repairsOthers: false });
    expect(fragment.length).toBe(0);
    expect(writes).toHaveLength(0);
    expect(root.textContent).toBe('');
    binding.destroy();
    root.remove();
  });

  it('adopt a room that has content like any client', () => {
    const source = new Y.Doc();
    const sourceRoot = document.createElement('div');
    sourceRoot.innerHTML = '<p>Shared.</p>';
    const seeding = new YjsDomBinding(sourceRoot, source, source.getXmlFragment('content'));
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(source));
    const root = document.createElement('div');
    root.innerHTML = '<p>Placeholder.</p>';
    const binding = new YjsDomBinding(root, doc, doc.getXmlFragment('content'), { canSeed: false, repairsOthers: false });
    expect(root.innerHTML).toBe('<p>Shared.</p>');
    binding.destroy();
    seeding.destroy();
  });
});
