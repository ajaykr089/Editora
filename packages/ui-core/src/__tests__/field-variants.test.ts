import { afterEach, describe, expect, it } from 'vitest';
import '../components/ui-input';
import '../components/ui-password-field';
import '../components/ui-textarea';
import '../components/ui-select';
import '../components/ui-combobox';
import '../components/ui-number-field';
import '../components/ui-multi-select';
import '../components/ui-date-picker';
import '../components/ui-date-range-picker';
import '../components/ui-date-time-picker';
import '../components/ui-date-range-time-picker';
import '../components/ui-time-picker';
import '../components/ui-date-field';
import '../components/ui-time-field';

const FIELDS = [
  'ui-input', 'ui-password-field', 'ui-textarea', 'ui-select', 'ui-combobox', 'ui-number-field', 'ui-multi-select',
  'ui-date-picker', 'ui-date-range-picker', 'ui-date-time-picker', 'ui-date-range-time-picker', 'ui-time-picker',
  'ui-date-field', 'ui-time-field'
];
const LOOKS = ['outlined', 'filled', 'underlined', 'soft'];

const wait = () => new Promise((resolve) => setTimeout(resolve, 10));
const css = (el: Element) => [...el.shadowRoot!.querySelectorAll('style')].map((style) => style.textContent).join('\n');
const mount = async (html: string) => {
  document.body.innerHTML = html;
  await wait();
  return document.body.firstElementChild as HTMLElement & { value: string };
};
afterEach(() => { document.body.innerHTML = ''; });

