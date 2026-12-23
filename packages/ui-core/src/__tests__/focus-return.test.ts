import { afterEach, describe, expect, it } from 'vitest';
import '../components/ui-button';
import '../components/ui-dialog';
import '../components/ui-alert-dialog';
import '../components/ui-drawer';
import { deepActiveElement, focusReturnTarget, rememberFocus } from '../primitives/focus-scope';

const wait = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

async function button(): Promise<{ host: HTMLElement; inner: HTMLElement }> {
  const host = document.createElement('ui-button');
  host.textContent = 'Open';
  document.body.appendChild(host);
  await wait();
  return { host, inner: host.shadowRoot!.querySelector('button')! };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('focus after an overlay closes', () => {
  it('focus() on ui-button focuses the button in it', async () => {
    const { host, inner } = await button();
    host.focus();
    expect(document.activeElement).toBe(host);
    expect(host.shadowRoot!.activeElement).toBe(inner);
  });

  it('focus() on a disabled ui-button does nothing', async () => {
    const { host } = await button();
    host.setAttribute('disabled', '');
    await wait();
    host.focus();
    expect(document.activeElement).toBe(document.body);
  });

  for (const tag of ['ui-dialog', 'ui-alert-dialog', 'ui-drawer']) {
    it(`${tag} gives focus back to the ui-button that opened it`, async () => {
      const { inner } = await button();
      const overlay = document.createElement(tag);
      overlay.innerHTML = '<button>Inside</button>';
      document.body.appendChild(overlay);
      await wait();
      inner.focus();
      overlay.setAttribute('open', '');
      await wait();
      overlay.removeAttribute('open');
      await wait(400);
      expect(deepActiveElement()).toBe(inner);
    });
  }

  it('falls back to the component when its control was rendered again meanwhile', async () => {
    const { host, inner } = await button();
    inner.focus();
    const remembered = rememberFocus();
    expect(remembered).toBe(inner);
    inner.replaceWith(inner.cloneNode(true));
    const target = focusReturnTarget(remembered);
    expect(target).toBe(host);
    target!.focus();
    expect(host.shadowRoot!.activeElement?.tagName).toBe('BUTTON');
  });
});
