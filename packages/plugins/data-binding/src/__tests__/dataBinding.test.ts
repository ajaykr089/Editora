import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCleanEditorHTML } from '../../../shared/editorOutput';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { DataBindingPlugin, resolveDataBindings, type DataBindingPluginOptions } from '../index';
import { formatValue } from '../values';

const make = (options: DataBindingPluginOptions, html = '<p>Hello friend</p>') => {
  const made = testEditor(html, [DataBindingPlugin({ locale: 'en-US', ...options })]);
  if (made.editor.textContent!.includes('friend')) made.select('friend', true);
  return made;
};
afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('preview', () => {
  it('shows values in the editor and never saves them', async () => {
    const { editor, run } = make({ data: { user: { name: 'Ava' } } });
    await run('insertDataBindingToken', { key: 'user.name', fallback: 'you' });
    const saved = getCleanEditorHTML(editor);
    await run('toggleDataBindingPreview', true);
    expect(editor.textContent).toContain('Ava');
    expect(getCleanEditorHTML(editor)).toBe(saved);
    expect(saved).toContain('{{user.name}}');
    expect(saved).not.toMatch(/role=|tabindex|aria-label/);
  });

  it('shows the token itself when there is neither a value nor a fallback', async () => {
    const { editor, run } = make({ data: {} });
    await run('insertDataBindingToken', { key: 'gone' });
    await run('toggleDataBindingPreview', true);
    expect(editor.querySelector('.rte-data-binding-missing')!.textContent).toBe('{{gone}}');
  });

  it('says that the data did not load instead of showing fallbacks as if they were real', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    const onError = vi.fn();
    const { editor, run, root } = make({ api: { url: 'https://example.test/data', onError } });
    root.insertAdjacentHTML('beforeend', '<button data-command="toggleDataBindingPreview"></button>');
    await run('insertDataBindingToken', { key: 'user.name', fallback: 'you' });
    await run('toggleDataBindingPreview', true);
    expect(onError).toHaveBeenCalled();
    expect(editor.textContent).toContain('{{user.name}}');
    expect(root.querySelector('button')!.getAttribute('aria-pressed')).toBe('false');
    expect(document.body.textContent).toContain('could not be loaded');
    // The failure is not remembered as an answer.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ user: { name: 'Ava' } }) }));
    await run('toggleDataBindingPreview', true);
    expect(editor.textContent).toContain('Ava');
  });

  it('stays off when it is turned off before the data arrives', async () => {
    let arrive!: (data: Record<string, unknown>) => void;
    const { editor, run } = make({ getData: () => new Promise((done) => (arrive = done)) });
    await run('insertDataBindingToken', { key: 'a' });
    const on = run('toggleDataBindingPreview', true);
    await run('toggleDataBindingPreview', false);
    arrive({ a: 'late' });
    await on;
    expect(editor.textContent).toContain('{{a}}');
  });

  it('puts a token that undo brought back in step', async () => {
    const { editor, run } = make({ data: { a: 'Ava' } });
    await run('insertDataBindingToken', { key: 'a' });
    await run('toggleDataBindingPreview', true);
    const previewed = editor.innerHTML;
    await run('toggleDataBindingPreview', false);
    editor.innerHTML = previewed;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => expect(editor.textContent).toContain('{{a}}'));
  });
});

describe('values', () => {
  it.each([
    [4999.9, { format: 'currency', currency: 'eur' }, '€4,999.90'],
    [0, { format: 'number' }, '0'],
    ['2024-12-22', { format: 'date' }, 'Dec 22, 2024'],
    ['soon', { format: 'date' }, 'soon'],
    ['n/a', { format: 'number' }, 'n/a'],
    [{ a: 1 }, { format: 'json' }, '{"a":1}'],
    ['', { fallback: 'none' }, 'none'],
    [5, { format: 'currency', currency: 'zz' }, '5'],
  ] as const)('writes %j as %j', (value, config, text) => {
    expect(formatValue(value, { key: 'k', ...config }, { locale: 'en-US' })).toBe(text);
  });

  it('fills in saved HTML, as text', async () => {
    const { editor, run } = make({});
    await run('insertDataBindingToken', { key: 'user.name', fallback: 'you' });
    const saved = getCleanEditorHTML(editor);
    expect(resolveDataBindings(saved, { user: { name: '<img src=x onerror=alert(1)>' } })).toContain('&lt;img');
    expect(resolveDataBindings(saved, {})).toMatch(/Hello you/);
    expect(resolveDataBindings('<span data-binding="true" data-binding-key="constructor.name">x</span>', {})).toBe('');
  });
});
