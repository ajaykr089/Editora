import { afterEach, describe, expect, it } from 'vitest';
import '../components/ui-input';
import '../components/ui-textarea';
import '../components/ui-multi-select';
import '../components/ui-number-field';
import '../components/ui-slider';
import '../components/ui-time-field';
import '../components/ui-date-field';
import '../components/ui-radio-group';

// A form that shows server errors moves focus to the first field with one. focus() on six of the fields
// did nothing (the host is not focusable), and setting data-error, label or description on a focused
// ui-input, ui-textarea, ui-number-field or ui-slider rebuilt the control, so focus fell back to the page.

const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

function deepActive(): Element | null {
  let active: Element | null = document.activeElement;
  while (active && (active as HTMLElement).shadowRoot?.activeElement) active = (active as HTMLElement).shadowRoot!.activeElement;
  return active;
}

async function mount(tag: string): Promise<HTMLElement> {
  const el = document.createElement(tag);
  el.setAttribute('name', 'field');
  el.setAttribute('label', 'Field');
  if (tag === 'ui-radio-group') el.setAttribute('options', JSON.stringify([{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]));
  document.body.appendChild(el);
  await frame();
  await frame();
  return el;
}

afterEach(() => {
  document.body.innerHTML = '';
});

const ALL = ['ui-input', 'ui-textarea', 'ui-multi-select', 'ui-number-field', 'ui-slider', 'ui-time-field', 'ui-date-field', 'ui-radio-group'];

describe('focus() on a field', () => {
  it.each(ALL)('%s moves focus into its control', async (tag) => {
    const el = await mount(tag);
    el.focus();
    const active = deepActive();
    expect(active && active !== document.body && el.shadowRoot?.contains(active)).toBe(true);
  });
});

describe('a focused field keeps focus when its text changes', () => {
  const cases: Array<[string, string, string]> = [];
  for (const tag of ['ui-input', 'ui-textarea', 'ui-number-field']) {
    for (const attr of ['data-error', 'label', 'description']) cases.push([tag, attr, 'New text']);
  }
  cases.push(['ui-slider', 'label', 'Volume'], ['ui-slider', 'description', 'How loud']);

  it.each(cases)('%s keeps focus when %s changes', async (tag, attr, value) => {
    const el = await mount(tag);
    el.focus();
    const before = deepActive();
    el.setAttribute(attr, value);
    await frame();
    await frame();
    expect(deepActive()).toBe(before);
    expect(el.shadowRoot!.textContent).toContain(value);
  });

  // React sets attributes after the element has rendered, so a label can arrive into a field that had none.
  it.each(['ui-input', 'ui-textarea', 'ui-number-field', 'ui-slider'])('%s shows a label that arrives after the first render', async (tag) => {
    const el = document.createElement(tag);
    document.body.appendChild(el);
    await frame();
    await frame();
    el.setAttribute('label', 'Bio');
    await frame();
    const meta = el.shadowRoot!.querySelector<HTMLElement>('.meta');
    expect(meta?.hidden).toBe(false);
    expect(el.shadowRoot!.querySelector<HTMLElement>('.label')?.hidden ?? false).toBe(false);
  });

  it('ui-input shows slotted error content again once data-error is removed', async () => {
    const el = await mount('ui-input');
    el.innerHTML = '<span slot="error">Slotted</span>';
    el.setAttribute('data-error', 'From attribute');
    await frame();
    expect(el.shadowRoot!.querySelector('.error')!.textContent).toContain('From attribute');
    el.removeAttribute('data-error');
    await frame();
    expect(el.shadowRoot!.querySelector('.error slot[name="error"]')).not.toBeNull();
  });
});
