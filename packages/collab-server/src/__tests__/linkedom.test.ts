// @vitest-environment node
// The server outside a browser: linkedom stands in for the DOM (see dom.ts). Documents are built with the Yjs API
// in the shape the collaboration plugin writes: one Y.XmlText per paragraph, formatting as attributes on it.
import { beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { prepareServerDom } from '../dom';
import { UpdateGate } from '../gate';
import { baseForm, renderFragment } from '../review';
import type { CollabClaims } from '../token';

const mark = (attrs: Record<string, string>): [string, Record<string, string>] => {
  const sorted = Object.entries(attrs).sort(([a], [b]) => (a < b ? -1 : 1));
  return [`span ${JSON.stringify(sorted)}`, attrs];
};
const tracked = (kind: string, author: string, extra: Record<string, string> = {}) =>
  mark({ class: `rte-track-${kind}`, 'data-track-change': kind, 'data-track-author': author, contenteditable: 'false', ...extra });

beforeAll(async () => {
  await prepareServerDom();
});

const reviewer: CollabClaims = { sub: 'rita', name: 'Rita', role: 'reviewer', room: 'doc', exp: Math.floor(Date.now() / 1000) + 600 };

function paragraph(doc: Y.Doc, text: string): Y.XmlText {
  const p = new Y.XmlElement('p');
  const content = new Y.XmlText();
  p.insert(0, [content]);
  doc.getXmlFragment('editora-content').push([p]);
  content.insert(0, text);
  return content;
}

describe('server DOM (linkedom)', () => {
  it('is linkedom, not a browser DOM', () => {
    const root = renderFragment(new Y.Doc().getXmlFragment('editora-content'));
    expect(root.constructor.name).not.toBe('HTMLDivElement_jsdom');
    expect(typeof (globalThis as { document?: unknown }).document).toBe('object');
  });

  it('renders formatting and reads the document with suggestions rejected', () => {
    const doc = new Y.Doc();
    const text = paragraph(doc, 'The quick fox.');
    const [key, value] = tracked('insert', 'Rita');
    text.insert(4, 'red ', { [key]: value });
    expect(renderFragment(doc.getXmlFragment('editora-content')).querySelector('.rte-track-insert')?.textContent).toBe('red ');
    expect(baseForm(doc.getXmlFragment('editora-content'))).toBe('<p>"The quick fox."</p>');
  });

  it('puts back the earlier formatting of a rejected formatting suggestion', () => {
    const doc = new Y.Doc();
    const text = paragraph(doc, 'The quick fox.');
    const [key, value] = tracked('format', 'Rita', { 'data-track-before': 'quick', 'data-track-group': 'g1' });
    text.format(4, 5, { [key]: value, b: {} });
    const marker = renderFragment(doc.getXmlFragment('editora-content')).querySelector('.rte-track-format');
    expect(marker?.innerHTML).toBe('<b>quick</b>');
    expect(baseForm(doc.getXmlFragment('editora-content'))).toBe('<p>"The quick fox."</p>');
  });

  it('gates a reviewer the same way as in the browser', () => {
    const server = new Y.Doc();
    const gate = new UpdateGate(server);
    paragraph(server, 'The quick fox.');
    const client = new Y.Doc();
    Y.applyUpdate(client, Y.encodeStateAsUpdate(server));
    const text = (client.getXmlFragment('editora-content').get(0) as Y.XmlElement).get(0) as Y.XmlText;
    const sv = Y.encodeStateVector(client);
    const [key, value] = tracked('insert', 'Rita');
    text.insert(4, 'red ', { [key]: value });
    expect(gate.check(Y.encodeStateAsUpdate(client, sv), reviewer)).toEqual({ ok: true });
    const sv2 = Y.encodeStateVector(client);
    text.insert(0, 'Oh, ');
    expect(gate.check(Y.encodeStateAsUpdate(client, sv2), reviewer)).toMatchObject({ ok: false });
  });
});
