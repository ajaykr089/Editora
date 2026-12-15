import { describe, it, expect } from 'vitest';
import '../components/ui-input';
import '../components/ui-number-field';

// React sets boolean attributes in an effect, after the element has rendered once.
describe('required added after the first render', () => {
  it('ui-input shows and removes its asterisk', () => {
    const el = document.createElement('ui-input') as HTMLElement;
    el.setAttribute('label', 'Merchant');
    document.body.appendChild(el);
    expect(el.shadowRoot?.querySelector('.label .required')).toBeNull();

    el.setAttribute('required', '');
    expect(el.shadowRoot?.querySelectorAll('.label .required')).toHaveLength(1);

    el.removeAttribute('required');
    expect(el.shadowRoot?.querySelector('.label .required')).toBeNull();
    el.remove();
  });

  it('ui-number-field shows and hides its asterisk', () => {
    const el = document.createElement('ui-number-field') as HTMLElement;
    el.setAttribute('label', 'Amount');
    document.body.appendChild(el);
    const marker = () => el.shadowRoot?.querySelector('.required') as HTMLElement | null;
    expect(marker()?.hasAttribute('hidden')).toBe(true);

    el.setAttribute('required', '');
    expect(marker()?.hasAttribute('hidden')).toBe(false);

    el.removeAttribute('required');
    expect(marker()?.hasAttribute('hidden')).toBe(true);
    el.remove();
  });
});
