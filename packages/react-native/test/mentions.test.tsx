// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditoraReviewBar, EditoraToolbar } from '../src/bars';
import { EditorController } from '../src/controller';
import { filterMentions, type MentionItem, type MentionOptions } from '../src/mentions';
import { INITIAL_STATE, type MentionQuery, type ToPage } from '../src/protocol';
import { useEditora } from '../src/useEditora';
import { system } from './react-native';

const PEOPLE: MentionItem[] = [
  { id: 'u1', label: 'Priya Sharma', meta: 'Design' },
  { id: 'u2', label: 'José Ortega' },
  { id: 'u3', label: 'Maria-Prisca Lund', image: 'https://a.test/m.png' },
];

function setup(mentions?: MentionOptions) {
  const editor = new EditorController();
  const sent: ToPage[] = [];
  editor.attach({
    injectJavaScript: (script) => new Function('window', script)({ __editora: { receive: (message: ToPage) => sent.push(message) } }),
  });
  editor.receive({ type: 'ready' });
  editor.setMentions(mentions);
  sent.length = 0;
  const type = (mention: MentionQuery | string | null) =>
    act(() => {
      editor.receive({ type: 'state', state: { ...INITIAL_STATE, focused: true, mention: typeof mention === 'string' ? { trigger: '@', query: mention } : mention } });
    });
  return { editor, sent, type };
}
const labels = () => screen.getAllByRole('button').map((item) => item.getAttribute('aria-label')!);
const suggested = () => labels().slice(0, labels().indexOf('Close suggestions'));
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  system.announced = [];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('filterMentions', () => {
  it('finds by the beginning of any word first, without accents or capitals, and by the second line', () => {
    const find = (query: string) => filterMentions(PEOPLE, query).map(({ id }) => id);
    expect(find('')).toEqual(['u1', 'u2', 'u3']);
    expect(find('pri')).toEqual(['u1', 'u3']);
    expect(find('JOSE')).toEqual(['u2']);
    expect(find('priya sh')).toEqual(['u1']);
    expect(find('ha')).toEqual(['u1']);
    expect(find('des')).toEqual(['u1']);
    expect(find('zz')).toEqual([]);
  });
});

