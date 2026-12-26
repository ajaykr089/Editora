import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { EditoraEditor } from '../index';

// While a word is composed with an input method (Japanese, for one) the browser keeps hold of the text it is writing.
// Sanitizing rewrote the content after each step, and the browser then put the next step beside the last one: "ににほ".

if (!(globalThis as any).ResizeObserver) {
  (globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

afterEach(cleanup);

/** onChange waits 100 ms after the last keystroke. */
const wait = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

async function mount() {
  const onChange = vi.fn();
  const { container } = render(<EditoraEditor defaultValue="<p>Hi</p>" plugins={[]} onChange={onChange} />);
  await wait();
  const content = container.querySelector('.rte-content') as HTMLElement;
  // Something the sanitizer takes out.
  content.querySelector('p')!.setAttribute('onclick', 'x()');
  onChange.mockClear();
  return { content, onChange, text: content.querySelector('p')!.firstChild as Text };
}

const compose = (content: HTMLElement, text: Text, value: string) => {
  content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertCompositionText', data: value, bubbles: true, isComposing: true }));
  text.data = `Hi${value}`;
  content.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', data: value, bubbles: true, isComposing: true }));
};

describe('EditoraEditor and text composed with an input method', () => {
  it('leaves the text being composed in place, and still reports sanitized HTML', async () => {
    const { content, onChange, text } = await mount();
    content.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    compose(content, text, 'に');
    compose(content, text, 'にほ');
    expect(text.isConnected).toBe(true);
    expect(content.textContent).toBe('Hiにほ');
    await wait(150);
    expect(onChange).toHaveBeenLastCalledWith('<p>Hiにほ</p>');
  });

  it('sanitizes the content when the composition is over', async () => {
    const { content, onChange, text } = await mount();
    content.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    compose(content, text, '日本');
    content.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    await wait();
    expect(content.innerHTML).toBe('<p>Hi日本</p>');
    await wait(150);
    expect(onChange).toHaveBeenLastCalledWith('<p>Hi日本</p>');
  });

  it('waits when the next word is begun at once', async () => {
    const { content, text } = await mount();
    content.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    compose(content, text, '日');
    content.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    content.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    await wait();
    compose(content, text, '日本');
    expect(text.isConnected).toBe(true);
  });
});
