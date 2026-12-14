import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CommentsPlugin, getCommentThreads, setCommentThreads, shareCommentThreads } from '../index';
import type { CommentThread } from '../index';

// Two people editing together: two editors, each with its own Y.Doc, kept in step the way a provider would. The
// collaboration plugin shares the document's HTML (and with it the highlights); here that is copied by hand.

const HTML = '<p>Alpha beta gamma delta</p><p>Epsilon zeta eta</p>';
// The comments plugin looks at the document 150 ms after it changes.
const settle = () => new Promise((resolve) => setTimeout(resolve, 220));

let plugins: Array<ReturnType<typeof CommentsPlugin>> = [];
let stops: Array<() => void> = [];

function editor(html = HTML): HTMLElement {
  const root = document.createElement('div');
  root.className = 'rte-editor';
  root.innerHTML = `<div class="rte-toolbar"><button data-command="addComment"></button></div><div class="rte-content" contenteditable="true">${html}</div>`;
  document.body.appendChild(root);
  return root;
}
const contentOf = (root: HTMLElement) => root.querySelector('.rte-content') as HTMLElement;
const ctx = (root: HTMLElement) => {
  (window as unknown as Record<string, unknown>).__editoraCommandEditorRoot = root;
  return { editorElement: root, contentElement: contentOf(root) } as never;
};
const cards = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>('.rte-comment-item'));
const texts = (root: HTMLElement) => getCommentThreads(root).map((t) => [t.text, ...t.replies.map((r) => r.text)]);

function select(root: HTMLElement, text: string): void {
  const walker = document.createTreeWalker(contentOf(root), NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.textContent!.indexOf(text);
    if (at === -1) continue;
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + text.length);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    return;
  }
  throw new Error(text);
}
function type(field: HTMLTextAreaElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
function post(root: HTMLElement, plugin: ReturnType<typeof CommentsPlugin>, text: string, selected?: string): void {
  if (selected) select(root, selected);
  plugin.commands?.addComment?.(undefined, ctx(root));
  type(root.querySelector('.new-comment-textarea')!, text);
  (root.querySelector('.rte-comment-composer') as HTMLFormElement).requestSubmit();
}
function reply(root: HTMLElement, text: string): void {
  const field = cards(root)[0].querySelector<HTMLTextAreaElement>('.rte-comment-reply-textarea')!;
  type(field, text);
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
}

/** Two people, each with an editor, a Y.Doc and the comments panel open. */
function pair() {
  const docA = new Y.Doc();
  const docB = new Y.Doc();
  // A provider in miniature: updates cross while connected, and wait for the connection when it is down.
  const net = { connected: true, forA: [] as Uint8Array[], forB: [] as Uint8Array[] };
  docA.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin === 'net') return;
    if (net.connected) Y.applyUpdate(docB, update, 'net');
    else net.forB.push(update);
  });
  docB.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin === 'net') return;
    if (net.connected) Y.applyUpdate(docA, update, 'net');
    else net.forA.push(update);
  });
  const reconnect = () => {
    net.connected = true;
    net.forB.splice(0).forEach((update) => Y.applyUpdate(docB, update, 'net'));
    net.forA.splice(0).forEach((update) => Y.applyUpdate(docA, update, 'net'));
  };
  const a = editor();
  const b = editor();
  const pluginA = CommentsPlugin({ currentUser: { id: 'ada', name: 'Ada' } });
  const pluginB = CommentsPlugin({ currentUser: { id: 'bo', name: 'Bo' } });
  plugins.push(pluginA, pluginB);
  pluginA.commands?.toggleComments?.(undefined, ctx(a));
  pluginB.commands?.toggleComments?.(undefined, ctx(b));
  stops.push(shareCommentThreads(a, docA), shareCommentThreads(b, docB));
  /** What the collaboration plugin does: the document's HTML travels too. */
  const syncHtml = (from: HTMLElement, to: HTMLElement) => {
    contentOf(to).innerHTML = contentOf(from).innerHTML;
  };
  return { a, b, pluginA, pluginB, docA, docB, syncHtml, net, reconnect };
}

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  stops.forEach((stop) => stop());
  stops = [];
  plugins.forEach((plugin) => plugin.destroy?.());
  plugins = [];
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = '';
  document.getElementById('rte-comments-orphans')?.remove();
});

