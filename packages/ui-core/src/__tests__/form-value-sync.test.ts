import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import '../components/ui-password-field';
import '../components/ui-textarea';
import '../components/ui-number-field';
import '../components/ui-select';
import '../components/ui-checkbox';
import '../components/ui-switch';
import '../components/ui-slider';
import '../components/ui-radio-group';
import '../components/ui-multi-select';

// Setting a field from script and submitting in the same task (`field.value = x; form.requestSubmit()`, or
// `new FormData(form)`) must send x. These fields reported their value to the form one microtask late, so the
// form got the old value: a script that filled a ui-password-field and submitted sent an empty password.

const reported = new Map<HTMLElement, unknown>();
let original: PropertyDescriptor | undefined;

beforeAll(() => {
  original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'attachInternals');
  Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
    configurable: true,
    value(this: HTMLElement) {
      const host = this;
      return {
        form: null,
        setFormValue(value: unknown) {
          reported.set(host, value);
        },
        setValidity() {},
      };
    },
  });
});

afterAll(() => {
  if (original) Object.defineProperty(HTMLElement.prototype, 'attachInternals', original);
  else delete (HTMLElement.prototype as Partial<HTMLElement>).attachInternals;
  document.body.innerHTML = '';
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function mount<T extends HTMLElement>(html: string): Promise<T> {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  document.body.appendChild(holder);
  await flush();
  return holder.firstElementChild as T;
}

describe('a field set from script reports its new value at once', () => {
  it.each([
    ['ui-password-field', '<ui-password-field name="p"></ui-password-field>', 'secret-123'],
    ['ui-textarea', '<ui-textarea name="t"></ui-textarea>', 'Some text'],
    ['ui-number-field', '<ui-number-field name="n"></ui-number-field>', '42'],
  ])('%s value', async (_tag, html, next) => {
    const el = await mount<HTMLElement & { value: string }>(html);
    el.value = next;
    expect(reported.get(el)).toBe(next);
  });

  it('ui-select value', async () => {
    const el = await mount<HTMLElement & { value: string }>(
      '<ui-select name="s" value="a"><option value="a">A</option><option value="b">B</option></ui-select>',
    );
    el.value = 'b';
    expect(reported.get(el)).toBe('b');
  });

  it('ui-radio-group value', async () => {
    const el = await mount<HTMLElement & { value: string }>(
      '<ui-radio-group name="r" value="a"><ui-radio value="a">A</ui-radio><ui-radio value="b">B</ui-radio></ui-radio-group>',
    );
    el.value = 'b';
    expect(reported.get(el)).toBe('b');
  });

  it('ui-slider value', async () => {
    const el = await mount<HTMLElement & { value: number }>('<ui-slider name="v" min="0" max="10" value="2"></ui-slider>');
    el.value = 7;
    expect(reported.get(el)).toBe('7');
  });

  it.each([
    ['ui-checkbox', '<ui-checkbox name="c" value="yes">C</ui-checkbox>'],
    ['ui-switch', '<ui-switch name="w" value="on">W</ui-switch>'],
  ])('%s checked', async (_tag, html) => {
    const el = await mount<HTMLElement & { checked: boolean }>(html);
    expect(reported.get(el) ?? null).toBe(null);
    el.checked = true;
    expect(reported.get(el)).toBeTruthy();
    el.checked = false;
    expect(reported.get(el) ?? null).toBe(null);
  });

  it('ui-multi-select value', async () => {
    const el = await mount<HTMLElement & { value: string[] }>(
      '<ui-multi-select name="m"><option value="a">A</option><option value="b">B</option></ui-multi-select>',
    );
    el.value = ['a', 'b'];
    const value = reported.get(el);
    expect(value instanceof FormData ? value.getAll('m') : value).toEqual(['a', 'b']);
  });
});
