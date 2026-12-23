import type { Plugin } from '@editora/core';
import { editorRootOf } from '../../shared/dockedPanel';
import { getCleanEditorHTML } from '../../shared/editorOutput';
import { notify } from '../../shared/notify';
import { activeSelection, deepActiveElement } from '../../shared/shadowSelection';

/**
 * Version diff: compares the document with an earlier version of it, and shows what changed in the text, its
 * formatting and its structure. It compares two versions; keeping versions is up to the application.
 *
 * The comparison and its dialog are loaded when it is first opened.
 */

export type VersionDiffMode = 'word' | 'line';

export interface VersionDiffLabels {
  title?: string;
  baseline?: string;
  current?: string;
  noChanges?: string;
  loading?: string;
  tabInline?: string;
  tabSideBySide?: string;
  refresh?: string;
  setBaseline?: string;
  close?: string;
  mode?: string;
  ignoreWhitespace?: string;
  largeDocFallback?: string;
  /** Shown when `getBaselineHtml` fails. */
  loadError?: string;
  /** The choices for `mode`. */
  modeWord?: string;
  modeLine?: string;
  onlyChanges?: string;
  previousChange?: string;
  nextChange?: string;
}

export interface VersionDiffOpenArgs {
  baselineHtml?: string;
  mode?: VersionDiffMode;
  ignoreWhitespace?: boolean;
}

export interface VersionDiffPluginOptions {
  baselineHtml?: string;
  /** Loads the version to compare with. When it fails, the dialog says so and offers to try again. */
  getBaselineHtml?: (context: { editor: HTMLElement; editorRoot: HTMLElement }) => string | Promise<string>;
  /** `word` marks the words that changed; `line` shows a changed paragraph as removed and added whole. */
  mode?: VersionDiffMode;
  ignoreWhitespace?: boolean;
  maxTokens?: number;
  maxMatrixSize?: number;
  labels?: VersionDiffLabels;
}

const CONTENT_SELECTOR = '.rte-content, .editora-content';

/** A baseline somebody chose: `setVersionDiffBaseline` or the button in the dialog. */
const chosenBaselines = new WeakMap<HTMLElement, string>();
/** What the editor held when it was first used. Only a fallback: the `baselineHtml` option outranks it. */
const initialBaselines = new WeakMap<HTMLElement, string>();

function rememberInitial(content: HTMLElement): string {
  let initial = initialBaselines.get(content);
  if (initial === undefined) {
    initial = editorRootOf(content).getAttribute('data-initial-content') || getCleanEditorHTML(content);
    initialBaselines.set(content, initial);
  }
  return initial;
}

async function resolveBaseline(content: HTMLElement, options: VersionDiffPluginOptions, passed?: string): Promise<string> {
  if (typeof passed === 'string') return passed;
  if (typeof options.getBaselineHtml === 'function') {
    const loaded = await options.getBaselineHtml({ editor: content, editorRoot: editorRootOf(content) });
    if (typeof loaded === 'string') return loaded;
  }
  return chosenBaselines.get(content) ?? options.baselineHtml ?? rememberInitial(content);
}

function contentOf(context: unknown): HTMLElement | null {
  const { contentElement, editorElement } = (context ?? {}) as { contentElement?: unknown; editorElement?: unknown };
  if (contentElement instanceof HTMLElement) return contentElement;
  if (editorElement instanceof HTMLElement) {
    return editorElement.matches(CONTENT_SELECTOR) ? editorElement : editorElement.querySelector<HTMLElement>(CONTENT_SELECTOR);
  }
  return null;
}

