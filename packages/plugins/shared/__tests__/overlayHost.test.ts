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

describe('a popup whose editor leaves the page', () => {
  // One timer turn first: the cleanup's own setTimeout(0) is queued by then, so the 20 ms wait starts after it. A
  // single 20 ms timer, queued before it, now and then fired first under load.
  const settle = () =>
    new Promise((resolve) => setTimeout(resolve, 0)).then(() => new Promise((resolve) => setTimeout(resolve, 20)));
  const editorRoot = () => {
    document.body.innerHTML = '<div data-editora-editor id="ed"><div class="rte-content" contenteditable="true"></div></div>';
    return document.getElementById('ed') as HTMLElement;
  };
  const shown = (popup: HTMLElement) => {
    // jsdom has no layout: report a box so the popup counts as showing.
    popup.getClientRects = () => [new DOMRect(0, 0, 10, 10)] as unknown as DOMRectList;
    return popup;
  };

  it('is closed with its own close button, and the page does not see the click', async () => {
    const root = editorRoot();
    const popup = shown(document.createElement('div'));
    popup.innerHTML = '<button type="button" aria-label="Close dialog">×</button>';
    shown(popup.querySelector('button')!).addEventListener('click', () => popup.remove());
    mountOverlay(popup, root.querySelector('.rte-content'));
    let pageSawClick = false;
    document.addEventListener('click', () => (pageSawClick = true));
    root.remove();
    await settle();
    expect(popup.isConnected).toBe(false);
    expect(pageSawClick).toBe(false);
  });

  it('is closed with Escape when it has no close button, and the page does not see the key', async () => {
    const root = editorRoot();
    const popup = shown(document.createElement('div'));
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        popup.remove();
        document.removeEventListener('keydown', onEscape, true);
      }
    };
    document.addEventListener('keydown', onEscape, true);
    mountOverlay(popup, root.querySelector('.rte-content'));
    let pageSawEscape = false;
    document.addEventListener('keydown', () => (pageSawEscape = true));
    root.remove();
    await settle();
    expect(popup.isConnected).toBe(false);
    expect(pageSawEscape).toBe(false);
  });

  it('is removed when it is a dialog nothing closes', async () => {
    const root = editorRoot();
    const popup = shown(document.createElement('div'));
    popup.setAttribute('role', 'dialog');
    mountOverlay(popup, root.querySelector('.rte-content'));
    root.remove();
    await settle();
    expect(popup.isConnected).toBe(false);
  });

  it('is hidden, not removed, when a plugin reuses it, and shows again when opened next', async () => {
    const root = editorRoot();
    const popup = shown(document.createElement('div'));
    popup.className = 'toolbar';
    mountOverlay(popup, root.querySelector('.rte-content'));
    root.remove();
    await settle();
    expect(popup.isConnected).toBe(true);
    expect(popup.style.display).toBe('none');
    document.body.insertAdjacentHTML('beforeend', '<div data-editora-editor><div class="rte-content" id="other"></div></div>');
    mountOverlay(popup, document.getElementById('other'));
    expect(popup.style.display).toBe('');
  });

  it('stays open when its editor is only moved', async () => {
    const root = editorRoot();
    const popup = shown(document.createElement('div'));
    popup.setAttribute('role', 'dialog');
    mountOverlay(popup, root.querySelector('.rte-content'));
    const box = document.createElement('section');
    document.body.appendChild(box);
    box.appendChild(root);
    await settle();
    expect(popup.isConnected).toBe(true);
  });
});

describe('the font of a popup', () => {
  const editorWithFont = () => {
    document.body.style.fontFamily = 'Times';
    const root = document.createElement('editora-editor');
    root.innerHTML = '<div class="rte-content" contenteditable="true" style="font-family: Inter, sans-serif"><p>x</p></div>';
    document.body.appendChild(root);
    return root.querySelector('p') as HTMLElement;
  };
  afterEach(() => {
    document.body.style.fontFamily = '';
  });

  it('is the editor’s, not the host page’s, when the popup sets none', () => {
    const popup = mountOverlay(document.createElement('div'), editorWithFont());
    expect(getComputedStyle(popup).fontFamily).toBe('Inter, sans-serif');
  });

  it('is the popup’s own when it sets one', () => {
    const popup = document.createElement('div');
    popup.className = 'own-font';
    const style = document.createElement('style');
    style.textContent = '.own-font { font-family: Georgia; }';
    document.head.appendChild(style);
    mountOverlay(popup, editorWithFont());
    expect(getComputedStyle(popup).fontFamily).toBe('Georgia');
    style.remove();
  });
});
