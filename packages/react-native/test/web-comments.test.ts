// @vitest-environment jsdom
// The web editor has to find its way in what the phone writes: a comment on several paragraphs is several highlights.
import { afterEach, expect, it } from 'vitest';
import { CommentsPlugin, getCommentThreads, setCommentThreads } from '../../plugins/comments/src/index';
import * as web from '../../plugins/comments/src/CommentsPlugin.native';

const part = (text: string, id = '') => `<span ${id}class="rte-comment-anchor" data-comment-id="c1" title="Commented text">${text}</span>`;
afterEach(() => document.body.replaceChildren());

it('opens, resolves and deletes a comment made on a phone', () => {
  document.body.innerHTML = `<div class="rte-editor" data-editora-editor><button data-command="addComment"></button><div class="rte-content" contenteditable="true"><p>One ${part('two', 'id="c1-a" ')}</p><p>${part('three')} four</p></div></div>`;
  const root = document.querySelector<HTMLElement>('.rte-editor')!;
  const content = root.querySelector<HTMLElement>('.rte-content')!;
  const plugin = CommentsPlugin();
  (window as any).__editoraCommandEditorRoot = root;
  setCommentThreads(root, [{ id: 'c1', anchorId: 'c1-a', quote: 'two three', author: { id: 'me', name: 'Ana' }, text: 'Hm', createdAt: '2026-12-20T09:30:00.000Z', resolved: false, replies: [] }]);
  expect(getCommentThreads(root)).toHaveLength(1);
  (window as any).__editoraCommandEditorRoot = root;
  web.resolveComment('c1', 'Bo');
  expect(content.querySelectorAll('.rte-comment-anchor-resolved')).toHaveLength(2);
  (window as any).__editoraCommandEditorRoot = root;
  web.deleteComment('c1');
  expect(content.innerHTML).toBe('<p>One two</p><p>three four</p>');
  plugin.destroy?.();
});