describe.each(FIELDS)('%s: the looks every field shares', (tag) => {
  it('has outlined, filled, underlined, soft and the pill', async () => {
    const text = css(await mount(`<${tag} label="Label"></${tag}>`));
    for (const look of LOOKS) expect(text, look).toMatch(new RegExp(`:host\\((:is\\()?\\[variant="${look}"\\]`));
    expect(text).toMatch(/:host\(:is\(\[shape="pill"\][^{]*\{ border-radius: (?!0)/);
  });

  it('keeps errors and focus visible when there is only a line', async () => {
    const text = css(await mount(`<${tag} label="Label"></${tag}>`));
    const lines = [...text.matchAll(/:host\(:is\(\[variant="underlined"\][^{]*\{ border-color: ([^;]+); (outline: 0; )?box-shadow: 0 1px 0/g)];
    // The error first, focus last: a field that has both must still show where the keyboard is.
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.at(-1)![1]).toContain('--ui-ring-color');
  });

  it('takes the look and the shape from its attributes, and drops them again', async () => {
    const el = await mount(`<${tag} label="Label" variant="underlined" shape="pill"></${tag}>`);
    const observed = (el.constructor as unknown as { observedAttributes: string[] }).observedAttributes;
    expect(observed).toEqual(expect.arrayContaining(['variant', 'shape']));
    el.removeAttribute('variant');
    el.removeAttribute('shape');
    await wait();
    expect(el.shadowRoot!.childElementCount).toBeGreaterThan(0);
  });
});

describe('older names of the shared looks', () => {
  it.each([['ui-input', 'flushed'], ['ui-password-field', 'flushed'], ['ui-select', 'line']])('%s variant="%s" is the underlined look', async (tag, name) => {
    const text = css(await mount(`<${tag} label="Label"></${tag}>`));
    const box = tag === 'ui-select' ? '.control' : '.shell';
    expect(text).toContain(`:host(:is([variant="underlined"],[variant="${name}"])) ${box} { background: transparent; border-width: 0 0 1px;`);
  });

  it.each(['ui-input', 'ui-select', 'ui-textarea', 'ui-multi-select'])('%s radius="full" still rounds the ends', async (tag) => {
    const text = css(await mount(`<${tag} label="Label" radius="full"></${tag}>`));
    expect(text).toMatch(/radius: (999|9999|24|1[0-9])px|\[radius="full"\]/);
  });
});

describe.each(['ui-input', 'ui-password-field'])('%s floating-label', (tag) => {
  const shell = (el: HTMLElement) => el.shadowRoot!.querySelector('.shell')!;

  it('has one label for screen readers, and hides the drawn ones', async () => {
    const el = await mount(`<${tag} floating-label variant="outlined" label="Full name"></${tag}>`);
    const drawn = [...el.shadowRoot!.querySelectorAll('.floating-label, .notch')];
    expect(drawn).toHaveLength(2);
    for (const node of drawn) {
      expect(node.textContent).toBe('Full name');
      expect(node.getAttribute('aria-hidden')).toBe('true');
    }
    // Named by the label people see: checkers take a hidden one for a missing one.
    expect(el.shadowRoot!.querySelector('input')!.getAttribute('aria-labelledby')).toBe(drawn[0].id);
    const input = el.shadowRoot!.querySelector('input')!;
    const name = input.getAttribute('aria-label') || el.shadowRoot!.getElementById(input.getAttribute('aria-labelledby') || '')?.textContent;
    expect(name?.trim()).toBe('Full name');
  });

  it('moves away for a value and comes back without one', async () => {
    const el = await mount(`<${tag} floating-label variant="filled" label="Full name"></${tag}>`);
    expect(shell(el).hasAttribute('data-float')).toBe(false);
    el.value = 'Ada';
    await wait();
    expect(shell(el).hasAttribute('data-float')).toBe(true);
    el.value = '';
    await wait();
    expect(shell(el).hasAttribute('data-float')).toBe(false);
  });

  it('follows a changed label', async () => {
    const el = await mount(`<${tag} floating-label variant="outlined" label="Full name"></${tag}>`);
    el.setAttribute('label', 'Your name');
    await wait();
    expect(el.shadowRoot!.querySelector('.floating-label')!.textContent).toBe('Your name');
    expect(el.shadowRoot!.querySelector('.notch legend')!.textContent).toBe('Your name');
  });

  it('works when the attribute comes after the element, as from React', async () => {
    const el = await mount(`<${tag} label="Full name" value="Ada"></${tag}>`);
    el.setAttribute('variant', 'outlined');
    el.setAttribute('floating-label', '');
    await wait();
    expect(el.shadowRoot!.querySelector('.floating-label')!.textContent).toBe('Full name');
    expect(el.shadowRoot!.querySelector('.notch legend')!.textContent).toBe('Full name');
    expect(shell(el).hasAttribute('data-float')).toBe(true);
  });

  it('escapes the label', async () => {
    const el = await mount(`<${tag} floating-label variant="outlined" label="<img src=x>"></${tag}>`);
    expect(el.shadowRoot!.querySelector('img')).toBeNull();
    expect(el.shadowRoot!.querySelector('.floating-label')!.textContent).toBe('<img src=x>');
  });
});

describe('floating label over something that is always there', () => {
  it.each([
    ['a date', '<ui-input floating-label variant="outlined" label="Born" type="date"></ui-input>'],
    ['a prefix', '<ui-input floating-label variant="filled" label="Amount"><span slot="prefix">$</span></ui-input>'],
    ['the author\'s input', '<ui-input floating-label variant="filled" label="Email"><input slot="input" type="email"></ui-input>']
  ])('does not rest on top of %s', async (_name, html) => {
    const el = await mount(html);
    expect(el.shadowRoot!.querySelector('.shell')!.hasAttribute('data-float')).toBe(true);
  });
});

describe('ui-select in a right-to-left page', () => {
  it('starts its text and padding from the start side', async () => {
    const text = css(await mount('<ui-select label="Fruit"></ui-select>'));
    const at = text.indexOf('\n  .trigger {');
    const trigger = text.slice(at, text.indexOf('}', at));
    expect(trigger).toContain('text-align: start');
    expect(trigger).toContain('padding-inline:');
  });
});
