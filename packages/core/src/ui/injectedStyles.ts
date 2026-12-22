// The <style> elements Editora adds to a page: made here so that they carry the page's CSP nonce and reach editors
// inside shadow roots.
//
// - A page whose Content-Security-Policy has no 'unsafe-inline' for styles blocks a <style> without its nonce:
//   dialogs and panels showed unstyled. The nonce comes from setStyleNonce(), from <editora-editor nonce="...">,
//   or from <meta property="csp-nonce" nonce="..."> (the tag Vite reads).
// - Styles added to document.head do not reach into a shadow root, so an editor inside a web component had its
//   panels unstyled. A shadow root an editor sits in is registered with shareStylesWith(), and gets a copy of
//   every style made here, those added later included.
//
// The state lives on globalThis under Symbol.for keys, so the copies of this file in @editora/core and
// @editora/plugins share it. A copy of packages/plugins/shared/injectedStyles.ts: keep the two the same.

/** `instanceof ShadowRoot` throws where ShadowRoot is not defined (older jsdom, some test setups). */
const isShadowRoot = (node: unknown): node is ShadowRoot =>
  typeof ShadowRoot !== 'undefined' && node instanceof ShadowRoot;

export const EDITORA_STYLE_ATTR = 'data-editora-style';

interface SharedState {
  nonce?: string;
  roots: Set<ShadowRoot>;
  copies: WeakMap<HTMLStyleElement, Map<ShadowRoot, HTMLStyleElement>>;
  observer?: MutationObserver;
  /** Watching for style attributes the policy blocks (see watchBlockedStyleAttributes). */
  watching?: boolean;
  strict?: boolean;
  attributeObserver?: MutationObserver;
}

function state(): SharedState {
  const key = Symbol.for('editora.injectedStyles');
  const holder = globalThis as unknown as Record<symbol, SharedState | undefined>;
  return (holder[key] ??= { roots: new Set(), copies: new WeakMap() });
}

function metaNonce(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const meta = document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]');
  return meta ? meta.nonce || meta.getAttribute('nonce') || meta.getAttribute('content') || undefined : undefined;
}

/** The nonce Editora's styles carry: the one set with setStyleNonce(), else the page's csp-nonce meta tag. */
export function getStyleNonce(): string | undefined {
  return state().nonce || metaNonce();
}

/**
 * Sets the nonce of the page's Content-Security-Policy for the styles Editora adds. Styles added before it was
 * known (and so blocked) are added again with it.
 */
export function setStyleNonce(nonce: string | null | undefined): void {
  const shared = state();
  const next = nonce || undefined;
  if (shared.nonce === next) return;
  shared.nonce = next;
  if (!next || typeof document === 'undefined') return;
  watchBlockedStyleAttributes();
  document.querySelectorAll<HTMLStyleElement>(`style[${EDITORA_STYLE_ATTR}]`).forEach((style) => {
    if (style.nonce === next) return;
    const again = style.cloneNode(true) as HTMLStyleElement;
    again.nonce = next;
    style.replaceWith(again);
  });
}

/** A <style> element for Editora's CSS: marked as Editora's and carrying the page's nonce. */
export function createStyleElement(): HTMLStyleElement {
  const style = document.createElement('style');
  style.setAttribute(EDITORA_STYLE_ATTR, '');
  const nonce = getStyleNonce();
  if (nonce) style.nonce = nonce;
  watchBlockedStyleAttributes();
  return style;
}

/** Marks a popup (dialog, panel, menu) as Editora's own UI. */
export const EDITORA_UI_ATTR = 'data-editora-popup';
const EDITORA_UI_SELECTOR = `[${EDITORA_UI_ATTR}], editora-editor, [data-editora-editor], [data-editora-overlay-layer]`;

function isEditoraUi(element: Element): boolean {
  // The text being edited is the page's content: the page's policy decides about its style attributes.
  if (element.closest('[contenteditable="true"]')) return false;
  return Boolean(element.closest(EDITORA_UI_SELECTOR));
}

function reapplyStyleAttribute(element: Element): void {
  const declared = element.getAttribute('style');
  // Setting the declarations through the CSSOM is not subject to the policy; parsing the attribute was.
  if (declared && element instanceof HTMLElement && element.style.cssText !== declared) element.style.cssText = declared;
}

