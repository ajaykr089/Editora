import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Plugin } from '@editora/core';
import * as all from '../../src/index';

/**
 * Plugins do some work a moment after they start or after the text changes. The page can be gone by then: a test
 * environment that was torn down. A timer that reaches for `document` then fails a run in which every test passed.
 */

const PAGE = ['document', 'window', 'HTMLElement', 'Element', 'Node', 'NodeFilter', 'getSelection', 'MutationObserver'];

const plugins = Object.entries(all).filter(([name]) => /^[A-Z].*Plugin$/.test(name)) as [string, () => Plugin][];

let running: Plugin | undefined;
let kept: Record<string, unknown>;
beforeEach(() => {
  vi.useFakeTimers();
  kept = Object.fromEntries(PAGE.map((name) => [name, (globalThis as Record<string, unknown>)[name]]));
});
afterEach(() => {
  Object.assign(globalThis, kept);
  running?.destroy?.();
  running = undefined;
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('waiting timers when the page is gone', () => {
  it('finds the plugins', () => expect(plugins.length).toBeGreaterThan(50));

  it.each(plugins)('%s', async (_name, create) => {
    document.body.innerHTML =
      '<div data-editora-editor class="rte-editor"><div class="rte-toolbar"></div>' +
      '<div class="rte-content" contenteditable="true"><p>Alpha beta</p></div></div>';
    const editorElement = document.querySelector<HTMLElement>('[data-editora-editor]')!;
    const contentElement = editorElement.querySelector<HTMLElement>('[contenteditable]')!;
    const plugin = (running = create());
    plugin.init?.({ editorElement, contentElement } as never);
    contentElement.querySelector('p')!.append(' gamma');
    contentElement.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await Promise.resolve();

    PAGE.forEach((name) => delete (globalThis as Record<string, unknown>)[name]);
    expect(() => vi.advanceTimersByTime(5000)).not.toThrow();
  });

  it('timers set while the modules load', async () => {
    Object.keys(window).filter((key) => /Initialized$/.test(key)).forEach((key) => delete (window as never)[key]);
    vi.resetModules();
    await import('../../src/index');
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    PAGE.forEach((name) => delete (globalThis as Record<string, unknown>)[name]);
    expect(() => vi.advanceTimersByTime(5000)).not.toThrow();
  });
});
