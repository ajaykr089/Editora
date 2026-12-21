import * as Y from 'yjs';
import { reconcileYFromDom } from '../../../plugins/collaboration/src/reconcile';
import { renderFragment } from '../review';
import type { CollabClaims } from '../token';

export const FRAGMENT = 'editora-content';

export const claims = (role: CollabClaims['role'], name: string, sub = name.toLowerCase()): CollabClaims => ({
  sub,
  name,
  role,
  room: 'doc',
  exp: Math.floor(Date.now() / 1000) + 3600
});

/** A client: its own Yjs doc, synced from `from`. */
export function client(from?: Y.Doc): Y.Doc {
  const doc = new Y.Doc();
  if (from) Y.applyUpdate(doc, Y.encodeStateAsUpdate(from));
  return doc;
}

/** Writes `html` into the client's document the way the editor does, and returns the update it produced. */
export function edit(doc: Y.Doc, html: string): Uint8Array {
  const root = document.createElement('div');
  root.innerHTML = renderFragment(doc.getXmlFragment(FRAGMENT)).innerHTML;
  root.innerHTML = html;
  const updates: Uint8Array[] = [];
  const listen = (update: Uint8Array) => updates.push(update);
  doc.on('update', listen);
  doc.transact(() => reconcileYFromDom(doc.getXmlFragment(FRAGMENT), root));
  doc.off('update', listen);
  return Y.mergeUpdates(updates);
}

export const html = (doc: Y.Doc): string => renderFragment(doc.getXmlFragment(FRAGMENT)).innerHTML;

const attrs = (author: string, time = '2026-12-21T10:00:00.000Z') =>
  `contenteditable="false" data-track-author="${author}" data-track-time="${time}"`;
export const ins = (author: string, text: string, time?: string) =>
  `<span class="rte-track-insert" data-track-change="insert" ${attrs(author, time)}>${text}</span>`;
export const del = (author: string, text: string, time?: string) =>
  `<span class="rte-track-delete" data-track-change="delete" ${attrs(author, time)}>${text}</span>`;
