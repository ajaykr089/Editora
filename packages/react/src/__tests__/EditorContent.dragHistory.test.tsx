import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { EditoraEditor } from '../index';

const bridge = (window as any).execEditorCommand;
afterEach(() => {
  cleanup();
  (window as any).execEditorCommand = bridge;
});

if (!(globalThis as any).ResizeObserver) {
  (globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}

// Safari sends the drop's `beforeinput` before the deletion's `input`. Without a step of its own for the deletion,
// Undo could not put dragged text back.
it('records both halves of a drag when the drop is announced before the deletion is reported', async () => {
  const { container } = render(<EditoraEditor defaultValue="<p>one two</p><p>x</p>" plugins={[]} />);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const content = container.querySelector('.rte-content') as HTMLElement;
  const record = vi.fn();
  (window as any).execEditorCommand = (command: string, ...args: unknown[]) => {
    if (command === 'recordDomTransaction') record(args[1], args[2]);
    return true;
  };
  const send = (type: string, inputType: string) =>
    content.dispatchEvent(new InputEvent(type, { inputType, bubbles: true, cancelable: type === 'beforeinput' }));

  send('beforeinput', 'deleteByDrag');
  content.innerHTML = '<p>one</p><p>x</p>';
  send('beforeinput', 'insertFromDrop');
  content.innerHTML = '<p>one</p><p>x two</p>';
  send('input', 'deleteByDrag');
  send('input', 'insertFromDrop');

  expect(record.mock.calls).toEqual([
    ['<p>one two</p><p>x</p>', '<p>one</p><p>x</p>'],
    ['<p>one</p><p>x</p>', '<p>one</p><p>x two</p>'],
  ]);
});
