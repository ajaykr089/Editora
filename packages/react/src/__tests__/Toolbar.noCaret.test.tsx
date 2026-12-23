import React from 'react';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { TablePlugin } from '@editora/plugins/table';
import { EditoraEditor } from '../index';

// jsdom has no layout.
(globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

afterEach(cleanup);

it('inserts at the end of the document when nobody has clicked into the editor yet', async () => {
  getSelection()?.removeAllRanges();
  const plugins = [TablePlugin()];
  const { container } = render(<EditoraEditor defaultValue="<p>one</p><p>two</p>" plugins={plugins} />);
  const button = await waitFor(() => container.querySelector<HTMLElement>('[data-command="insertTable"]')!);
  fireEvent.click(button);
  await waitFor(() => expect(container.querySelector('[contenteditable] table')).not.toBeNull());
  const [, two] = Array.from(container.querySelectorAll('[contenteditable] > p'));
  const table = container.querySelector('[contenteditable] table')!;
  expect(two.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
