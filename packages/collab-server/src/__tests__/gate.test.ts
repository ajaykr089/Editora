// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { UpdateGate, waitsForMissing } from '../gate';
import { claims, client, del, edit, html, ins } from './helpers';

const editor = claims('editor', 'Ed');
const reviewer = claims('reviewer', 'Rita');
const other = claims('reviewer', 'Omar');
const viewer = claims('viewer', 'Vic');

/** A server document with `start` written by an editor, and its gate. */
function setup(start = '<p>The quick fox.</p><p>Second line.</p>') {
  const server = new Y.Doc();
  const gate = new UpdateGate(server);
  const ed = client(server);
  const update = edit(ed, start);
  expect(gate.check(update, editor)).toEqual({ ok: true });
  Y.applyUpdate(server, update);
  /** Has `who` change the document to `next` from a copy of the server's, and asks the gate. */
  const attempt = (who: typeof editor, next: string | ((current: string) => string), from?: Y.Doc) => {
    const doc = from ?? client(server);
    const target = typeof next === 'function' ? next(html(doc)) : next;
    const update = edit(doc, target);
    const verdict = gate.check(update, who);
    if (verdict.ok) Y.applyUpdate(server, update);
    return verdict;
  };
  return { server, gate, attempt };
}

describe('update gate', () => {
  it('lets an editor change anything', () => {
    const { attempt, server } = setup();
    expect(attempt(editor, '<p>Rewritten.</p>')).toEqual({ ok: true });
    expect(html(server)).toBe('<p>Rewritten.</p>');
  });

  it('lets a viewer change nothing', () => {
    const { attempt, server } = setup();
    expect(attempt(viewer, '<p>The quick fox!</p><p>Second line.</p>')).toMatchObject({ ok: false });
    expect(html(server)).toContain('The quick fox.');
  });

  it('lets a viewer send an empty sync', () => {
    const { gate } = setup();
    expect(gate.check(Y.encodeStateAsUpdate(new Y.Doc()), viewer)).toEqual({ ok: true });
  });

  it('lets a viewer send back what the server already has, deletions included', () => {
    const { attempt, gate, server } = setup();
    expect(attempt(editor, '<p>The fox.</p><p>Second line.</p>')).toEqual({ ok: true });
    const copy = client(server);
    expect(gate.check(Y.encodeStateAsUpdate(copy), viewer)).toEqual({ ok: true });
    expect(gate.check(Y.encodeStateAsUpdate(copy, Y.encodeStateVector(server)), viewer)).toEqual({ ok: true });
  });

  it('refuses a viewer deleting what the server still has', () => {
    const { gate, server } = setup();
    const copy = client(server);
    const update = edit(copy, '<p>The fox.</p><p>Second line.</p>');
    expect(gate.check(update, viewer)).toMatchObject({ ok: false });
  });

  it('lets a reviewer suggest an insertion', () => {
    const { attempt, server } = setup();
    expect(attempt(reviewer, `<p>The quick ${ins('Rita', 'brown ')}fox.</p><p>Second line.</p>`)).toEqual({ ok: true });
    expect(html(server)).toContain('brown');
  });

  it('lets a reviewer suggest a deletion', () => {
    const { attempt } = setup();
    expect(attempt(reviewer, `<p>The ${del('Rita', 'quick ')}fox.</p><p>Second line.</p>`)).toEqual({ ok: true });
  });

  it('lets a reviewer suggest deleting the text before a trailing space', () => {
    // Found by the load test: the space left after the suggestion was trimmed as a block's trailing whitespace, while
    // the same space inside "fox. " was kept, so the suggestion read as deleting the space.
    const { attempt } = setup('<p>The quick fox. </p><p>Second line. </p>');
    expect(attempt(reviewer, `<p>The quick fo${del('Rita', 'x.')} </p><p>Second line. </p>`)).toEqual({ ok: true });
    expect(attempt(reviewer, (current) => current.replace('Second line. ', `Second ${del('Rita', 'line.')} `))).toEqual({ ok: true });
  });

  // Found by the load test: two reviewers suggesting on the same word at once.
  it("lets a reviewer's insertion land inside a suggestion another reviewer made at the same time", () => {
    const { attempt, server } = setup();
    const rita = client(server);
    expect(attempt(other, `<p>The ${del('Omar', 'quick')} fox.</p><p>Second line.</p>`)).toEqual({ ok: true });
    // Rita had not seen Omar's suggestion yet: she suggests a letter inside "quick".
    expect(attempt(reviewer, `<p>The qu${ins('Rita', 'a')}ick fox.</p><p>Second line.</p>`, rita)).toEqual({ ok: true });
    expect(html(server)).toContain('Omar');
    expect(html(server)).toContain('Rita');
  });

  it("still refuses a reviewer taking letters out of someone else's suggestion", () => {
    const { attempt } = setup();
    expect(attempt(other, `<p>The ${del('Omar', 'quick')} fox.</p><p>Second line.</p>`)).toEqual({ ok: true });
    expect(attempt(reviewer, (current) => current.replace('>quick<', '>qck<'))).toMatchObject({ ok: false });
    expect(attempt(reviewer, (current) => current.replace(del('Omar', 'quick'), `${del('Omar', 'qu')}ick`))).toMatchObject({ ok: false });
  });

  it('still refuses a reviewer deleting a trailing space directly', () => {
    const { attempt } = setup('<p>The quick fox.</p><p>Second line. x</p>');
    expect(attempt(reviewer, '<p>The quick fox.</p><p>Second line.x</p>')).toMatchObject({ ok: false });
  });

  it('refuses a reviewer typing without a suggestion', () => {
    const { attempt, server } = setup();
    expect(attempt(reviewer, '<p>The quick brown fox.</p><p>Second line.</p>')).toEqual({
      ok: false,
      reason: 'edits the document directly instead of suggesting'
    });
    expect(html(server)).not.toContain('brown');
  });

  it('refuses a reviewer deleting outright', () => {
    const { attempt } = setup();
    expect(attempt(reviewer, '<p>The fox.</p><p>Second line.</p>')).toMatchObject({ ok: false });
  });

  it('refuses a reviewer formatting directly, and allows it as a tracked formatting change', () => {
    const { attempt } = setup();
    expect(attempt(reviewer, '<p>The <b>quick</b> fox.</p><p>Second line.</p>')).toMatchObject({ ok: false });
    const tracked =
      '<p>The <span class="rte-track-format" data-track-change="format" data-track-group="g1" data-track-author="Rita" ' +
      'data-track-time="2026-12-21T10:00:00.000Z" data-track-before="quick"><b>quick</b></span> fox.</p><p>Second line.</p>';
    expect(attempt(reviewer, tracked)).toEqual({ ok: true });
  });

  it('refuses a formatting suggestion whose earlier markup is not what was there', () => {
    const { attempt } = setup();
    const forged =
      '<p>The <span class="rte-track-format" data-track-change="format" data-track-group="g1" data-track-author="Rita" ' +
      'data-track-before="slow"><b>quick</b></span> fox.</p><p>Second line.</p>';
    expect(attempt(reviewer, forged)).toMatchObject({ ok: false });
  });

  it('lets a reviewer suggest a new paragraph (a tracked split)', () => {
    const { attempt } = setup();
    const split =
      '<p>The quick </p><p><span class="rte-track-para" data-track-change="split" contenteditable="false" data-track-author="Rita"></span>fox.</p><p>Second line.</p>';
    expect(attempt(reviewer, split)).toEqual({ ok: true });
  });

  it('refuses a reviewer splitting a paragraph without the marker', () => {
    const { attempt } = setup();
    expect(attempt(reviewer, '<p>The quick </p><p>fox.</p><p>Second line.</p>')).toMatchObject({ ok: false });
  });

  it("refuses a reviewer accepting someone else's suggestion, and allows withdrawing their own", () => {
    const { attempt } = setup();
    expect(attempt(other, `<p>The quick ${ins('Omar', 'red ')}fox.</p><p>Second line.</p>`)).toEqual({ ok: true });
    expect(attempt(reviewer, '<p>The quick red fox.</p><p>Second line.</p>')).toMatchObject({ ok: false });
    // Rejecting it (removing the insertion) is also an editor's call.
    expect(attempt(reviewer, '<p>The quick fox.</p><p>Second line.</p>')).toEqual({
      ok: false,
      reason: "changes someone else's suggestion"
    });
    expect(attempt(reviewer, (now) => now.replace('Second line.', `Second ${ins('Rita', 'new ')}line.`))).toEqual({ ok: true });
    expect(attempt(reviewer, (now) => now.replace(ins('Rita', 'new '), ''))).toEqual({ ok: true });
  });

  it("refuses a reviewer taking over someone else's suggestion by name", () => {
    const { attempt } = setup();
    expect(attempt(reviewer, `<p>The quick ${ins('Omar', 'red ')}fox.</p><p>Second line.</p>`)).toMatchObject({ ok: false });
  });

  it('lets a reviewer delete inside another reviewer\'s insertion as a deletion of their own', () => {
    const { attempt } = setup();
    expect(attempt(other, `<p>The quick ${ins('Omar', 'red ')}fox.</p><p>Second line.</p>`)).toEqual({ ok: true });
    const nested = `<p>The quick <span class="rte-track-insert" data-track-change="insert" contenteditable="false" data-track-author="Omar" data-track-time="2026-12-21T10:00:00.000Z">${del('Rita', 'red ')}</span>fox.</p><p>Second line.</p>`;
    expect(attempt(reviewer, nested)).toEqual({ ok: true });
  });

  it('refuses a reviewer seeding an empty document', () => {
    const server = new Y.Doc();
    const gate = new UpdateGate(server);
    const doc = client(server);
    doc.getMap<number>('editora-collaboration-seeds').set('editora-content\u00001', 1);
    const update = Y.encodeStateAsUpdate(doc);
    expect(gate.check(update, reviewer)).toMatchObject({ ok: false });
  });

  it('refuses writes to a shared type reviewers have no business in', () => {
    const { server, gate } = setup();
    const doc = client(server);
    const before = Y.encodeStateVector(doc);
    doc.getMap('app-settings').set('locked', false);
    expect(gate.check(Y.encodeStateAsUpdate(doc, before), reviewer)).toMatchObject({ ok: false });
  });

  it("refuses writing under someone else's client id", () => {
    const { server, gate } = setup();
    const doc = client(server);
    const editorClient = Array.from(gate.owners.keys())[0];
    doc.clientID = editorClient;
    const before = Y.encodeStateVector(doc);
    doc.getXmlFragment('editora-content').insert(0, [new Y.XmlElement('p')]);
    expect(gate.check(Y.encodeStateAsUpdate(doc, before), reviewer)).toEqual({ ok: false, reason: "writes as another user's client" });
  });

  it('keeps the server unchanged after a refusal and accepts the next good change', () => {
    const { attempt, server } = setup();
    expect(attempt(reviewer, '<p>Gone.</p>')).toMatchObject({ ok: false });
    expect(html(server)).toBe('<p>The quick fox.</p><p>Second line.</p>');
    expect(attempt(reviewer, `<p>The quick fox.${ins('Rita', ' Yes.')}</p><p>Second line.</p>`)).toEqual({ ok: true });
  });

  describe('comments', () => {
    const thread = (id: string, author: { id?: string; name: string }, extra: object = {}) => ({
      id,
      anchorId: `a-${id}`,
      author,
      text: 'note',
      createdAt: '2026-12-21T10:00:00.000Z',
      resolved: false,
      ...extra
    });

    it('lets a reviewer comment as themselves, not as someone else, and not change others\' threads', () => {
      const { server, gate } = setup();
      const write = (fn: (map: Y.Map<unknown>) => void, who = reviewer) => {
        const doc = client(server);
        const sv = Y.encodeStateVector(doc);
        fn(doc.getMap('editora-comments'));
        const update = Y.encodeStateAsUpdate(doc, sv);
        const verdict = gate.check(update, who);
        if (verdict.ok) Y.applyUpdate(server, update);
        return verdict;
      };
      expect(write((m) => m.set('t/1', thread('1', { id: 'rita', name: 'Rita' })))).toEqual({ ok: true });
      expect(write((m) => m.set('t/2', thread('2', { id: 'ed', name: 'Ed' })))).toMatchObject({ ok: false });
      expect(write((m) => m.set('t/3', thread('3', { id: 'ed', name: 'Ed' })), editor)).toEqual({ ok: true });
      expect(write((m) => m.set('t/3', thread('3', { id: 'ed', name: 'Ed' }, { resolved: true })))).toMatchObject({ ok: false });
      expect(write((m) => m.delete('t/3'))).toMatchObject({ ok: false });
      expect(write((m) => m.set('r/3/x', { id: 'x', author: { id: 'rita', name: 'Rita' }, text: 'reply', createdAt: '' }))).toEqual({ ok: true });
      expect(write((m) => m.set('t/1', thread('1', { id: 'rita', name: 'Rita' }, { text: 'edited' })))).toEqual({ ok: true });
    });
  });
});

