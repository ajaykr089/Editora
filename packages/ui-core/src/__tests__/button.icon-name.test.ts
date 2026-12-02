import { describe, expect, it } from 'vitest';
import '../components/ui-button';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// The icon attribute draws a picture only. Chromium reads a named role="img" inside the icon's
// shadow root even under aria-hidden on the host, so a cart icon turned the link "All orders"
// into "cart All orders". The icon must render as decorative, with no name of its own.
describe('ui-button icon attribute', () => {
  for (const attrs of [{ icon: 'cart', href: '/app/orders' }, { icon: 'logout' }] as Record<string, string>[]) {
    it(`keeps the icon name out of the accessible name (${attrs.href ? 'link' : 'button'})`, async () => {
      const el = document.createElement('ui-button');
      for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
      el.textContent = 'All orders';
      document.body.appendChild(el);
      await tick();
      const icon = el.shadowRoot!.querySelector('ui-icon')!;
      expect(icon).not.toBeNull();
      expect(icon.hasAttribute('decorative')).toBe(true);
      await tick();
      const glyph = icon.shadowRoot!.querySelector('.icon')!;
      expect(glyph.getAttribute('role')).not.toBe('img');
      expect(glyph.hasAttribute('aria-label')).toBe(false);
      expect(glyph.getAttribute('aria-hidden')).toBe('true');
      el.remove();
    });
  }
});
