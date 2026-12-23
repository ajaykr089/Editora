import type { CheckOptions } from '@editora/content-a11y';
import type { Plugin } from '@editora/core';
import { editorRootOf } from '../../shared/dockedPanel';
import { notify } from '../../shared/notify';
import { activeSelection, deepActiveElement } from '../../shared/shadowSelection';

/**
 * Accessibility checker: a panel beside the text that lists problems, shows where each one is and offers fixes.
 *
 * The checks are `@editora/content-a11y`'s, the same ones its command line and server API run. Every fix is one undo
 * step and reaches the host through the editor's change event. The panel never says that content "meets WCAG": no
 * automated check can know that.
 *
 * The rules and the panel are loaded when the checker is first opened.
 */

export type A11yCheckerPluginOptions = Omit<CheckOptions, 'parse'>;

const CONTENT_SELECTOR = '.rte-content, .editora-content';

function resolveContent(args: unknown[]): HTMLElement | null {
  for (const arg of args) {
    const content = (arg as { contentElement?: unknown } | null | undefined)?.contentElement;
    if (content instanceof HTMLElement) return content;
  }
  const commandRoot = (window as { __editoraCommandEditorRoot?: unknown }).__editoraCommandEditorRoot;
  if (commandRoot instanceof HTMLElement && commandRoot.isConnected) {
    const editor = editorRootOf(commandRoot);
    const content = commandRoot.closest<HTMLElement>(CONTENT_SELECTOR) ?? editor.querySelector<HTMLElement>(CONTENT_SELECTOR);
    if (content) return content;
  }
  const selection = activeSelection();
  const node = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).startContainer : null;
  const element = node instanceof Element ? node : node?.parentElement;
  return (
    element?.closest<HTMLElement>(CONTENT_SELECTOR) ??
    deepActiveElement()?.closest<HTMLElement>(CONTENT_SELECTOR) ??
    document.querySelector<HTMLElement>(CONTENT_SELECTOR)
  );
}

const loading = new WeakSet<HTMLElement>();

async function toggle(content: HTMLElement, options: A11yCheckerPluginOptions): Promise<void> {
  if (loading.has(content)) return;
  loading.add(content);
  try {
    const { toggleChecker } = await import('./checkerPanel');
    if (content.isConnected) toggleChecker(content, options);
  } catch (error) {
    console.error('[A11yCheckerPlugin] Could not open the accessibility checker:', error);
    notify('The accessibility checker could not be loaded. Check your connection and try again.', 'error');
  } finally {
    loading.delete(content);
  }
}

export const A11yCheckerPlugin = (options: A11yCheckerPluginOptions = {}): Plugin => ({
  name: 'a11yChecker',

  toolbar: [
    {
      label: 'Accessibility',
      command: 'toggleA11yChecker',
      icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false"><circle cx="12" cy="4.5" r="1.8"></circle><path d="M5 8.5l7 1.5 7-1.5M12 10v5M9 21l3-6 3 6"></path></svg>',
      shortcut: 'Mod-Shift-Alt-a',
    },
  ],

  commands: {
    toggleA11yChecker: (...args: unknown[]) => {
      const content = resolveContent(args);
      if (!content) return false;
      void toggle(content, options);
      return true;
    },
  },

  keymap: {
    'Mod-Shift-Alt-a': 'toggleA11yChecker',
  },
});
