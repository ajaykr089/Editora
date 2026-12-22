import type { Plugin } from '@editora/core';
import { commandContent, EDITOR_ROOT, soleEditor } from '../../shared/editorPlugins';
import { createStyleElement } from '../../shared/injectedStyles';

/**
 * Fullscreen: the editor fills the browser window (it does not use the browser's own full screen, which asks for
 * permission and hides the address bar). Everything is done with classes, so an editor keeps its own inline styles.
 */

const FULLSCREEN_CLASS = 'rte-fullscreen-active';
const PAGE_CLASS = 'fullscreen-active';
const STYLE_ID = 'rte-fullscreen-styles';
const DIALOG = '[role="dialog"][aria-modal="true"], [role="alertdialog"], [role="listbox"], [role="menu"]';

const CSS = `
  .${FULLSCREEN_CLASS} {
    position: fixed !important; inset: 0 !important; z-index: 9999 !important; display: flex !important; flex-direction: column !important;
    width: 100% !important; height: 100% !important; max-width: none !important; max-height: none !important; min-height: 0 !important;
    margin: 0 !important; border-radius: 0 !important; box-shadow: none !important; background: var(--rte-color-bg-primary, #ffffff);
  }
  .${FULLSCREEN_CLASS} > :is(.rte-toolbar-wrapper, .rte-toolbar, .editora-toolbar) { flex: none; }
  .${FULLSCREEN_CLASS} :is(.rte-content, .editora-content) { flex: 1 1 auto; min-height: 0 !important; max-height: none !important; height: auto !important; overflow: auto !important; }
  .${PAGE_CLASS} { overflow: hidden !important; }
`;

/** The editor that fills the window: there can be only one. */
let current: HTMLElement | null = null;

const markButtons = (editor: HTMLElement, active: boolean): void => {
  editor.querySelectorAll<HTMLElement>('[data-command="toggleFullscreen"]').forEach((button) => {
    button.classList.toggle('active', active);
    button.setAttribute('data-active', String(active));
    button.setAttribute('aria-pressed', String(active));
  });
};

const onKeyDown = (event: KeyboardEvent): void => {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  // Escape belongs to an open dialog or menu first.
  if (Array.from(document.querySelectorAll(DIALOG)).some((dialog) => dialog.getClientRects().length > 0)) return;
  event.preventDefault();
  exitFullscreen();
};

const enter = (editor: HTMLElement): void => {
  exitFullscreen();
  if (!document.getElementById(STYLE_ID)) {
    const style = createStyleElement();
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  current = editor;
  editor.classList.add(FULLSCREEN_CLASS);
  document.documentElement.classList.add(PAGE_CLASS);
  markButtons(editor, true);
  window.addEventListener('keydown', onKeyDown);
};

/** Leave full screen. With an editor, only if that is the one that fills the window. */
export const exitFullscreen = (editorElement?: HTMLElement): void => {
  if (!current || (editorElement && editorElement !== current)) return;
  current.classList.remove(FULLSCREEN_CLASS);
  document.documentElement.classList.remove(PAGE_CLASS);
  window.removeEventListener('keydown', onKeyDown);
  markButtons(current, false);
  current = null;
};

export const isFullscreenActive = (editorElement: HTMLElement): boolean => editorElement === current;

/** Turn full screen on or off for an editor (default: the one being worked in). */
export const toggleFullscreen = (editorElement?: HTMLElement): boolean => {
  const editor = editorElement instanceof HTMLElement ? editorElement : commandContent()?.closest<HTMLElement>(EDITOR_ROOT) ?? soleEditor(EDITOR_ROOT);
  if (!editor) return false;
  if (isFullscreenActive(editor)) exitFullscreen();
  else enter(editor);
  return true;
};

export const FullscreenPlugin = (): Plugin => ({
  name: 'fullscreen',

  toolbar: [
    {
      label: 'Fullscreen',
      command: 'toggleFullscreen',
      type: 'button',
      icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg>',
    },
  ],

  commands: {
    toggleFullscreen: (value?: unknown, context?: { editorElement?: unknown; contentElement?: unknown }) =>
      toggleFullscreen(value instanceof HTMLElement ? value : commandContent(context)?.closest<HTMLElement>(EDITOR_ROOT) ?? undefined),
  },

  // F11 is the browser's own full screen on Windows and Linux, and Show Desktop on a Mac.
  keymap: {
    'Mod-Alt-Shift-f': 'toggleFullscreen',
  },

  // An editor taken away while it fills the window must not leave the page locked.
  destroy: () => {
    window.setTimeout(() => {
      if (current && !current.isConnected) exitFullscreen();
    });
  },
});
