import { afterEach, describe, expect, it } from 'vitest';
import { findModalContainer, getOverlayHost, mountOverlay } from '../overlayHost';

// A popup an editor opens goes into the modal the editor sits in, so the modal's inertness or focus trap
// does not cut it off; anywhere else it still goes into document.body.

function editorIn(markup: string): HTMLElement {
  document.body.innerHTML = markup;
  return document.querySelector('.rte-content') as HTMLElement;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('getOverlayHost', () => {
  it('is document.body for an editor in no modal', () => {
    const editor = editorIn('<div><div class="rte-content" contenteditable="true"></div></div>');
    expect(getOverlayHost(editor)).toBe(document.body);
  });

  it('is a layer inside an aria-modal container (Bootstrap, MUI, Headless UI)', () => {
    const editor = editorIn('<div class="modal" aria-modal="true" role="dialog"><div class="rte-content"></div></div>');
    const host = getOverlayHost(editor);
    expect(host.parentElement).toBe(document.querySelector('.modal'));
    expect(host.hasAttribute('data-editora-overlay-layer')).toBe(true);
    expect(host.style.pointerEvents).toBe('none');
  });

  it('is a layer inside a role="dialog" container without aria-modal (Radix, shadcn)', () => {
    const editor = editorIn('<div role="dialog" id="content"><div class="rte-content"></div></div>');
    expect(getOverlayHost(editor).parentElement?.id).toBe('content');
  });

  it('prefers the modal over an inner role="dialog"', () => {
    const editor = editorIn(
      '<div aria-modal="true" id="modal"><div role="dialog"><div class="rte-content"></div></div></div>',
    );
    expect(findModalContainer(editor)?.id).toBe('modal');
  });

  it('finds a modal around a shadow root the editor is in', () => {
    document.body.innerHTML = '<div aria-modal="true" id="modal"><div id="host"></div></div>';
    const shadow = (document.getElementById('host') as HTMLElement).attachShadow({ mode: 'open' });
    shadow.innerHTML = '<div class="rte-content"></div>';
    expect(findModalContainer(shadow.querySelector('.rte-content'))?.id).toBe('modal');
  });

  it('puts the layer in a modal custom element’s own children, in the editor’s slot', () => {
    class ModalHost extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' }).innerHTML =
          '<div aria-modal="true" role="dialog"><slot name="content"></slot><slot></slot></div>';
      }
    }
    if (!customElements.get('test-modal-host')) customElements.define('test-modal-host', ModalHost);
    document.body.innerHTML =
      '<test-modal-host id="modal"><div slot="content"><div class="rte-content"></div></div></test-modal-host>';
    const host = getOverlayHost(document.querySelector('.rte-content'));
    expect(host.parentElement?.id).toBe('modal');
    expect(host.getAttribute('slot')).toBe('content');
    expect(host.assignedSlot?.name).toBe('content');
  });

  it('reuses one layer per modal', () => {
    const editor = editorIn('<div aria-modal="true"><div class="rte-content"></div></div>');
    expect(getOverlayHost(editor)).toBe(getOverlayHost(editor));
  });
});

describe('mountOverlay', () => {
  it('adds the popup to the body outside a modal, as before', () => {
    const editor = editorIn('<div class="rte-content"></div>');
    const popup = mountOverlay(document.createElement('div'), editor);
    expect(popup.parentElement).toBe(document.body);
    expect(popup.style.pointerEvents).toBe('');
  });

  it('adds the popup to the modal’s layer and lets it take clicks', () => {
    const editor = editorIn('<div aria-modal="true" id="modal"><div class="rte-content"></div></div>');
    const popup = mountOverlay(document.createElement('div'), editor);
    expect(popup.parentElement?.parentElement?.id).toBe('modal');
    expect(popup.style.pointerEvents).toBe('auto');
  });

  it('moves a popup that is shown again from an editor in another place', () => {
    document.body.innerHTML =
      '<div class="rte-content" id="plain"></div><div aria-modal="true" id="modal"><div class="rte-content" id="inside"></div></div>';
    const popup = document.createElement('div');
    mountOverlay(popup, document.getElementById('plain'));
    expect(popup.parentElement).toBe(document.body);
    mountOverlay(popup, document.getElementById('inside'));
    expect(popup.parentElement?.parentElement?.id).toBe('modal');
  });

  it('falls back to what has the focus when no anchor is given', () => {
    document.body.innerHTML = '<div aria-modal="true" id="modal"><button id="b">Link</button></div>';
    (document.getElementById('b') as HTMLButtonElement).focus();
    const popup = mountOverlay(document.createElement('div'));
    expect(popup.parentElement?.parentElement?.id).toBe('modal');
  });
});
