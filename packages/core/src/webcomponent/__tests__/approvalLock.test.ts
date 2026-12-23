import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { RichTextEditorElement } from '../RichTextEditor';
import { PluginLoader } from '../../config/PluginLoader';

// The approval workflow plugin made an approved text read-only for typing, but the toolbar kept working: bold, lists
// and undo all changed the text that had been signed off.

const edit = vi.fn(() => true);
const reopen = vi.fn(() => true);

describe('<editora-editor> with an approved text', () => {
  beforeAll(() => {
    (document as any).execCommand ??= () => false;
    (RichTextEditorElement as any).__globalPluginLoader = new PluginLoader();
    if (!customElements.get('editora-editor')) customElements.define('editora-editor', RichTextEditorElement);
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('runs no editing command and greys out its buttons until the text is reopened', async () => {
    const el = document.createElement('editora-editor') as any;
    el.jsConfig = {
      plugins: [{ name: 'probe', toolbar: [{ id: 'edit', label: 'Edit', command: 'edit' }, { id: 'reopen', label: 'Reopen', command: 'reopenDraft' }], commands: { edit, reopenDraft: reopen } }],
    };
    el.innerHTML = '<p>hello</p>';
    document.body.appendChild(el);
    await vi.waitFor(() => expect(el.querySelector('.editora-content')).toBeTruthy());
    const content = el.querySelector('.editora-content') as HTMLElement;
    const button = (command: string) => el.querySelector(`.editora-toolbar button[data-command="${command}"]`) as HTMLButtonElement;
    const lock = (locked: boolean) => {
      content.setAttribute('data-approval-locked', String(locked));
      content.dispatchEvent(new CustomEvent('editora:approval-state-changed', { bubbles: true }));
    };

    lock(true);
    expect(button('edit').disabled).toBe(true);
    expect(button('reopenDraft').disabled).toBe(false);
    expect(el.execCommand('edit')).toBe(false);
    expect(edit).not.toHaveBeenCalled();
    el.execCommand('reopenDraft');
    expect(reopen).toHaveBeenCalled();

    lock(false);
    expect(button('edit').disabled).toBe(false);
    el.execCommand('edit');
    expect(edit).toHaveBeenCalledTimes(1);
  });
});
