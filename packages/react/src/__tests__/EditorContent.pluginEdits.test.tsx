import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { EditoraEditor } from '../index';

// Track changes cancels a keystroke, makes the edit itself, records it, and reports it with an input event marked
// `editoraRecorded`. The editor kept the cancelled key's snapshot and recorded the edit a second time.

if (!(globalThis as any).ResizeObserver) {
  (globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

const record = vi.fn();

beforeEach(() => {
  record.mockReset();
  (window as any).execEditorCommand = (command: string, ...args: unknown[]) => {
    if (command === 'recordDomTransaction') record(...args);
    return true;
  };
});

afterEach(() => {
  cleanup();
  delete (window as any).execEditorCommand;
});

async function mount() {
  const { container } = render(<EditoraEditor defaultValue="<p>Hi</p>" plugins={[]} />);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return container.querySelector('.rte-content') as HTMLElement;
}

describe('EditoraEditor and edits a plugin records itself', () => {
  it('records nothing for a keystroke a plugin cancelled and reported as recorded', async () => {
    const content = await mount();
    content.addEventListener('beforeinput', (event) => event.preventDefault(), { once: true, capture: true });
    content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: 'X', bubbles: true, cancelable: true }));
    (content.querySelector('p')!.firstChild as Text).appendData('X');
    const input = new InputEvent('input', { inputType: 'insertText', bubbles: true }) as InputEvent & { editoraRecorded?: boolean };
    input.editoraRecorded = true;
    content.dispatchEvent(input);
    expect(record).not.toHaveBeenCalled();
  });

  it('still records a native edit after a cancelled one', async () => {
    const content = await mount();
    content.addEventListener('beforeinput', (event) => event.preventDefault(), { once: true, capture: true });
    content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: 'X', bubbles: true, cancelable: true }));
    content.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: '!', bubbles: true, cancelable: true }));
    (content.querySelector('p')!.firstChild as Text).appendData('!');
    content.dispatchEvent(new InputEvent('input', { inputType: 'insertText', bubbles: true }));
    expect(record).toHaveBeenCalledTimes(1);
    expect(record.mock.calls[0].slice(1, 3)).toEqual(['<p>Hi</p>', '<p>Hi!</p>']);
  });
});
