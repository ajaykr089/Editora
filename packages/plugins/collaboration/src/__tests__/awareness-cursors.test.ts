import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from 'y-protocols/awareness';
import { CollaborationAwareness, DOCUMENT_FORMAT } from '../awareness';

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function setup(html: string) {
  const doc = new Y.Doc();
  const awareness = new Awareness(doc);
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.appendChild(root);
  const cursors = new CollaborationAwareness(root, awareness, { name: 'me', color: '#000' });
  // jsdom has no layout: record where carets are placed instead of measuring them.
  const starts: Array<{ text: string; offset: number }> = [];
  const originalSetStart = Range.prototype.setStart;
  vi.spyOn(Range.prototype, 'setStart').mockImplementation(function (this: Range, node: Node, offset: number) {
    starts.push({ text: node.textContent ?? '', offset });
    return originalSetStart.call(this, node, offset);
  });
  (Range.prototype as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect = () => ({ top: 1, left: 2, width: 3, height: 4 });
  const emit = (state: unknown) => {
    awareness.states.set(4242, state as never);
    awareness.emit('change', [{ added: [4242], updated: [], removed: [] }, 'remote']);
  };
  return { root, awareness, cursors, starts, emit };
}

describe('remote cursors', () => {
  it('land on the same character when the peer nests the formatting differently', () => {
    // The peer has <b><i>quick</i></b>; this client has <i><b>quick</b></i>. Same text, same formatting.
    const { cursors, starts, emit } = setup('<p>The <i><b>quick</b></i> fox</p>');
    emit({
      user: { name: 'Ana', color: '#f00' },
      documentFormat: DOCUMENT_FORMAT,
      // A node path into the peer's DOM would point somewhere else here; the block offset does not.
      cursor: { anchorPath: [0, 1, 0, 0], anchorOffset: 2, anchorBlock: [0], anchorBlockOffset: 6 }
    });
    expect(starts.at(-1)).toEqual({ text: 'quick', offset: 2 });
    cursors.destroy();
  });

  it('fall back to the node path for cursors sent by older versions', () => {
    const { cursors, starts, emit } = setup('<p>hello</p>');
    emit({ user: { name: 'Old', color: '#f00' }, cursor: { anchorPath: [0, 0], anchorOffset: 3 } });
    expect(starts.at(-1)).toEqual({ text: 'hello', offset: 3 });
    cursors.destroy();
  });

  it('ignore a malformed block position and use the node path', () => {
    const { cursors, starts, emit } = setup('<p>hello</p>');
    emit({ user: { name: 'Ana', color: '#f00' }, documentFormat: DOCUMENT_FORMAT, cursor: { anchorPath: [0, 0], anchorOffset: 1, anchorBlock: 'x', anchorBlockOffset: -4 } });
    expect(starts.at(-1)).toEqual({ text: 'hello', offset: 1 });
    cursors.destroy();
  });

  it('publish this client document format', () => {
    const { awareness, cursors } = setup('<p>x</p>');
    expect(awareness.getLocalState()?.documentFormat).toBe(DOCUMENT_FORMAT);
    cursors.destroy();
  });

  it('warn once when a peer runs a version that writes the old document shape', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { cursors, emit } = setup('<p>x</p>');
    emit({ user: { name: 'Current', color: '#f00' }, documentFormat: DOCUMENT_FORMAT });
    expect(warn).not.toHaveBeenCalled();
    emit({ user: { name: 'Old', color: '#f00' } });
    emit({ user: { name: 'Old', color: '#f00' } });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('Old');
    cursors.destroy();
  });
});

describe('joining a room', () => {
  it('never shows this client to others without its document format, so nobody warns about an old version', () => {
    const local = new Awareness(new Y.Doc());
    const peer = new Awareness(new Y.Doc());
    const seen: unknown[] = [];
    local.on('update', ({ added, updated }: { added: number[]; updated: number[] }) => {
      const update = encodeAwarenessUpdate(local, [...added, ...updated]);
      applyAwarenessUpdate(peer, update, 'remote');
      seen.push(peer.getStates().get(local.clientID));
    });
    const root = document.createElement('div');
    document.body.appendChild(root);
    new CollaborationAwareness(root, local, { name: 'Rita', color: '#000' });
    expect(seen.length).toBeGreaterThan(0);
    for (const state of seen as Array<{ user?: unknown; documentFormat?: unknown }>) {
      if (state?.user) expect(state.documentFormat).toBe(DOCUMENT_FORMAT);
    }
  });
});
