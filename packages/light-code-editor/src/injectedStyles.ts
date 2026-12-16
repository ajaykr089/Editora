// The <style> elements the code editor adds to a page carry the page's CSP nonce, and are marked so that an
// Editora editor inside a shadow root gets a copy of them. The nonce is the one @editora/core and @editora/plugins
// share (setStyleNonce(), <editora-editor nonce>, the React nonce prop), else the page's
// <meta property="csp-nonce" nonce="...">. See packages/plugins/shared/injectedStyles.ts.

function styleNonce(): string | undefined {
  const shared = (globalThis as unknown as Record<symbol, { nonce?: string } | undefined>)[
    Symbol.for('editora.injectedStyles')
  ];
  if (shared?.nonce) return shared.nonce;
  if (typeof document === 'undefined') return undefined;
  const meta = document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]');
  return meta ? meta.nonce || meta.getAttribute('nonce') || meta.getAttribute('content') || undefined : undefined;
}

export function createStyleElement(): HTMLStyleElement {
  const style = document.createElement('style');
  style.setAttribute('data-editora-style', '');
  const nonce = styleNonce();
  if (nonce) style.nonce = nonce;
  return style;
}