/** Commands are called as (value, context), or as (context) from a toolbar button without a value. */
function readArgs(args: unknown[]): { value: unknown; content: HTMLElement | null } {
  const contextIndex = args.findIndex((arg) => contentOf(arg) !== null);
  const value = contextIndex === 0 ? undefined : args[0];
  if (contextIndex >= 0) return { value, content: contentOf(args[contextIndex]) };

  const commandRoot = (window as { __editoraCommandEditorRoot?: unknown }).__editoraCommandEditorRoot;
  if (commandRoot instanceof HTMLElement && commandRoot.isConnected) {
    const content = commandRoot.closest<HTMLElement>(CONTENT_SELECTOR) ?? editorRootOf(commandRoot).querySelector<HTMLElement>(CONTENT_SELECTOR);
    if (content) return { value, content };
  }
  const selection = activeSelection();
  const node = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).startContainer : null;
  const element = node instanceof Element ? node : node?.parentElement;
  return {
    value,
    content:
      element?.closest<HTMLElement>(CONTENT_SELECTOR) ??
      deepActiveElement()?.closest<HTMLElement>(CONTENT_SELECTOR) ??
      document.querySelector<HTMLElement>(CONTENT_SELECTOR),
  };
}

const loading = new WeakSet<HTMLElement>();

async function open(content: HTMLElement, options: VersionDiffPluginOptions, args: VersionDiffOpenArgs): Promise<void> {
  if (loading.has(content)) return;
  loading.add(content);
  try {
    const { openDiffDialog } = await import('./diffDialog');
    if (!content.isConnected) return;
    openDiffDialog({
      content,
      options,
      args,
      loadBaseline: () => resolveBaseline(content, options, args.baselineHtml),
      setBaseline: () => {
        const html = getCleanEditorHTML(content);
        chosenBaselines.set(content, html);
        return html;
      },
    });
  } catch (error) {
    console.error('[VersionDiffPlugin] Could not open the comparison:', error);
    notify('The comparison could not be loaded. Check your connection and try again.', 'error');
  } finally {
    loading.delete(content);
  }
}

// The content an editor starts with is noted the first time it is used, before anything in it changes.
let users = 0;
const onFirstUse = (event: Event) => {
  const target = event.composedPath?.()[0] ?? event.target;
  const content = target instanceof Element ? target.closest<HTMLElement>(CONTENT_SELECTOR) : null;
  if (content) rememberInitial(content);
};

export const VersionDiffPlugin = (options: VersionDiffPluginOptions = {}): Plugin => ({
  name: 'versionDiff',

  toolbar: [
    {
      id: 'versionDiff',
      label: 'Version Diff',
      command: 'openVersionDiff',
      icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><rect x="3.5" y="4.5" width="7" height="15" rx="1.5" stroke="currentColor" stroke-width="1.8"></rect><rect x="13.5" y="4.5" width="7" height="15" rx="1.5" stroke="currentColor" stroke-width="1.8"></rect><path d="M5.5 12h3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path><path d="M15.5 12h3m-1.5-1.5v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path></svg>',
    },
  ],

  commands: {
    openVersionDiff: (...args: unknown[]) => {
      const { value, content } = readArgs(args);
      if (!content) return false;
      void open(content, options, value && typeof value === 'object' ? (value as VersionDiffOpenArgs) : {});
      return true;
    },
    setVersionDiffBaseline: (...args: unknown[]) => {
      const { value, content } = readArgs(args);
      if (!content) return false;
      const html = typeof value === 'string' ? value : (value as { html?: unknown } | undefined)?.html;
      chosenBaselines.set(content, typeof html === 'string' ? html : getCleanEditorHTML(content));
      return true;
    },
  },

  keymap: {
    'Mod-Alt-Shift-h': 'openVersionDiff',
    F8: 'openVersionDiff',
  },

  init: () => {
    users += 1;
    if (users > 1) return;
    document.addEventListener('focusin', onFirstUse, true);
    document.addEventListener('beforeinput', onFirstUse, true);
  },

  destroy: () => {
    users = Math.max(0, users - 1);
    if (users > 0) return;
    document.removeEventListener('focusin', onFirstUse, true);
    document.removeEventListener('beforeinput', onFirstUse, true);
  },
});
