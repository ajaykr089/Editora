import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { EditoraEditor } from '../index';

// An approved text was read-only for typing, but toolbar buttons still changed it. And a reviewer with a read-only
// editor could not use the approval buttons, since the whole toolbar was off.

const edit = vi.fn();
const reopen = vi.fn();
const plugins = [
  {
    name: 'probe',
    toolbar: [{ label: 'Edit', command: 'edit' }, { label: 'Reopen', command: 'reopenDraft' }],
    commands: { edit: () => (edit(), true), reopenDraft: () => (reopen(), true) },
  },
];
const toolbar = { items: ['edit', 'reopenDraft'] };
const button = (container: HTMLElement, command: string) => container.querySelector(`[data-command="${command}"]`) as HTMLButtonElement;

beforeAll(() => {
  (globalThis as any).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('<EditoraEditor> that cannot be edited', () => {
  it('runs no editing command on an approved text until it is reopened', () => {
    const { container } = render(<EditoraEditor plugins={plugins as any} toolbar={toolbar} />);
    const content = container.querySelector('.rte-content') as HTMLElement;
    const lock = (locked: boolean) =>
      act(() => {
        content.setAttribute('data-approval-locked', String(locked));
        content.dispatchEvent(new CustomEvent('editora:approval-state-changed', { bubbles: true }));
      });
    lock(true);
    expect(button(container, 'edit').disabled).toBe(true);
    (window as any).__editoraCommandEditorRoot = container.querySelector('[data-editora-editor]');
    expect((window as any).executeEditorCommand('edit')).toBe(false);
    expect(edit).not.toHaveBeenCalled();
    act(() => button(container, 'reopenDraft').click());
    expect(reopen).toHaveBeenCalledTimes(1);
    lock(false);
    act(() => button(container, 'edit').click());
    expect(edit).toHaveBeenCalledTimes(1);
  });

  it('keeps the approval buttons working in a read-only editor', () => {
    const { container } = render(<EditoraEditor readonly plugins={plugins as any} toolbar={toolbar} />);
    expect(button(container, 'edit').disabled).toBe(true);
    act(() => button(container, 'reopenDraft').click());
    expect(reopen).toHaveBeenCalledTimes(1);
  });
});
