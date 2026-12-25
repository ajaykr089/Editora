import type { Plugin } from '@editora/core';
import { commandContent } from '../../shared/editorPlugins';
import { notify } from '../../shared/notify';
import type { LinkIssueKind } from './analyze';
import type { LinkCheckResult, LinkReason } from './types';

/**
 * Link checker: a panel beside the text that lists links that do not work, shows where they are, and changes or
 * removes them. The panel is loaded when it is first opened.
 */

export interface LinkCheckerLabels {
  name: string;
  issues: Record<LinkIssueKind | 'broken' | 'moved' | 'unknown', string>;
  /** Added to `broken` and `unknown`. */
  reasons: Record<LinkReason, string>;
  /** The link's own words. */
  text: (text: string, count: number) => string;
  noText: string;
  address: string;
  change: string;
  /** Puts the suggested address in place of the wrong one. */
  use: (address: string) => string;
  removeLink: string;
  open: string;
  checkAgain: string;
  checking: (done: number, total: number) => string;
  summary: (problems: number, links: number) => string;
  none: string;
  noneHelp: string;
  noLinks: string;
  /** When no `check` is set. */
  notVisited: string;
  checkFailed: string;
  fixed: string;
}

export type LinkCheck = (urls: string[], options: { signal: AbortSignal }) => Promise<LinkCheckResult[]>;

export interface LinkCheckerPluginOptions {
  /**
   * Finds out whether addresses on the web work, which a web page is not allowed to do itself. Either the address of
   * an endpoint on your server that takes `{ urls }` and answers `{ results }` (`@editora/link-checker/server` has
   * one), or a function. Without it the panel finds the problems that show in the document alone.
   */
  check?: string | LinkCheck;
  /** Where the document will be published. With it, addresses such as /pricing are checked too. */
  baseUrl?: string;
  /** Text for other languages. */
  labels?: Partial<LinkCheckerLabels>;
}

export const DEFAULT_LABELS: LinkCheckerLabels = {
  name: 'Link checker',
  issues: {
    empty: 'This link has no address',
    address: 'This is not a complete web address',
    unsafe: 'This link runs code instead of opening a page',
    anchor: 'Nothing in this document has this name',
    local: 'This only works on your own computer or network',
    contact: 'This email address or phone number is not complete',
    broken: 'This link is broken',
    moved: 'This page has moved to a new address',
    unknown: 'This link could not be checked',
  },
  reasons: {
    'not-found': 'the page was not found',
    'no-site': 'there is no site with this name',
    refused: 'the site does not accept connections',
    certificate: 'the site’s security certificate is not valid',
    timeout: 'the site took too long to answer',
    denied: 'the site does not allow it',
    'site-error': 'the site has a problem at the moment',
    private: 'the address is not on the public internet',
    failed: 'the site could not be reached',
  },
  text: (text, count) => (count > 1 ? `“${text}” and ${count - 1} more` : `“${text}”`),
  noText: 'No text',
  address: 'Address',
  change: 'Change',
  use: (address) => `Use ${address}`,
  removeLink: 'Remove link',
  open: 'Open in a new tab',
  checkAgain: 'Check again',
  checking: (done, total) => `Checking ${done} of ${total} addresses…`,
  summary: (problems, links) => `${problems === 1 ? '1 problem' : `${problems} problems`} in ${links === 1 ? '1 link' : `${links} links`}`,
  none: 'No problems found',
  noneHelp: 'Every link has an address that can work.',
  noLinks: 'There are no links in this document.',
  notVisited: 'Addresses are read, not visited: a page that no longer exists is not found this way.',
  checkFailed: 'The addresses could not be visited just now. Try again later.',
  fixed: 'Done.',
};

const loading = new WeakSet<HTMLElement>();

async function toggle(content: HTMLElement, options: LinkCheckerPluginOptions): Promise<void> {
  if (loading.has(content)) return;
  loading.add(content);
  try {
    const { toggleLinkPanel } = await import('./linkPanel');
    if (content.isConnected) toggleLinkPanel(content, options, { ...DEFAULT_LABELS, ...options.labels });
  } catch (error) {
    console.error('[LinkCheckerPlugin] Could not open the link checker:', error);
    notify('The link checker could not be loaded. Check your connection and try again.', 'error');
  } finally {
    loading.delete(content);
  }
}

export const LinkCheckerPlugin = (options: LinkCheckerPluginOptions = {}): Plugin => ({
  name: 'linkChecker',

  toolbar: [
    {
      label: options.labels?.name ?? DEFAULT_LABELS.name,
      command: 'toggleLinkChecker',
      icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11.6 6.7"/><path d="M13 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 4.5 6.5"/><path d="M13.5 19l2 2 4.5-4.5"/></svg>',
    },
  ],

  commands: {
    toggleLinkChecker: (...args: unknown[]) => {
      const context = args.find((arg) => typeof arg === 'object' && arg !== null && ('contentElement' in arg || 'editorElement' in arg));
      const content = commandContent(context as { contentElement?: unknown } | undefined);
      if (!content) return false;
      void toggle(content, options);
      return true;
    },
  },
});