describe('mentions', () => {
  it('tells the page what begins one, once', () => {
    const { result, rerender } = renderHook(({ triggers }) => useEditora({ mentions: { items: PEOPLE, triggers } }), { initialProps: { triggers: ['@'] } });
    const sent: ToPage[] = [];
    result.current.attach({ injectJavaScript: (script) => new Function('window', script)({ __editora: { receive: (message: ToPage) => sent.push(message) } }) });
    result.current.receive({ type: 'loaded' });
    result.current.receive({ type: 'ready' });
    expect(sent).toEqual([expect.objectContaining({ type: 'init', config: expect.objectContaining({ mentionTriggers: '@' }) })]);
    rerender({ triggers: ['@'] });
    expect(sent).toHaveLength(1);
    rerender({ triggers: ['@', '#'] });
    expect(sent.at(-1)).toEqual({ type: 'configure', options: { mentionTriggers: '@#' } });
  });

  it('has a button only when there are mentions, which begins one', () => {
    const { editor, sent } = setup();
    const { unmount } = render(<EditoraToolbar editor={editor} />);
    expect(labels()).not.toContain('Mention');
    act(() => editor.setMentions({ items: PEOPLE }));
    fireEvent.click(screen.getByRole('button', { name: 'Mention' }));
    expect(sent.slice(1)).toEqual([{ type: 'focus' }, { type: 'command', name: 'startMention' }]);
    unmount();
  });

  it('shows who it may be, and puts in the one that is tapped, once', () => {
    const { editor, sent, type } = setup({ items: PEOPLE });
    render(<EditoraToolbar editor={editor} />);
    type('');
    expect(suggested()).toEqual(['Priya Sharma, Design', 'José Ortega', 'Maria-Prisca Lund']);
    expect(screen.getByText('PS')).toBeTruthy();
    type('pri');
    expect(suggested()).toEqual(['Priya Sharma, Design', 'Maria-Prisca Lund']);
    expect(system.announced).toEqual(['3 suggestions', '2 suggestions']);
    act(() => {
      editor.chooseMention(PEOPLE[0]);
      editor.chooseMention(PEOPLE[0]);
    });
    expect(sent).toEqual([{ type: 'command', name: 'insertMention', value: { id: 'u1', label: 'Priya Sharma', trigger: '@' } }]);
    // The page has yet to say that it is done.
    type('priy');
    expect(labels()).not.toContain('Close suggestions');
    type(null);
    type('jo');
    expect(suggested()).toEqual(['José Ortega']);
  });

  it('stays closed for the same one, and out of the way of a sentence', () => {
    const { editor, type } = setup({ items: PEOPLE });
    render(<EditoraToolbar editor={editor} />);
    type('p');
    fireEvent.click(screen.getByRole('button', { name: 'Close suggestions' }));
    type('pr');
    expect(labels()).not.toContain('Close suggestions');
    type(null);
    type('zz');
    expect(screen.getByText('No one found')).toBeTruthy();
    type('zz wrote');
    expect(screen.queryByText('No one found')).toBeNull();
    type('priya s');
    expect(suggested()).toEqual(['Priya Sharma, Design']);
    act(() => editor.stop());
    expect(labels()).not.toContain('Close suggestions');
  });

  it('gets the room of the review bar while it is open', () => {
    const { editor } = setup({ items: PEOPLE });
    act(() => editor.receive({ type: 'state', state: { ...INITIAL_STATE, focused: true, changeCount: 2 } }));
    render(<EditoraReviewBar editor={editor} />);
    expect(labels()).toContain('Next change');
    act(() => editor.receive({ type: 'state', state: { ...INITIAL_STATE, focused: true, changeCount: 2, mention: { trigger: '@', query: '' } } }));
    expect(screen.queryAllByRole('button')).toEqual([]);
    act(() => editor.closeMentions());
    expect(labels()).toContain('Next change');
  });

  it('asks the server when the user stops typing, and leaves out an answer that comes too late', async () => {
    const answers: Record<string, (items: MentionItem[]) => void> = {};
    const signals: Record<string, AbortSignal> = {};
    const search = vi.fn((query: string, { signal }: { trigger: string; signal: AbortSignal }) => {
      signals[query] = signal;
      return new Promise<MentionItem[]>((resolve) => (answers[query] = resolve));
    });
    const { editor, type } = setup({ search });
    render(<EditoraToolbar editor={editor} />);
    type('');
    await wait(0);
    expect(screen.getByText('Searching…')).toBeTruthy();
    type('p');
    await wait(50);
    type('pr');
    await wait(200);
    expect(search.mock.calls.map(([query]) => query)).toEqual(['', 'pr']);
    expect(signals[''].aborted).toBe(true);
    answers.pr([PEOPLE[0]]);
    await wait(0);
    answers['']([PEOPLE[1]]);
    await wait(0);
    expect(suggested()).toEqual(['Priya Sharma, Design']);
    // Those found last stay while it asks again: no empty list between two letters.
    type('pri');
    expect(suggested()).toEqual(['Priya Sharma, Design']);
  });

  it('says that the search failed, and tries again', async () => {
    const search = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue([PEOPLE[1]]);
    const { editor, type } = setup({ search });
    const onError = vi.fn();
    editor.callbacks = { onError };
    render(<EditoraToolbar editor={editor} labels={{ searchFailed: 'Geht nicht' }} />);
    type('j');
    await wait(200);
    expect(screen.getByText('Geht nicht')).toBeTruthy();
    expect(onError).toHaveBeenCalledWith('offline');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait(200);
    expect(suggested()).toEqual(['José Ortega']);
  });

  it('takes rows of your own and a limit, and says which one was tapped', () => {
    const onPress = vi.fn();
    const { editor, type } = setup({ items: PEOPLE, limit: 2, onPress });
    render(<EditoraToolbar editor={editor} renderMention={(item) => <b>{`* ${item.label}`}</b>} />);
    type('');
    expect(suggested()).toHaveLength(2);
    expect(screen.getByText('* José Ortega')).toBeTruthy();
    editor.receive({ type: 'mention', id: 'u9', text: '@Ana' });
    expect(onPress).toHaveBeenCalledWith({ id: 'u9', text: '@Ana' });
  });
});