describe('waitsForMissing', () => {
  it('tells a change that builds on items the server lacks from one it can apply', () => {
    const server = new Y.Doc();
    const ed = client(server);
    Y.applyUpdate(server, edit(ed, '<p>The fox.</p>'));
    const first = edit(ed, '<p>The red fox.</p>');
    const second = edit(ed, '<p>The red quick fox.</p>');
    expect(waitsForMissing(first, server)).toBe(false);
    expect(waitsForMissing(second, server)).toBe(true);
    expect(waitsForMissing(Y.mergeUpdates([first, second]), server)).toBe(false);
    expect(waitsForMissing(Y.mergeUpdates([second, first]), server)).toBe(false);
  });

  it('waits for deletions of items the server lacks', () => {
    const server = new Y.Doc();
    const ed = client(server);
    Y.applyUpdate(server, edit(ed, '<p>The fox.</p>'));
    const added = edit(ed, '<p>The red fox.</p>');
    const before = Y.encodeStateVector(ed);
    edit(ed, '<p>The fox.</p>');
    const deletion = Y.encodeStateAsUpdate(ed, before);
    expect(waitsForMissing(deletion, server)).toBe(true);
    Y.applyUpdate(server, added);
    expect(waitsForMissing(deletion, server)).toBe(false);
  });
});
