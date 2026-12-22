// @vitest-environment node
// How long the server takes to check one reviewer keystroke, by document size: npm run bench
import { it } from 'vitest';
import * as Y from 'yjs';
import { prepareServerDom } from '../src/dom';
import { UpdateGate } from '../src/gate';
import type { CollabClaims } from '../src/token';

const mark = (attrs: Record<string, string>): [string, Record<string, string>] => {
  const sorted = Object.entries(attrs).sort(([a], [b]) => (a < b ? -1 : 1));
  return [`span ${JSON.stringify(sorted)}`, attrs];
};
const tracked = (kind: string, author: string) =>
  mark({ class: `rte-track-${kind}`, 'data-track-change': kind, 'data-track-author': author, contenteditable: 'false', 'data-track-time': '2026-12-22T10:00:00.000Z' });
const reviewer: CollabClaims = { sub: 'rita', name: 'Rita', role: 'reviewer', room: 'doc', exp: 9e9 };
const SENTENCE = 'The quick brown fox jumps over the lazy dog, and then it runs back home again. ';

function build(paragraphs: number): Y.Doc {
  const doc = new Y.Doc();
  const frag = doc.getXmlFragment('editora-content');
  for (let i = 0; i < paragraphs; i++) {
    const p = new Y.XmlElement(i % 10 === 0 ? 'h2' : 'p');
    const t = new Y.XmlText();
    p.insert(0, [t]);
    frag.push([p]);
    t.insert(0, SENTENCE.repeat(3));
    t.format(4, 5, { b: {} });
    if (i % 7 === 0) {
      const [k, v] = tracked('insert', 'Ben');
      t.insert(10, 'very ', { [k]: v });
    }
  }
  return doc;
}

it('reviewer keystroke cost by document size', async () => {
  await prepareServerDom();
  for (const n of [50, 200, 1000, 3000]) {
    const server = build(n);
    const gate = new UpdateGate(server);
    const client = new Y.Doc();
    Y.applyUpdate(client, Y.encodeStateAsUpdate(server));
    Y.applyUpdate(client, Y.encodeStateAsUpdate(server));
    const target = (client.getXmlFragment('editora-content').get(Math.floor(n / 2)) as Y.XmlElement).get(0) as Y.XmlText;
    const [k, v] = tracked('insert', 'Rita');
    const times: number[] = [];
    for (let i = 0; i < 12; i++) {
      const sv = Y.encodeStateVector(client);
      target.insert(20 + i, 'x', { [k]: v });
      const update = Y.encodeStateAsUpdate(client, sv);
      const t0 = performance.now();
      const verdict = gate.check(update, reviewer);
      times.push(performance.now() - t0);
      if (!verdict.ok) throw new Error(verdict.reason);
      Y.applyUpdate(server, update);
    }
    times.sort((a, b) => a - b);
    const kb = Math.round(Y.encodeStateAsUpdate(server).byteLength / 1024);
    console.log(`${n} paragraphs (${kb} KB): first ${times.at(-1)!.toFixed(1)} ms worst, median ${times[6].toFixed(1)} ms`);
  }
}, 600_000);
