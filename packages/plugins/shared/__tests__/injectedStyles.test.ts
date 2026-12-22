import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createStyleElement, getStyleNonce, setStyleNonce, shareStylesWith } from '../injectedStyles';

const KEY = Symbol.for('editora.injectedStyles');
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  delete (globalThis as any)[KEY];
});

afterEach(() => {
  (globalThis as any)[KEY]?.observer?.disconnect();
  (globalThis as any)[KEY]?.attributeObserver?.disconnect();
  delete (globalThis as any)[KEY];
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

function addStyle(id: string, css: string): HTMLStyleElement {
  const style = createStyleElement();
  style.id = id;
  style.textContent = css;
  document.head.appendChild(style);
  return style;
}

describe('the styles Editora adds', () => {
  it('are marked as Editora’s', () => {
    expect(addStyle('a', '.x{}').hasAttribute('data-editora-style')).toBe(true);
  });

  it('carry the nonce of the page’s csp-nonce meta tag', () => {
    document.head.innerHTML = '<meta property="csp-nonce" nonce="from-meta">';
    expect(getStyleNonce()).toBe('from-meta');
    expect(addStyle('a', '.x{}').nonce).toBe('from-meta');
  });

  it('carry the nonce set with setStyleNonce, and those added before it are added again with it', () => {
    const early = addStyle('early', '.early{}');
    expect(early.nonce).toBe('');
    setStyleNonce('set-later');
    const again = document.getElementById('early') as HTMLStyleElement;
    expect(again).not.toBe(early);
    expect(again.nonce).toBe('set-later');
    expect(again.textContent).toBe('.early{}');
    expect(addStyle('late', '.late{}').nonce).toBe('set-later');
  });

  it('are shared between the copies of this module through one global', () => {
    setStyleNonce('shared');
    expect((globalThis as any)[KEY].nonce).toBe('shared');
  });
});

describe('shareStylesWith', () => {
  function shadowRoot(): ShadowRoot {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<style id="own">.own{}</style><div class="rte-content"></div>';
    return root;
  }
  const copies = (root: ShadowRoot) =>
    Array.from(root.querySelectorAll('style[data-editora-style]')).map((style) => style.textContent);

  it('copies the styles already added into the shadow root, before its own', () => {
    addStyle('one', '.one{}');
    const root = shadowRoot();
    shareStylesWith(root);
    expect(copies(root)).toEqual(['.one{}']);
    expect(root.firstElementChild?.hasAttribute('data-editora-style')).toBe(true);
    expect(root.querySelector('#own')).toBeTruthy();
  });

  it('copies styles added later, and follows changes to their text', async () => {
    const root = shadowRoot();
    shareStylesWith(root);
    const style = addStyle('later', '.later{}');
    await settle();
    expect(copies(root)).toEqual(['.later{}']);
    style.textContent = '.later{color:red}';
    await settle();
    expect(copies(root)).toEqual(['.later{color:red}']);
  });

  it('leaves the page’s own styles alone', async () => {
    const root = shadowRoot();
    shareStylesWith(root);
    const pageStyle = document.createElement('style');
    pageStyle.textContent = '.page{}';
    document.head.appendChild(pageStyle);
    await settle();
    expect(copies(root)).toEqual([]);
  });

  it('stops when asked', async () => {
    const root = shadowRoot();
    const stop = shareStylesWith(root);
    stop();
    addStyle('after', '.after{}');
    await settle();
    expect(copies(root)).toEqual([]);
  });
});