describe('shareCommentThreads', () => {
  it('shows a comment made in one editor in the other, once its highlight is there', async () => {
    const { a, b, pluginA, syncHtml } = pair();
    post(a, pluginA, 'Rephrase this', 'beta');
    syncHtml(a, b);
    await settle();
    expect(texts(b)).toEqual([['Rephrase this']]);
    expect(getCommentThreads(b)[0].author).toEqual({ id: 'ada', name: 'Ada' });
    expect(cards(b)).toHaveLength(1);
  });

  it('shares replies, edits and Resolve both ways', async () => {
    const { a, b, pluginA, syncHtml } = pair();
    post(a, pluginA, 'Rephrase this', 'beta');
    syncHtml(a, b);
    await settle();
    reply(b, 'Agreed');
    expect(texts(a)).toEqual([['Rephrase this', 'Agreed']]);
    (cards(a)[0].querySelector('[data-action="resolve"]') as HTMLButtonElement).click();
    expect(getCommentThreads(b)[0].resolved).toBe(true);
    expect(getCommentThreads(b)[0].resolvedBy).toEqual({ id: 'ada', name: 'Ada' });
  });

  it('keeps both replies when two people reply to the same thread at the same time', async () => {
    const { a, b, pluginA, syncHtml, net, reconnect } = pair();
    post(a, pluginA, 'Rephrase this', 'beta');
    syncHtml(a, b);
    await settle();
    // Offline for a moment: each replies before hearing from the other.
    net.connected = false;
    reply(a, 'From Ada');
    reply(b, 'From Bo');
    reconnect();
    const replies = (root: HTMLElement) => getCommentThreads(root)[0].replies.map((r) => r.text).sort();
    expect(replies(a)).toEqual(['From Ada', 'From Bo']);
    expect(replies(b)).toEqual(['From Ada', 'From Bo']);
  });

  it('removes a thread everywhere when it is deleted', async () => {
    const { a, b, pluginA, syncHtml } = pair();
    post(a, pluginA, 'Rephrase this', 'beta');
    syncHtml(a, b);
    await settle();
    const card = cards(a)[0];
    card.querySelector<HTMLButtonElement>('[data-action="more"]')!.click();
    card.querySelector<HTMLButtonElement>('.rte-comment-menu-item[data-action="delete"]')!.click();
    expect(getCommentThreads(a)).toEqual([]);
    expect(getCommentThreads(b)).toEqual([]);

    // The panel's Undo puts it back, for everyone.
    a.querySelector<HTMLButtonElement>('.rte-comments-toast-action')!.click();
    syncHtml(a, b);
    await settle();
    expect(texts(a)).toEqual([['Rephrase this']]);
    expect(texts(b)).toEqual([['Rephrase this']]);
    expect(cards(b)).toHaveLength(1);
  });

  it('keeps a thread in the shared document when only its text was deleted, so an Undo brings it back for everyone', async () => {
    const { a, b, pluginA, docB, syncHtml } = pair();
    post(a, pluginA, 'Rephrase this', 'beta');
    syncHtml(a, b);
    await settle();
    const before = contentOf(b).innerHTML;
    // Bo deletes the paragraph with the highlight in it.
    contentOf(b).firstElementChild!.remove();
    await settle();
    expect(cards(b)).toHaveLength(0); // no card while its text is gone
    expect(Array.from(docB.getMap('editora-comments').keys()).some((key) => key.startsWith('t/'))).toBe(true);
    expect(texts(a)).toEqual([['Rephrase this']]);
    contentOf(b).innerHTML = before; // Undo
    await settle();
    expect(cards(b)).toHaveLength(1);
    expect(texts(b)).toEqual([['Rephrase this']]);
  });

  it('starts from what the document has, and adds the threads only this editor has', () => {
    const doc = new Y.Doc();
    const thread = (id: string, text: string): CommentThread => ({
      id,
      author: { name: 'Ada' },
      text,
      createdAt: '2026-12-14T10:00:00.000Z',
      resolved: false,
      replies: [],
    });
    doc.getMap('editora-comments').set('t/n1', { ...thread('n1', 'from the document'), replies: undefined });
    const root = editor();
    plugins.push(CommentsPlugin());
    setCommentThreads(root, [thread('n1', 'stale local copy'), thread('n2', 'only here')]);
    stops.push(shareCommentThreads(root, doc));
    expect(texts(root).sort()).toEqual([['from the document'], ['only here']]);
    expect(Array.from(doc.getMap('editora-comments').keys()).sort()).toEqual(['t/n1', 't/n2']);
  });

  it('ignores what it cannot use from the document, and stops when asked', () => {
    const doc = new Y.Doc();
    const root = editor();
    plugins.push(CommentsPlugin());
    const stop = shareCommentThreads(root, doc);
    const map = doc.getMap('editora-comments');
    map.set('t/bad id"]', { text: 'x' });
    map.set('t/x1', 'not an object');
    map.set('unrelated', 1);
    expect(getCommentThreads(root)).toEqual([]);
    stop();
    map.set('t/n9', { id: 'n9', author: { name: 'Ada' }, text: 'late', createdAt: '2026-12-14T10:00:00.000Z', resolved: false });
    expect(getCommentThreads(root)).toEqual([]);
  });
});
