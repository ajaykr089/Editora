import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { EditoraEditor } from '../index';

// onChange waits 100 ms after the last keystroke (performance.debounceInputMs). Text typed inside that wait was
// lost when the app saved, re-rendered or replaced the document before it was over.

if (!(globalThis as any).ResizeObserver) {
  (globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const plugins: any[] = [];
const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
const contentOf = (container: HTMLElement) => container.querySelector('.rte-content') as HTMLElement;

function type(content: HTMLElement, text: string) {
  (content.querySelector('p')!.firstChild as Text).appendData(text);
  act(() => {
    content.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: text, bubbles: true }));
  });
}

afterEach(() => cleanup());

describe('EditoraEditor and a change still waiting to be reported', () => {
  it('reports it when the editor loses focus, once', async () => {
    const onChange = vi.fn();
    const { container } = render(<EditoraEditor defaultValue="<p>Hi</p>" plugins={plugins} onChange={onChange} />);
    type(contentOf(container), '!');
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(contentOf(container));
    expect(onChange.mock.calls).toEqual([['<p>Hi!</p>']]);
    await wait(150);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Cmd+S', { key: 's', metaKey: true }],
    ['Ctrl+S', { key: 's', ctrlKey: true }],
    ['Escape', { key: 'Escape' }],
  ])('reports it before the app handles %s', (_name, init) => {
    let saved = '';
    function App() {
      const [html, setHtml] = useState('<p>Hi</p>');
      return (
        <div onKeyDown={() => { saved = latest; }}>
          <EditoraEditor value={html} plugins={plugins} onChange={(next) => { latest = next; setHtml(next); }} />
        </div>
      );
    }
    let latest = '';
    const { container } = render(<App />);
    type(contentOf(container), '!');
    fireEvent.keyDown(contentOf(container), init);
    expect(saved).toBe('<p>Hi!</p>');
  });

  it('keeps waiting while the user types', () => {
    const onChange = vi.fn();
    const { container } = render(<EditoraEditor defaultValue="<p>Hi</p>" plugins={plugins} onChange={onChange} />);
    type(contentOf(container), '!');
    fireEvent.keyDown(contentOf(container), { key: 'a' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('still reports it, to the newest onChange, when the app re-renders in between', async () => {
    const first = vi.fn();
    const second = vi.fn();
    const { container, rerender } = render(<EditoraEditor defaultValue="<p>Hi</p>" plugins={plugins} onChange={first} />);
    type(contentOf(container), '!');
    rerender(<EditoraEditor defaultValue="<p>Hi</p>" plugins={plugins} onChange={second} />);
    await wait(150);
    expect(first).not.toHaveBeenCalled();
    expect(second.mock.calls).toEqual([['<p>Hi!</p>']]);
  });

  it('drops it when the app has put other content in the editor', async () => {
    const onChange = vi.fn();
    const { container, rerender } = render(<EditoraEditor value="<p>One</p>" plugins={plugins} onChange={onChange} />);
    type(contentOf(container), '!');
    rerender(<EditoraEditor value="<p>Two</p>" plugins={plugins} onChange={onChange} />);
    expect(contentOf(container).innerHTML).toBe('<p>Two</p>');
    fireEvent.blur(contentOf(container));
    await wait(150);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not report into the next document when the editor is replaced by key', async () => {
    const onChange = vi.fn();
    const { container, rerender } = render(<EditoraEditor key="1" value="<p>One</p>" plugins={plugins} onChange={onChange} />);
    type(contentOf(container), '!');
    rerender(<EditoraEditor key="2" value="<p>Two</p>" plugins={plugins} onChange={onChange} />);
    await wait(150);
    expect(onChange).not.toHaveBeenCalled();
  });
});
