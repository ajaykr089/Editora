import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCleanEditorHTML } from '../../../shared/editorOutput';
import { testEditor } from '../../../shared/__tests__/testEditor';
import { conditionError, evaluateCondition } from '../expression';
import { ConditionalContentPlugin, resolveConditionalContent, type ConditionalContentPluginOptions } from '../index';

const context = { user: { role: 'admin', plan: 'pro', inactive: true, tags: ['beta', 'eu'], age: 41 }, order: { total: '120' }, locale: 'en-US', 'new-look': true };
const make = (options: ConditionalContentPluginOptions = {}) => {
  const made = testEditor('<p>For admins only</p>', [ConditionalContentPlugin(options)]);
  made.select('For admins only');
  return made;
};
const shown = (editor: HTMLElement, slot: string) => !editor.querySelector(`[data-slot="${slot}"]`)!.classList.contains('rte-conditional-hidden');

afterEach(() => {
  document.body.innerHTML = '';
});

describe('conditions', () => {
  it.each([
    ['', true],
    ['user.role == "admin"', true],
    ["user.role != 'admin'", false],
    ['user.inactive', true],
    ['user.internal', false],
    ['new-look', true],
    ['!user.inactive', false],
    ['order.total >= 100', true],
    ['user.tags contains "Beta"', true],
    ['user.role in ["admin", "editor"]', true],
    ['user.role in editor, admin', true],
    ['locale == en-US', true],
    ['user.role == "admin" && user.plan == "free"', false],
    ['user.role == "x" || user.plan == "pro"', true],
    ['user.role == "x" && user.plan == "x" || user.age > 40', true],
    ['user.role == "x" && (user.plan == "x" || user.age > 40)', false],
    ['!(user.role == "admin" && user.age < 18)', true],
    ['user.missing == null', true],
    ['constructor', false],
  ])('%s is %s', (condition, met) => {
    expect(conditionError(condition)).toBeNull();
    expect(evaluateCondition(condition, context)).toBe(met);
  });

  it.each(['user.role ==', 'user.role = "admin"', '(user.role', 'user.role "admin"', '&& user.role', 'user.role == "admin', 'alert(1)', 'a in [1, 2'])('says that %s cannot be read, and does not meet it', (condition) => {
    expect(conditionError(condition)).toBeTruthy();
    expect(evaluateCondition(condition, context)).toBe(false);
  });
});

describe('blocks', () => {
  it('tells the app about a block that a command put in', () => {
    const { editor, run } = make();
    const onInput = vi.fn();
    editor.addEventListener('input', onInput);
    run('insertConditionalBlock', { condition: 'user.inactive' });
    expect(onInput).toHaveBeenCalled();
    expect(editor.querySelector('[data-slot="if"]')!.textContent).toBe('For admins only');
  });

  it('previews one reader and saves the document as it was', async () => {
    const { editor, run } = make({ context });
    run('insertConditionalBlock', { condition: 'user.role == "x"', hasElse: true });
    const saved = getCleanEditorHTML(editor);
    await run('toggleConditionalPreview', true);
    expect([shown(editor, 'if'), shown(editor, 'else')]).toEqual([false, true]);
    expect(getCleanEditorHTML(editor)).toBe(saved);
    expect(saved).not.toMatch(/contenteditable="true"|role=|tabindex/);
  });

  it('turns the preview off and says so when the data does not load', async () => {
    const { editor, run } = make({ getContext: () => Promise.reject(new Error('down')) });
    run('insertConditionalBlock', { condition: 'user.role', hasElse: true });
    await run('toggleConditionalPreview', true);
    expect(editor.querySelector('.rte-conditional-preview')).toBeNull();
    expect(document.body.textContent).toContain('could not be loaded');
  });

  it('does not save a condition it cannot read', () => {
    const { editor, run } = make();
    run('openConditionalDialog');
    const input = document.querySelector<HTMLInputElement>('.rte-conditional-input-condition')!;
    const save = document.querySelector<HTMLButtonElement>('[data-action="save"]')!;
    input.value = 'user.role = "admin"';
    save.click();
    expect(document.querySelector('.rte-conditional-error')!.textContent).toContain('cannot be read');
    expect(editor.querySelector('section')).toBeNull();
    input.value = 'user.role == "admin"';
    save.click();
    expect(editor.querySelector('section')!.getAttribute('data-condition')).toBe('user.role == "admin"');
    expect(document.querySelector('.rte-conditional-dialog-overlay')).toBeNull();
  });
});

describe('resolveConditionalContent', () => {
  it('leaves what one reader gets, and no trace of the rules', () => {
    const { editor, run } = make();
    run('insertConditionalBlock', { condition: 'user.role == "admin"', audience: ['internal'], hasElse: true });
    editor.querySelector('[data-slot="else"]')!.innerHTML = '<p>For others</p>';
    const saved = getCleanEditorHTML(editor);
    const inside = resolveConditionalContent(saved, { context, audience: 'Internal' });
    expect(inside).toContain('For admins only');
    expect(inside).not.toMatch(/For others|data-condition|rte-conditional|IF/);
    expect(resolveConditionalContent(saved, { context })).toContain('For others');
    expect(resolveConditionalContent(saved, { context, audience: 'internal', evaluateCondition: () => false })).toContain('For others');
  });

  it('resolves blocks inside blocks', () => {
    const block = (condition: string, body: string) => `<section data-conditional-content="true" data-condition="${condition}"><div>IF</div><div data-slot="if">${body}</div></section>`;
    expect(resolveConditionalContent(block('user.inactive', `<p>a</p>${block('user.none', '<p>b</p>')}`), { context })).toBe('<p>a</p>');
  });
});
