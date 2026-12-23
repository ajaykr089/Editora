import { afterEach, describe, expect, it, vi } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { MentionPlugin, type MentionPluginOptions } from '../MentionPlugin.native';

const make = (options?: MentionPluginOptions) => {
  const made = testEditor('<p>Hi @a</p>', [MentionPlugin(options)]);
  made.editor.dispatchEvent(new Event('focusin', { bubbles: true }));
  const type = (text: string) => {
    const node = made.editor.querySelector('p')!.firstChild as Text;
    node.data = text;
    const range = document.createRange();
    range.setStart(node, text.length);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    made.editor.dispatchEvent(new Event('input', { bubbles: true }));
  };
  return { ...made, type };
};
const panel = () => document.querySelector<HTMLElement>('.rte-mention-panel.show');
const settle = () => new Promise((done) => setTimeout(done, 20));

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('mention suggestions', () => {
  it('suggests nobody it was not given', async () => {
    const { type } = make();
    type('Hi @j');
    await settle();
    expect(panel()).toBeNull();
  });

  it('keeps the answer to the latest query when an earlier one comes late', async () => {
    const answers: Record<string, (items: any[]) => void> = {};
    const { type } = make({ search: (query) => new Promise((done) => (answers[query] = done)) });
    type('Hi @a');
    await settle();
    type('Hi @al');
    await settle();
    answers.al([{ id: '2', label: 'Alma' }]);
    await settle();
    answers.a([{ id: '1', label: 'Anna' }]);
    await settle();
    expect(panel()!.textContent).toBe('Alma');
  });

  it('leaves Enter to the text when nobody matches', async () => {
    const { type, editor } = make({ items: [{ id: '1', label: 'Anna' }] });
    type('Hi @zz');
    await settle();
    const press = () => !editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(press()).toBe(false);
    type('Hi @an');
    await settle();
    expect(press()).toBe(true);
    expect(editor.querySelector('.rte-mention')!.textContent).toBe('@Anna');
  });

  it('says when the search fails, and does not call it no match', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { type } = make({ search: () => Promise.reject(new Error('down')) });
    type('Hi @a');
    await settle();
    expect(panel()!.textContent).toBe('The suggestions could not be loaded.');
  });
});
