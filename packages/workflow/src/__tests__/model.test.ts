import { describe, expect, it } from 'vitest';
import { History, canConnect, descendants, normalizeGraph, outgoing, removeNodes, uid } from '../model';

describe('normalizeGraph', () => {
  it('drops lines to missing steps, duplicates and self-loops', () => {
    const g = normalizeGraph({
      nodes: [
        { id: 'a', type: 't', x: 0, y: 0 },
        { id: 'b', type: 't', x: 0, y: 100 },
      ],
      edges: [
        { id: 'e1', from: 'a', to: 'b' },
        { id: 'e1', from: 'a', to: 'b' },
        { id: 'e2', from: 'a', to: 'missing' },
        { id: 'e3', from: 'b', to: 'b' },
      ],
    });
    expect(g.edges.map((e) => e.id)).toEqual(['e1']);
  });

  it('accepts nothing', () => {
    expect(normalizeGraph(null)).toEqual({ nodes: [], edges: [], notes: [] });
  });
});

describe('graph helpers', () => {
  const g = normalizeGraph({
    nodes: ['a', 'b', 'c'].map((id, i) => ({ id, type: 't', x: 0, y: i * 100 })),
    edges: [
      { id: 'ab', from: 'a', to: 'b' },
      { id: 'bc', from: 'b', to: 'c' },
    ],
  });

  it('finds what follows a step', () => {
    expect(outgoing(g, 'a').map((e) => e.id)).toEqual(['ab']);
    expect([...descendants(g, 'a')].sort()).toEqual(['b', 'c']);
  });

  it('refuses a second line between the same steps and a line to itself', () => {
    expect(canConnect(g, 'a', 'b')).toBe(false);
    expect(canConnect(g, 'a', 'a')).toBe(false);
    expect(canConnect(g, 'a', 'c')).toBe(true);
  });

  it('removes steps with their lines', () => {
    const copy = structuredClone(g);
    removeNodes(copy, ['b']);
    expect(copy.nodes.map((n) => n.id)).toEqual(['a', 'c']);
    expect(copy.edges).toEqual([]);
  });

  it('makes ids that are not taken', () => {
    expect(uid('step', ['step-1', 'step-2'])).not.toMatch(/^step-[12]$/);
  });
});

describe('History', () => {
  it('undoes and redoes, and a new change clears redo', () => {
    const h = new History();
    h.record('1', '2');
    h.record('2', '3');
    expect(h.undo('3')).toBe('2');
    expect(h.undo('2')).toBe('1');
    expect(h.undo('1')).toBeNull();
    expect(h.redo('1')).toBe('2');
    h.record('2', '4');
    expect(h.canRedo).toBe(false);
  });

  it('skips changes that did nothing and keeps a limit', () => {
    const h = new History(2);
    h.record('a', 'a');
    expect(h.canUndo).toBe(false);
    h.record('1', '2');
    h.record('2', '3');
    h.record('3', '4');
    expect(h.undo('4')).toBe('3');
    expect(h.undo('3')).toBe('2');
    expect(h.undo('2')).toBeNull();
  });
});
