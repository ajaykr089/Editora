import { afterEach, describe, expect, it, vi } from 'vitest';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { MergeTagPlugin, type MergeTagPluginOptions } from '../MergeTagPlugin.native';

const categories = [
  { name: 'Customer', tags: [{ key: 'customer.firstName', label: 'First name', value: '{{customer.firstName}}' }, { key: 'customer.email', label: 'Email' }, { key: 'x', label: 'Third' }] },
  { name: 'Order', tags: [{ key: 'order.id', label: 'Order number', value: '{{order.id}}' }] },
];
const open = async (options?: MergeTagPluginOptions) => {
  const made = testEditor('<p>Dear friend</p>', [MergeTagPlugin(options)]);
  made.select('friend', true);
  made.run('insertMergeTag');
  await new Promise((done) => setTimeout(done, 5));
  return { ...made, input: document.querySelector<HTMLInputElement>('.rte-merge-tag-input')! };
};
const press = (target: Element, key: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const chosen = () => document.querySelector('.rte-merge-tag-item[aria-selected="true"] .rte-merge-tag-item-label')?.textContent;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('merge tags', () => {
  it('has no made-up people: without tags it says so', async () => {
    await open();
    const dialog = document.querySelector('.rte-merge-tag-dialog')!;
    expect(dialog.textContent).toContain('No merge tags have been set up');
    expect(dialog.textContent).not.toMatch(/John|Acme/);
    expect(dialog.querySelector<HTMLButtonElement>('.rte-merge-tag-btn-primary')!.disabled).toBe(true);
  });

  it('moves one row per arrow key and inserts one tag', async () => {
    const { editor, input } = await open({ categories });
    expect(chosen()).toBe('First name');
    press(input, 'ArrowDown');
    expect(chosen()).toBe('Email');
    expect(document.getElementById(input.getAttribute('aria-activedescendant')!)!.textContent).toContain('Email');
    press(input, 'Enter');
    expect(editor.querySelectorAll('.rte-merge-tag')).toHaveLength(1);
    expect(document.querySelector('.rte-merge-tag-overlay')).toBeNull();
  });

  it('keeps Enter on a button for that button', async () => {
    const { editor } = await open({ categories });
    press(document.querySelector('.rte-merge-tag-btn-secondary')!, 'Enter');
    expect(editor.querySelector('.rte-merge-tag')).toBeNull();
  });

  it('keeps the key as you wrote it', async () => {
    const { editor, input } = await open({ categories, tokenTemplate: '%{key}%' });
    press(input, 'Enter');
    const tag = editor.querySelector('.rte-merge-tag')!;
    expect([tag.getAttribute('data-key'), tag.textContent]).toEqual(['customer.firstName', '%customer.firstName%']);
  });

  it('never inserts an empty token', async () => {
    const { editor, input } = await open({ tags: [{ key: 'a', label: 'No value' }], tokenTemplate: '{value}' });
    press(input, 'Enter');
    expect(editor.querySelector('.rte-merge-tag')!.textContent).toBe('{{ No value }}');
  });

  it('searches every category', async () => {
    const { input } = await open({ categories });
    input.value = 'order';
    input.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(chosen()).toBe('Order number'));
  });

  it('leaves a read-only editor alone', () => {
    const { editor, run, select } = testEditor('<p>a <span class="rte-merge-tag" contenteditable="false">{{x}}</span>b</p>', [MergeTagPlugin({ categories })]);
    editor.setAttribute('contenteditable', 'false');
    expect(run('insertMergeTag')).toBe(false);
    select('b', true);
    press(editor, 'Backspace');
    expect(editor.querySelector('.rte-merge-tag')).not.toBeNull();
  });
});
