import type { Plugin } from '@editora/core';
import { editorRootOf } from '../../shared/dockedPanel';
import { notify } from '../../shared/notify';
import { activeSelection, deepActiveElement } from '../../shared/shadowSelection';
import type { SpellCheckDictionarySource } from './dictionary';

/**
 * Spell check: underlines misspelled words and lists them in a panel beside the text, with suggestions.
 *
 * Everything happens in the browser; no text is sent anywhere. The dictionary and the panel are loaded when spell check
 * is first opened. Checking never changes the document; choosing a suggestion does, as one undo step.
 */
export interface SpellCheckPluginOptions {
  /** Words to accept as well: product names, terms of the trade. */
  words?: Iterable<string>;
  /**
   * Another dictionary in place of the built-in English one: a list of correct words with the commonest first, an object
   * with `has(word)` and `suggest(word)`, or a function that loads either.
   */
  dictionary?: SpellCheckDictionarySource | (() => SpellCheckDictionarySource | Promise<SpellCheckDictionarySource>);
  /** The language of the dictionary. Text marked with another `lang` is not checked. Default `'en'`. */
  language?: string;
  /** Where "Add to dictionary" keeps words in localStorage; `null` to keep them only until the page is reloaded. */
  storageKey?: string | null;
  /** Called with each word added to the dictionary, for example to save it for the user's other devices. */
  onAddWord?: (word: string) => void;
}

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

async function toggle(content: HTMLElement, options: SpellCheckPluginOptions): Promise<void> {
  if (loading.has(content)) return;
  loading.add(content);
  try {
    const { toggleSpellPanel } = await import('./spellPanel');
    if (content.isConnected) await toggleSpellPanel(content, options);
  } catch (error) {
    console.error('[SpellCheckPlugin] Could not open spell check:', error);
    notify('Spell check could not be loaded. Check your connection and try again.', 'error');
  } finally {
    loading.delete(content);
  }
}

export const SpellCheckPlugin = (options: SpellCheckPluginOptions = {}): Plugin => ({
  name: 'spellCheck',

  toolbar: [
    {
      label: 'Spell Check',
      command: 'toggleSpellCheck',
      icon: '<svg width="24px" height="24px" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><g stroke-width="0"></g><g stroke-linecap="round" stroke-linejoin="round"></g><g> <path d="M3 12.5L3.84375 9.5M3.84375 9.5L5 5.38889C5 5.38889 5.25 4.5 6 4.5C6.75 4.5 7 5.38889 7 5.38889L8.15625 9.5M3.84375 9.5H8.15625M9 12.5L8.15625 9.5M13 16.8333L15.4615 19.5L21 13.5M12 8.5H15C16.1046 8.5 17 7.60457 17 6.5C17 5.39543 16.1046 4.5 15 4.5H12V8.5ZM12 8.5H16C17.1046 8.5 18 9.39543 18 10.5C18 11.6046 17.1046 12.5 16 12.5H12V8.5Z" stroke="#000000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path> </g></svg>',
      shortcut: 'F7',
    },
  ],

  commands: {
    toggleSpellCheck: (...args: unknown[]) => {
      const content = resolveContent(args);
      if (!content) return false;
      void toggle(content, options);
      return true;
    },
  },

  keymap: {
    F7: 'toggleSpellCheck',
  },
});
