import { describe, expect, it, vi } from 'vitest';
import '../components/ui-item';

// A linked ui-item (the app shell block's navigation) always loaded the whole page: its link did not ask
// before navigating, so a single-page app's router never got it. And aria-current="page" stayed on the
// item, not on the link, so screen readers did not say which entry was the current page.

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function mount(attrs: Record<string, string>) {
  const el = document.createElement('ui-item');
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  document.body.appendChild(el);
  await tick();
  return el;
}

const click = (init: MouseEventInit = {}) => new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, ...init });

describe('ui-item link', () => {
  it('asks before navigating, so an app router can keep the page', async () => {
    const el = await mount({ href: '/app/orders', label: 'Orders' });
    const onNavigate = vi.fn((event: Event) => event.preventDefault());
    el.addEventListener('navigate', onNavigate);
    const event = click();
    el.shadowRoot!.querySelector('a')!.dispatchEvent(event);
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect((onNavigate.mock.calls[0][0] as CustomEvent).detail.href).toBe('/app/orders');
    expect(event.defaultPrevented).toBe(true);
    el.remove();
  });

  it('lets the browser follow the link when nothing keeps the page, and leaves new-tab clicks alone', async () => {
    const el = await mount({ href: '/app/orders', label: 'Orders' });
    const onNavigate = vi.fn();
    el.addEventListener('navigate', onNavigate);
    const plain = click();
    el.shadowRoot!.querySelector('a')!.dispatchEvent(plain);
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(plain.defaultPrevented).toBe(false);
    const newTab = click({ metaKey: true });
    el.shadowRoot!.querySelector('a')!.dispatchEvent(newTab);
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(newTab.defaultPrevented).toBe(false);
    el.remove();
  });

  it('passes aria-current on to the link, and takes it away again', async () => {
    const el = await mount({ href: '/app', label: 'Dashboard', 'aria-current': 'page' });
    expect(el.shadowRoot!.querySelector('a')!.getAttribute('aria-current')).toBe('page');
    el.removeAttribute('aria-current');
    await tick();
    expect(el.shadowRoot!.querySelector('a')!.hasAttribute('aria-current')).toBe(false);
    el.remove();
  });

  it('a disabled link does nothing', async () => {
    const el = await mount({ href: '/app', label: 'Dashboard', disabled: '' });
    const onNavigate = vi.fn();
    el.addEventListener('navigate', onNavigate);
    const event = click();
    el.shadowRoot!.querySelector('a')!.dispatchEvent(event);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
    el.remove();
  });
});
