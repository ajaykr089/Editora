import { describe, it, expect, afterEach } from 'vitest';
import '../components/ui-table';

function mount(html: string) {
  const host = document.createElement('div');
  host.innerHTML = html;
  document.body.appendChild(host);
  const el = host.querySelector('ui-table') as any;
  const frame = el.shadowRoot.querySelector('.frame') as HTMLElement;
  return { el, frame };
}

function size(frame: HTMLElement, scrollWidth: number, clientWidth: number) {
  Object.defineProperty(frame, 'scrollWidth', { configurable: true, value: scrollWidth });
  Object.defineProperty(frame, 'clientWidth', { configurable: true, value: clientWidth });
  Object.defineProperty(frame, 'scrollHeight', { configurable: true, value: 100 });
  Object.defineProperty(frame, 'clientHeight', { configurable: true, value: 100 });
}

describe('ui-table keyboard scrolling', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('puts a frame that scrolls in the tab order as a named region', () => {
    const { el, frame } = mount('<ui-table><table><caption>Invoices</caption><tr><td>A</td></tr></table></ui-table>');
    size(frame, 560, 300);
    el._syncScrollable();
    expect(frame.getAttribute('tabindex')).toBe('0');
    expect(frame.getAttribute('role')).toBe('region');
    expect(frame.getAttribute('aria-label')).toBe('Invoices (scrollable)');
  });

  it('prefers an aria-label on the element, and falls back to "Table"', () => {
    const labelled = mount('<ui-table aria-label="Team"><table><tr><td>A</td></tr></table></ui-table>');
    size(labelled.frame, 560, 300);
    labelled.el._syncScrollable();
    expect(labelled.frame.getAttribute('aria-label')).toBe('Team (scrollable)');

    const plain = mount('<ui-table><table><tr><td>A</td></tr></table></ui-table>');
    size(plain.frame, 560, 300);
    plain.el._syncScrollable();
    expect(plain.frame.getAttribute('aria-label')).toBe('Table (scrollable)');
  });

  it('leaves a frame that fits out of the tab order, and takes it out again when it stops scrolling', () => {
    const { el, frame } = mount('<ui-table><table><tr><td>A</td></tr></table></ui-table>');
    size(frame, 300, 300);
    el._syncScrollable();
    expect(frame.hasAttribute('tabindex')).toBe(false);

    size(frame, 560, 300);
    el._syncScrollable();
    expect(frame.getAttribute('tabindex')).toBe('0');

    size(frame, 300, 300);
    el._syncScrollable();
    expect(frame.hasAttribute('tabindex')).toBe(false);
    expect(frame.hasAttribute('role')).toBe(false);
    expect(frame.hasAttribute('aria-label')).toBe(false);
  });
});
