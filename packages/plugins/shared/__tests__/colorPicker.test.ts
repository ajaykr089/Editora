import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackgroundColorPlugin } from '../../background-color/src/BackgroundColorPlugin.native';
import { TextColorPlugin } from '../../text-color/src/TextColorPlugin.native';
import { closeColorPicker, parseHex } from '../colorPicker';
import { applyInlineStyle } from '../inlineStyle';
import { testEditor } from './testEditor';

const open = (html: string) => {
  const made = testEditor(html, [TextColorPlugin(), BackgroundColorPlugin()]);
  for (const command of ['openTextColorPicker', 'openBackgroundColorPicker']) {
    const button = document.createElement('button');
    button.dataset.command = command;
    button.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 30, bottom: 30, width: 30, height: 30, toJSON() {} }) as DOMRect;
    document.body.append(button);
  }
  return made;
};
const picker = () => document.querySelector<HTMLElement>('.rte-color-picker');
const swatch = (color: string) => picker()!.querySelector<HTMLElement>(`.rte-color-swatch[data-color="${color}"]`)!;
const reset = () => picker()!.querySelector<HTMLElement>('.rte-color-picker-reset')!;

beforeEach(() => {
  (window as any).execEditorCommand = () => {};
});
afterEach(() => {
  closeColorPicker();
  document.body.innerHTML = '';
  delete (window as any).execEditorCommand;
  vi.restoreAllMocks();
});

describe('colour pickers', () => {
  it('colours the selected words, closes and keeps them selected', () => {
    const { editor, run, select } = open('<p>one two</p>');
    select('two');
    expect(run('openTextColorPicker')).toBe(true);
    swatch('#1d4ed8').click();
    expect(editor.innerHTML).toBe('<p>one <span style="color: rgb(29, 78, 216);">two</span></p>');
    expect(picker()).toBeNull();
    expect(getSelection()!.toString()).toBe('two');
  });

  it('shows which colour the text has, and names every colour', () => {
    const { run, select } = open('<p>one <span style="background-color: #fef08a">two</span></p>');
    select('two');
    run('openBackgroundColorPicker');
    expect(swatch('#fef08a').getAttribute('aria-pressed')).toBe('true');
    expect(reset().getAttribute('aria-pressed')).toBe('false');
    const names = Array.from(picker()!.querySelectorAll('.rte-color-swatch'), (item) => item.getAttribute('aria-label'));
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain('Light yellow #FEF08A');
  });

  it('takes a colour off again', () => {
    const { editor, run, select } = open('<p>one <span style="background-color: #fef08a">two</span></p>');
    select('two');
    run('openBackgroundColorPicker');
    reset().click();
    expect(editor.innerHTML).toBe('<p>one two</p>');
  });

  it('takes a hex colour, short or without the #, and refuses anything else', () => {
    const { editor, run, select } = open('<p>one two</p>');
    select('two');
    run('openTextColorPicker');
    const hex = picker()!.querySelector<HTMLInputElement>('input[type="text"]')!;
    const form = picker()!.querySelector('form')!;
    hex.value = 'nope';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(hex.getAttribute('aria-invalid')).toBe('true');
    expect(picker()).not.toBeNull();
    hex.value = '0a8';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(editor.innerHTML).toContain('color: rgb(0, 170, 136)');
    expect([parseHex('#ABCDEF'), parseHex('abc'), parseHex('#ab'), parseHex('red')]).toEqual(['#abcdef', '#aabbcc', null, null]);
  });

  it('offers the colours used last, per kind of colour', () => {
    const { run, select } = open('<p>one two</p>');
    select('two');
    run('openTextColorPicker');
    swatch('#be185d').click();
    run('openTextColorPicker');
    expect(picker()!.querySelector('[aria-label="Recent colors"] .rte-color-swatch')!.getAttribute('data-color')).toBe('#be185d');
    run('openBackgroundColorPicker');
    expect(picker()!.classList.contains('rte-bg-color-picker')).toBe(true);
    expect(picker()!.querySelector('[data-color="#be185d"]')).toBeNull();
  });

  it('is one Tab stop, moved in with the arrow keys', () => {
    const { run, select } = open('<p>one two</p>');
    select('two');
    run('openTextColorPicker');
    const cells = Array.from(picker()!.querySelector('.rte-color-grid')!.children) as HTMLElement[];
    const press = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    expect(cells.filter((cell) => cell.tabIndex === 0)).toHaveLength(1);
    cells[0].focus();
    press('ArrowRight');
    press('ArrowDown');
    expect(document.activeElement).toBe(cells[9]);
    press('End');
    press('ArrowRight');
    expect(document.activeElement).toBe(cells[31]);
    expect(cells.filter((cell) => cell.tabIndex === 0)).toEqual([cells[31]]);
  });

  it('opens nothing without a selection', () => {
    const { run } = open('<p>one two</p>');
    getSelection()!.removeAllRanges();
    expect(run('openTextColorPicker')).toBe(false);
    expect(picker()).toBeNull();
  });
});

describe('taking a style off part of a run', () => {
  const clear = (html: string, word: string, property = 'color') => {
    const { editor, select } = open(html);
    select(word);
    expect(applyInlineStyle(property, '')).toBe(true);
    expect(getSelection()!.toString()).toBe(word);
    return editor.innerHTML;
  };

  it('keeps it on the words around', () => {
    expect(clear('<p><span style="color: red;">a b c</span></p>', 'b')).toBe(
      '<p><span style="color: red;">a </span>b<span style="color: red;"> c</span></p>'
    );
  });

  it('keeps other formatting', () => {
    expect(clear('<p><span style="color: red; font-size: 20px;">a <b>b c</b></span></p>', 'c')).toBe(
      '<p><span style="color: red; font-size: 20px;">a <b>b </b></span><span style="font-size: 20px;"><b>c</b></span></p>'
    );
  });

  it('takes off <mark> and <font color>, and leaves a paragraph\'s own colour', () => {
    expect(clear('<p><mark>two</mark></p>', 'two', 'background-color')).toBe('<p>two</p>');
    expect(clear('<p><font color="red">two</font></p>', 'two')).toBe('<p>two</p>');
    expect(clear('<p style="color: red;">two</p>', 'two')).toBe('<p style="color: red;">two</p>');
  });
});
