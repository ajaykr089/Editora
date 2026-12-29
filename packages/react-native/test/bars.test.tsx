// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditoraReviewBar, EditoraToolbar } from '../src/bars';
import { EditorController } from '../src/controller';
import { INITIAL_STATE, type EditorState, type ToPage } from '../src/protocol';
import { useEditora } from '../src/useEditora';
import { I18nManager, scroller, system } from './react-native';

function setup(state: Partial<EditorState> = {}, theme: 'light' | 'dark' = 'light') {
  const editor = new EditorController({ theme });
  const sent: ToPage[] = [];
  editor.attach({
    injectJavaScript: (script) => new Function('window', script)({ __editora: { receive: (message: ToPage) => sent.push(message) } }),
  });
  editor.receive({ type: 'ready' });
  editor.receive({ type: 'state', state: { ...INITIAL_STATE, ...state } });
  return { editor, sent };
}
const button = (name: string) => screen.queryByRole('button', { name }) as HTMLButtonElement | null;

afterEach(() => {
  cleanup();
  system.scheme = 'light';
});

describe('EditoraToolbar', () => {
  it('runs a command and shows what is on', () => {
    const { editor, sent } = setup({ bold: true });
    render(<EditoraToolbar editor={editor} />);
    expect(button('Bold')!.getAttribute('aria-pressed')).toBe('true');
    expect(button('Italic')!.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button('Italic')!);
    expect(sent).toEqual([{ type: 'command', name: 'italic' }]);
  });

  it('keeps the first button in place from right to left, when the button that hides the keyboard takes room', () => {
    const { editor } = setup();
    render(<EditoraToolbar editor={editor} />);
    const layout = (width: number) => scroller.props.onLayout({ nativeEvent: { layout: { width } } });
    const scroll = (x: number, width: number) => scroller.props.onScroll({ nativeEvent: { contentOffset: { x }, contentSize: { width: 900 }, layoutMeasurement: { width } } });
    scroller.sent.length = 0;
    scroller.props.onContentSizeChange(900);
    layout(400);
    layout(350);
    expect(scroller.sent).toEqual([]);
    I18nManager.isRTL = true;
    layout(400);
    layout(350);
    expect(scroller.sent.at(-1)).toEqual({ x: 550, animated: false });
    // Two buttons further on. What is reported for the room of before says nothing.
    scroll(450, 350);
    scroll(100, 400);
    layout(400);
    expect(scroller.sent.at(-1)).toEqual({ x: 400, animated: false });
    I18nManager.isRTL = false;
  });

  it('indents only in a list', () => {
    const { editor } = setup();
    render(<EditoraToolbar editor={editor} />);
    expect(button('Indent')!.disabled).toBe(true);
    act(() => editor.receive({ type: 'state', state: { ...INITIAL_STATE, bulletList: true } }));
    expect(button('Indent')!.disabled).toBe(false);
  });

  it('closes the keyboard, with a button that is there while it is open', () => {
    const { editor, sent } = setup();
    render(<EditoraToolbar editor={editor} />);
    expect(button('Hide keyboard')).toBeNull();
    act(() => editor.receive({ type: 'state', state: { ...INITIAL_STATE, focused: true } }));
    fireEvent.click(button('Hide keyboard')!);
    expect(sent).toEqual([{ type: 'blur' }]);
  });

  it('offers pictures only when the app can pick one', () => {
    const { editor } = setup();
    const pick = vi.fn();
    const { rerender } = render(<EditoraToolbar editor={editor} />);
    expect(button('Picture')).toBeNull();
    rerender(<EditoraToolbar editor={editor} onImagePress={pick} />);
    fireEvent.click(button('Picture')!);
    expect(pick).toHaveBeenCalledTimes(1);
  });

  it('sets, changes and removes a link', () => {
    const { editor, sent } = setup({ link: 'https://old.test' });
    render(<EditoraToolbar editor={editor} />);
    fireEvent.click(button('Link')!);
    const field = screen.getByLabelText('Link address') as HTMLInputElement;
    expect(field.value).toBe('https://old.test');
    fireEvent.change(field, { target: { value: ' https://new.test ' } });
    fireEvent.click(button('Done')!);
    expect(sent).toEqual([{ type: 'focus' }, { type: 'command', name: 'setLink', value: { url: 'https://new.test' } }]);
    fireEvent.click(button('Link')!);
    fireEvent.change(screen.getByLabelText('Link address'), { target: { value: '' } });
    fireEvent.keyDown(screen.getByLabelText('Link address'), { key: 'Enter' });
    expect(sent.at(-1)).toEqual({ type: 'command', name: 'removeLink' });
  });

  it('takes buttons of your own, translations and colours', () => {
    const { editor } = setup();
    const onPress = vi.fn();
    render(
      <EditoraToolbar
        editor={editor}
        items={['bold', { key: 'mention', label: 'Mention', onPress }]}
        labels={{ bold: 'Fett' }}
        colors={{ text: '#123456' }}
      />,
    );
    expect(screen.getAllByRole('button').map((item) => item.getAttribute('aria-label'))).toEqual(['Fett', 'Mention']);
    expect(button('Fett')!.querySelector('img')!.dataset.tint).toBe('#123456');
    fireEvent.click(button('Mention')!);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('follows the theme of the editor', () => {
    const { editor } = setup();
    render(<EditoraToolbar editor={editor} />);
    const tint = () => button('Bold')!.querySelector('img')!.dataset.tint;
    const light = tint();
    act(() => editor.configure({ theme: 'dark' }));
    expect(tint()).not.toBe(light);
  });
});

describe('EditoraReviewBar', () => {
  const change = { kind: 'insert', author: 'Priya', time: null, text: 'quickly', object: null } as const;

  it('shows nothing without changes, then how many there are', () => {
    const { editor } = setup();
    const { container } = render(<EditoraReviewBar editor={editor} labels={{ count: (n) => `${n} offen` }} />);
    expect(container.innerHTML).toBe('');
    act(() => editor.receive({ type: 'state', state: { ...INITIAL_STATE, changeCount: 2 } }));
    expect(container.textContent).toContain('2 offen');
    expect(button('Accept')).toBeNull();
  });

  it('accepts and rejects the change the caret is on, unless the user may not', () => {
    const { editor, sent } = setup({ changeCount: 1, change });
    const { container, rerender } = render(<EditoraReviewBar editor={editor} />);
    expect(container.textContent).toContain('PriyaAdded: quickly');
    act(() => editor.receive({ type: 'state', state: { ...INITIAL_STATE, changeCount: 1, change: { ...change, text: '', object: 'picture' } } }));
    expect(container.textContent).toContain('Added: Picture');
    fireEvent.click(button('Accept')!);
    fireEvent.click(button('Reject')!);
    expect(sent.map((message) => (message as { name: string }).name)).toEqual(['acceptChange', 'rejectChange']);
    rerender(<EditoraReviewBar editor={editor} canResolve={false} />);
    expect(button('Accept')).toBeNull();
  });
});

describe('useEditora', () => {
  it('follows the phone with theme="auto", and its options as they change', () => {
    const { result, rerender } = renderHook((props: { editable: boolean }) => useEditora({ theme: 'auto', ...props }), {
      initialProps: { editable: true },
    });
    const editor = result.current;
    expect(editor.getTheme()).toBe('light');
    system.scheme = 'dark';
    rerender({ editable: false });
    expect(result.current).toBe(editor);
    expect(editor.getTheme()).toBe('dark');
  });
});