function reapplyWithin(node: Node): void {
  if (!(node instanceof Element) || !isEditoraUi(node)) return;
  if (node.hasAttribute('style')) reapplyStyleAttribute(node);
  node.querySelectorAll('[style]').forEach((element) => {
    if (!element.closest('[contenteditable="true"]')) reapplyStyleAttribute(element);
  });
}

function startStrictMode(): void {
  const shared = state();
  if (shared.strict || typeof MutationObserver === 'undefined') return;
  shared.strict = true;
  reapplyWithin(document.body);
  document.querySelectorAll(EDITORA_UI_SELECTOR).forEach((element) => reapplyWithin(element));
  shared.attributeObserver = new MutationObserver((records) => {
    records.forEach((record) => record.addedNodes.forEach((node) => reapplyWithin(node)));
  });
  shared.attributeObserver.observe(document.body, { childList: true, subtree: true });
}

/**
 * A policy without 'unsafe-inline' for styles also blocks style="..." attributes, which Editora's dialogs and
 * panels use in their markup: a hidden element showed, a layout fell apart. Where a nonce is in use (a nonce in
 * style-src always blocks them) or the browser reports one blocked, the declarations of Editora's own elements are
 * set again through the CSSOM. Elements inside the text being edited are left to the page's policy.
 */
export function watchBlockedStyleAttributes(): void {
  if (typeof document === 'undefined' || !document.body) return;
  const shared = state();
  if (!shared.watching) {
    shared.watching = true;
    document.addEventListener(
      'securitypolicyviolation',
      (event) => {
        const target = event.target;
        const isAttribute =
          event.violatedDirective === 'style-src-attr' ||
          // Browsers that do not split the directive report a blocked attribute as style-src, on the element.
          (event.violatedDirective === 'style-src' && target instanceof Element && target.hasAttribute('style'));
        if (!isAttribute) return;
        if (target instanceof Element && isEditoraUi(target)) reapplyStyleAttribute(target);
        startStrictMode();
      },
      true,
    );
  }
  if (getStyleNonce()) startStrictMode();
}

function copyInto(root: ShadowRoot, style: HTMLStyleElement): void {
  const shared = state();
  let perRoot = shared.copies.get(style);
  if (!perRoot) {
    perRoot = new Map();
    shared.copies.set(style, perRoot);
  }
  const existing = perRoot.get(root);
  if (existing?.isConnected && existing.parentNode === root) {
    if (existing.textContent !== style.textContent) existing.textContent = style.textContent;
    return;
  }
  const copy = style.cloneNode(true) as HTMLStyleElement;
  copy.removeAttribute('id');
  copy.nonce = style.nonce;
  // Before the root's own styles, so the component's CSS can still override Editora's.
  root.insertBefore(copy, root.firstChild);
  perRoot.set(root, copy);
}

function syncAll(): void {
  const shared = state();
  const styles = Array.from(document.querySelectorAll<HTMLStyleElement>(`style[${EDITORA_STYLE_ATTR}]`)).filter(
    (style) => !isShadowRoot(style.getRootNode?.()),
  );
  for (const root of Array.from(shared.roots)) {
    if (!root.host.isConnected) continue;
    styles.forEach((style) => copyInto(root, style));
  }
}

/**
 * Shares Editora's styles with a shadow root an editor sits in, now and as more are added. Returns the function
 * that stops sharing.
 */
export function shareStylesWith(root: ShadowRoot): () => void {
  const shared = state();
  if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return () => {};
  shared.roots.add(root);
  if (!shared.observer) {
    shared.observer = new MutationObserver((records) => {
      if (
        records.some(
          (record) =>
            Array.from(record.addedNodes).some((node) => node instanceof HTMLStyleElement || node instanceof Text) ||
            (record.target instanceof HTMLStyleElement && record.target.hasAttribute(EDITORA_STYLE_ATTR)) ||
            record.target.parentNode instanceof HTMLStyleElement,
        )
      ) {
        syncAll();
      }
    });
    shared.observer.observe(document.head, { childList: true, subtree: true, characterData: true });
  }
  syncAll();
  return () => {
    shared.roots.delete(root);
  };
}

/** Shares Editora's styles with the shadow root `node` is in, if any. */
export function shareStylesWithRootOf(node: Node | null | undefined): () => void {
  const root = node?.getRootNode?.();
  return isShadowRoot(root) ? shareStylesWith(root) : () => {};
}
