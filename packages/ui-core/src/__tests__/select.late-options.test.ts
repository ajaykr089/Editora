import { afterEach, describe, expect, it } from 'vitest';
import '../components/ui-select';

// Angular's @for (and options that come from a request) add the <option>s after `value` was set. The select
// fell back to the first option and kept it once the options came, so an order that was "failed" showed
// "Paid", and submitting the form sent "paid".

const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

afterEach(() => {
  document.body.innerHTML = '';
});

function option(value: string, label: string): HTMLOptionElement {
  const el = document.createElement('option');
  el.value = value;
  el.textContent = label;
  return el;
}

describe('ui-select value set before its options exist', () => {
  it('selects the requested value once its option is added', async () => {
    const select = document.createElement('ui-select') as HTMLElement & { value: string };
    select.setAttribute('name', 'status');
    document.body.appendChild(select);
    select.value = 'failed';
    await frame();

    for (const [value, label] of [['paid', 'Paid'], ['pending', 'Pending'], ['failed', 'Failed']]) {
      select.appendChild(option(value, label));
      await frame();
    }
    expect(select.value).toBe('failed');
    expect(select.shadowRoot?.textContent).toContain('Failed');
  });

  it('keeps a choice the user made over the value first asked for', async () => {
    const select = document.createElement('ui-select') as HTMLElement & { value: string };
    select.value = 'b';
    select.append(option('a', 'A'), option('b', 'B'));
    document.body.appendChild(select);
    await frame();
    expect(select.value).toBe('b');

    select.value = 'a';
    select.appendChild(option('c', 'C'));
    await frame();
    expect(select.value).toBe('a');
  });

  it('still falls back to the first option for a value no option has', async () => {
    const select = document.createElement('ui-select') as HTMLElement & { value: string };
    select.value = 'missing';
    select.append(option('a', 'A'), option('b', 'B'));
    document.body.appendChild(select);
    await frame();
    expect(select.value).toBe('a');
  });
});
