// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeThreads } from '../../plugins/comments/src/types';
import { EditoraReviewBar, EditoraToolbar } from '../src/bars';
import { toThreads, type CommentOptions, type CommentThread } from '../src/comments';
import { EditorController } from '../src/controller';
import { INITIAL_STATE, type CommentMark, type EditorState, type ToPage } from '../src/protocol';
import { Keyboard, system } from './react-native';

const TIME = '2026-12-20T09:30:00.000Z';
const thread = (id: string, more: Partial<CommentThread> = {}): CommentThread => ({
  id, anchorId: `${id}-anchor`, quote: `text ${id}`, author: { id: 'u1', name: 'Priya Sharma' }, text: `about ${id}`, createdAt: TIME, resolved: false, replies: [], ...more,
});

function setup(options: CommentOptions = {}, start = true) {
  const editor = new EditorController();
  const sent: ToPage[] = [];
  const onChange = vi.fn();
  editor.attach({
    injectJavaScript: (script) => new Function('window', script)({ __editora: { receive: (message: ToPage) => sent.push(message) } }),
  });
  editor.setComments({ currentUser: { id: 'me', name: 'Ana' }, onChange, ...options });
  const receive = (message: Parameters<typeof editor.receive>[0]) => act(() => editor.receive(message));
  if (start) receive({ type: 'ready' });
  const last = <T extends ToPage['type']>(type: T) => sent.filter((message) => message.type === type).pop() as Extract<ToPage, { type: T }> | undefined;
  /** The page has taken in what it was told, and says what the document holds. */
  const report = (...marks: Array<string | CommentMark>) =>
    receive({ type: 'comments', document: 0, seq: last('comments')!.seq, marks: marks.map((mark) => (typeof mark === 'string' ? { id: mark, resolved: false } : mark)) });
  const state = (more: Partial<EditorState>) => receive({ type: 'state', state: { ...INITIAL_STATE, ...more } });
  return { editor, sent, onChange, receive, last, report, state, ids: () => editor.comments.getVisible().map(({ id }) => id) };
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const write = (name: string, value: string) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
const has = (text: string | RegExp) => screen.queryAllByText(text).length > 0;

afterEach(cleanup);

describe('toThreads', () => {
  it('takes in what the web editor does, and leaves out the same', () => {
    const input = [
      thread('a', { replies: [{ id: 'r', author: { name: 'Bo' }, text: ' hi ', createdAt: TIME, editedAt: TIME }] }),
      thread('b', { resolved: true, resolvedAt: TIME, resolvedBy: { name: 'Bo' } }),
      { id: 'c', author: 'Cy', text: 'plain name', createdAt: TIME, replies: [{ text: 'no id', createdAt: TIME }, { text: ' ' }, null, { id: 'c-reply-1', text: 'same id', createdAt: TIME }] },
      { id: 'd', author: { id: 7, name: 'Di', avatar: 'javascript:alert(1)' }, text: 'x', createdAt: TIME, anchorId: 'a"b' },
      thread('a'), { id: 'bad id"', text: 'x' }, { id: 'e', text: '  ' }, null, 'x', 5,
    ];
    expect(toThreads(input)).toEqual(normalizeThreads(input));
    expect(toThreads(input)).toHaveLength(4);
    expect(toThreads(undefined)).toEqual([]);
  });
});

describe('comments', () => {
  it('tells the page what there is when it starts, and shows them in the order of the text', () => {
    const { last, report, ids, onChange } = setup({ initialThreads: [thread('n', { anchorId: undefined }), thread('a'), thread('b', { resolved: true }), thread('gone')] });
    expect(last('comments')).toMatchObject({ record: false, known: [{ id: 'a' }, { id: 'b' }, { id: 'gone' }], set: [{ id: 'a', resolved: false }, { id: 'b', resolved: true }, { id: 'gone' }] });
    report({ id: 'b', resolved: true }, 'a');
    expect(ids()).toEqual(['b', 'a', 'n']);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('writes one on the selected text', () => {
    const { editor, last, receive, onChange, report } = setup();
    render(<EditoraToolbar editor={editor} />);
    press('Comment');
    expect(last('startComment')).toBeTruthy();
    receive({ type: 'commentStarted', quote: 'quick fox' });
    expect(has('quick fox')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Bold' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Post comment' }) as HTMLButtonElement).disabled).toBe(true);
    write('Write a comment', ' Which one? ');
    press('Post comment');
    press('Post comment');
    const { id, anchorId } = last('addComment')!;
    expect(onChange).not.toHaveBeenCalled();
    receive({ type: 'commentAdded', id, placed: true });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ id, anchorId, quote: 'quick fox', text: 'Which one?', author: { id: 'me', name: 'Ana' }, resolved: false, replies: [] })], { reason: 'create', threadId: id });
    expect(screen.queryByRole('button', { name: 'Bold' })).toBeTruthy();
    report(id);
    expect(editor.comments.getVisible()).toHaveLength(1);
  });

  it('comments on a picture, and says what the comment is on', () => {
    const { editor, last, receive, onChange, report, state } = setup();
    render(<EditoraToolbar editor={editor} />);
    const media = { kind: 'video', id: null, status: 'ready', progress: 1, url: 'https://e.test/a.mp4', name: '', bytes: null, description: '', caption: '', align: 'left', size: 'full', canMoveUp: false, canMoveDown: false, replaces: false } as const;
    state({ media });
    press('Comment');
    receive({ type: 'commentStarted', quote: '', object: 'video' });
    expect([has('Video'), has('New comment')]).toEqual([true, true]);
    write('Write a comment', 'Too long');
    press('Post comment');
    const { id } = last('addComment')!;
    receive({ type: 'commentAdded', id, placed: true });
    expect(onChange.mock.lastCall![0][0].quote).toBeUndefined();
    receive({ type: 'comments', document: 0, seq: last('comments')!.seq, marks: [{ id, resolved: false, object: 'video' }] });
    state({ media, comment: id });
    expect(screen.getByRole('button', { name: 'Comment' }).getAttribute('aria-pressed')).toBe('true');
    receive({ type: 'commentPressed', id });
    expect([has('Video'), has('About the whole document')]).toEqual([true, false]);
    act(() => editor.comments.close());
    // On a file, its name.
    receive({ type: 'commentStarted', quote: 'r.pdf', object: 'file' });
    expect(has('File: r.pdf')).toBe(true);
    void report;
  });

  it('closes the keyboard after a comment on a picture: there is nowhere to write', () => {
    const { editor, state } = setup({ initialThreads: [thread('a')] });
    const dismiss = vi.spyOn(Keyboard, 'dismiss');
    render(<EditoraToolbar editor={editor} />);
    const about = (more: Partial<EditorState>) => {
      state({ editable: true, focused: true, ...more });
      act(() => editor.comments.open('a'));
      dismiss.mockClear();
      act(() => editor.comments.close());
      return dismiss.mock.calls.length;
    };
    expect(about({})).toBe(0);
    expect(about({ media: { kind: 'audio' } as EditorState['media'] })).toBe(1);
    expect(about({ editable: false })).toBe(1);
    dismiss.mockRestore();
  });

  it('keeps what was written when the text is gone', () => {
    const { editor, last, receive, onChange } = setup();
    receive({ type: 'commentStarted', quote: 'fox' });
    act(() => editor.comments.post('Still true'));
    receive({ type: 'commentAdded', id: last('addComment')!.id, placed: false });
    const [saved] = onChange.mock.calls[0][0];
    expect(saved).toMatchObject({ quote: 'fox', text: 'Still true' });
    expect(saved.anchorId).toBeUndefined();
  });

  it('replies, edits, resolves, reopens and deletes', () => {
    const { editor, last, report, onChange } = setup({ initialThreads: [thread('a', { author: { id: 'me', name: 'Ana' } })] });
    report('a');
    render(<EditoraToolbar editor={editor} />);
    act(() => editor.comments.open('a'));
    expect(last('showComment')!.id).toBe('a');
    expect(last('blur')).toBeUndefined();
    write('Reply', 'Yes');
    press('Send reply');
    expect(onChange.mock.lastCall).toEqual([[expect.objectContaining({ replies: [expect.objectContaining({ text: 'Yes' })] })], { reason: 'reply', threadId: 'a' }]);
    press('Edit: Yes');
    write('Edit', 'Yes, all');
    press('Save');
    expect(onChange.mock.lastCall![0][0].replies[0]).toMatchObject({ text: 'Yes, all', editedAt: expect.any(String) });
    expect(has('Yes, all')).toBe(true);
    press('Delete: Yes, all');
    expect(system.asked).toEqual(['light']);
    act(() => editor.configure({ theme: 'dark' }));
    expect(screen.getByRole('textbox')).toHaveProperty('dataset.keyboard', 'dark');
    expect(onChange.mock.lastCall![0][0].replies).toEqual([]);
    press('Resolve');
    expect(last('comments')).toMatchObject({ record: true, set: [{ id: 'a', resolved: true }] });
    expect(onChange.mock.lastCall![0][0]).toMatchObject({ resolved: true, resolvedBy: { name: 'Ana' } });
    expect(screen.queryByRole('textbox')).toBeNull();
    press('Reopen');
    expect(onChange.mock.lastCall![0][0].resolvedBy).toBeUndefined();
    press('Delete comment');
    expect(last('comments')).toMatchObject({ record: true, set: [{ id: 'a', removed: true }] });
    expect(onChange.mock.lastCall).toEqual([[], { reason: 'delete', threadId: 'a' }]);
    expect(has(/No open comments/)).toBe(true);
  });

  it('follows Undo: a deleted one comes back, a resolved one is open again', () => {
    const { editor, report, onChange, ids } = setup({ initialThreads: [thread('a'), thread('b')] });
    report('a', 'b');
    act(() => editor.comments.delete('a'));
    report('b');
    expect(ids()).toEqual(['b']);
    report('a', 'b');
    expect(ids()).toEqual(['a', 'b']);
    expect(onChange.mock.lastCall![1]).toEqual({ reason: 'document', threadId: 'a' });
    act(() => editor.comments.resolve('b'));
    report('a', { id: 'b', resolved: true });
    const calls = onChange.mock.calls.length;
    report('a', 'b');
    expect(onChange).toHaveBeenCalledTimes(calls + 1);
    expect(editor.comments.getAll()[1]).toMatchObject({ resolved: false });
    expect(editor.comments.getAll()[1].resolvedBy).toBeUndefined();
  });

  it('does not believe a report from before its last change', () => {
    const { editor, receive, last, report, onChange } = setup({ initialThreads: [thread('a')] });
    report('a');
    const { seq } = last('comments')!;
    act(() => editor.comments.resolve('a'));
    receive({ type: 'comments', document: 0, seq, marks: [{ id: 'a', resolved: false }] });
    expect(editor.comments.getAll()[0].resolved).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('keeps for saving a comment whose text was deleted, and does not show it', () => {
    const { editor, report, ids } = setup({ initialThreads: [thread('a')] });
    report('a');
    act(() => editor.comments.open('a'));
    report();
    expect(ids()).toEqual([]);
    expect(editor.comments.getAll()).toHaveLength(1);
    expect(editor.comments.getPanel()).toEqual({ view: 'list' });
  });

  it('gives another document its own comments', () => {
    const { editor, last, report, receive, ids, onChange } = setup({ initialThreads: [thread('a')] });
    report('a');
    act(() => editor.comments.open('a'));
    act(() => editor.setHTML('<p>x</p>', { comments: [thread('z')] }));
    expect(editor.comments.getPanel()).toBeNull();
    expect(last('comments')!.known).toEqual([{ id: 'z', anchorId: 'z-anchor' }]);
    receive({ type: 'comments', document: 0, seq: last('comments')!.seq, marks: [] });
    expect(ids()).toEqual(['z']);
    act(() => editor.setHTML('<p>y</p>'));
    expect(editor.comments.getAll()).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('takes in what others do meanwhile, without calling onChange', () => {
    const { editor, last, onChange, ids } = setup({ initialThreads: [thread('n', { anchorId: undefined })] });
    act(() => editor.comments.upsert(thread('m', { anchorId: undefined, text: 'new' })));
    act(() => editor.comments.upsert(thread('n', { anchorId: undefined, text: 'changed' })));
    expect(editor.comments.getAll().map(({ text }) => text)).toEqual(['changed', 'new']);
    act(() => editor.comments.remove('n'));
    expect(ids()).toEqual(['m']);
    expect(last('comments')!.record).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('starts the page again after the system ended it', () => {
    const { editor, receive, last } = setup({ initialThreads: [thread('a')] });
    receive({ type: 'commentStarted', quote: 'fox' });
    editor.comments.setDraft('Half a');
    editor.stop();
    receive({ type: 'loaded' });
    receive({ type: 'ready' });
    expect(last('comments')!.set).toHaveLength(1);
    expect(editor.comments.getPanel()).toBeNull();
    expect(editor.comments.getDraft()).toBe('Half a');
  });

  it('lets people change what they wrote themselves, or as the app says, and nothing when it is read only', () => {
    const own = thread('a', { author: { id: 'me', name: 'Ana' } });
    const { editor, report } = setup({ initialThreads: [own, thread('b')] });
    report('a', 'b');
    const { comments } = editor;
    expect([comments.canModify(own.author), comments.canModify({ id: 'u1', name: 'x' }), comments.canModify({ name: 'x' })]).toEqual([true, false, true]);
    render(<EditoraToolbar editor={editor} />);
    act(() => comments.open('b'));
    expect(screen.queryByRole('button', { name: 'Delete comment' })).toBeNull();
    act(() => editor.setComments({ readOnly: true }));
    act(() => comments.open('a'));
    for (const name of ['Delete comment', 'Resolve', 'Send reply']) expect(screen.queryByRole('button', { name })).toBeNull();
    comments.resolve('a');
    expect(comments.getAll()[0].resolved).toBe(false);
  });

  it('shows the comment at the caret, and opens it', () => {
    const { editor, last, report, state } = setup({ initialThreads: [thread('a')] });
    report('a');
    render(<><EditoraReviewBar editor={editor} /><EditoraToolbar editor={editor} /></>);
    state({ focused: true, comment: 'a', changeCount: 2 });
    expect(screen.getByRole('button', { name: 'Next change' })).toBeTruthy();
    press(/^Open comment: Priya Sharma/);
    expect(last('blur')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Next change' })).toBeNull();
    expect(system.back!()).toBe(true);
    expect(editor.comments.getPanel()).toBeNull();
    expect(last('focus')).toBeTruthy();
  });

  it('adds a note about the whole document', () => {
    const { editor, onChange } = setup();
    render(<EditoraToolbar editor={editor} />);
    act(() => editor.comments.open());
    press('New note');
    write('Write a comment', 'Looks good');
    press('Post comment');
    expect(onChange.mock.lastCall![0][0]).toMatchObject({ text: 'Looks good' });
    expect(onChange.mock.lastCall![0][0].quote).toBeUndefined();
  });

  it('keeps a reply that was not sent', () => {
    const { editor, report } = setup({ initialThreads: [thread('a')] });
    report('a');
    render(<EditoraToolbar editor={editor} />);
    act(() => editor.comments.open('a'));
    write('Reply', 'Half');
    press('Close comments');
    act(() => editor.comments.open('a'));
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Half');
  });

  it('has no button without comments', () => {
    render(<EditoraToolbar editor={new EditorController()} />);
    expect(screen.queryByRole('button', { name: 'Comment' })).toBeNull();
  });
});

describe('changed by two at the same moment', () => {
  const shared = () => {
    const all = setup();
    const share = vi.spyOn(all.editor.collaboration, 'shareThreads');
    act(() => all.editor.comments.received({ first: true, set: [thread('a'), thread('n', { anchorId: undefined })], removed: [] }));
    all.report('a');
    share.mockClear();
    return { ...all, share };
  };

  it('says what the user started from, so that nothing of the others is lost', () => {
    const { editor, share } = shared();
    act(() => editor.comments.reply('a', 'Mine'));
    const [set, removed, before] = share.mock.lastCall as [CommentThread[], string[], CommentThread[]];
    expect([set[0].replies.map(({ text }) => text), removed, before[0].replies]).toEqual([['Mine'], [], []]);
  });

  it.each(['a', 'n'])('leaves %s deleted when a change to it arrives late', (id) => {
    const { editor, share } = shared();
    act(() => editor.comments.delete(id));
    share.mockClear();
    act(() => editor.comments.received({ first: false, set: [thread(id, { text: 'late', anchorId: id === 'a' ? 'a-anchor' : undefined })], removed: [] }));
    expect(editor.comments.getAll().map((one) => one.id)).not.toContain(id);
    expect(share).toHaveBeenCalledWith([], [id], undefined);
  });

  it('brings it back for the others with Undo', () => {
    const { editor, share, report } = shared();
    act(() => editor.comments.delete('a'));
    act(() => editor.comments.received({ first: false, set: [thread('a')], removed: [] }));
    report();
    share.mockClear();
    report('a');
    expect((share.mock.lastCall![0] as CommentThread[]).map(({ id }) => id)).toEqual(['a']);
  });
});
