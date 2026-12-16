import React from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import * as AllPlugins from '@editora/plugins';
import { EditoraEditor } from '../index';

// An <EditoraEditor> inside a page's <form>: its toolbar buttons had no `type`, so the browser made each
// one a submit button and clicking Bold, Undo, Link or a list button also submitted the form. Here the
// editor gets every plugin and sits in a form with an onSubmit spy; clicking every toolbar button (and
// the buttons of the panels they open) must never call it, and the form's own Save button still must.

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function everyPlugin() {
  const plugins: any[] = [];
  const names = new Set<string>();
  for (const [name, factory] of Object.entries(AllPlugins)) {
    if (!/Plugin$/.test(name) || typeof factory !== 'function') continue;
    try {
      const plugin = (factory as () => any)();
      if (!plugin?.name || names.has(plugin.name)) continue;
      names.add(plugin.name);
      plugins.push(plugin);
    } catch {
      // A factory that needs options is not one this test needs.
    }
  }
  return plugins;
}

function describeButton(button: HTMLButtonElement): string {
  const name =
    button.getAttribute('data-command') ||
    button.getAttribute('aria-label') ||
    button.getAttribute('title') ||
    button.textContent?.trim().slice(0, 30) ||
    '';
  return `${button.className || 'button'} "${name}"`;
}

function selectSomeText(container: HTMLElement) {
  const content = container.querySelector('.rte-content');
  if (!content) return;
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  let text: Node | null = walker.nextNode();
  while (text && !text.textContent?.trim()) text = walker.nextNode();
  if (!text) return;
  const range = document.createRange();
  range.setStart(text, 0);
  range.setEnd(text, Math.min(5, text.textContent!.length));
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
}

describe('<EditoraEditor> inside a <form>', () => {
  const originalError = console.error;
  const originalWarn = console.warn;
  const originalGetComputedStyle = window.getComputedStyle;

  beforeAll(() => {
    (document as any).execCommand ??= () => false;
    (globalThis as any).ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    const rect = () => ({ x: 0, y: 0, top: 10, left: 10, right: 60, bottom: 30, width: 50, height: 20, toJSON() {} });
    (Range.prototype as any).getClientRects ??= () => [rect()];
    (Range.prototype as any).getBoundingClientRect ??= rect;
    (Element.prototype as any).scrollIntoView ??= () => {};
    (globalThis as any).CSS ??= {};
    (globalThis as any).CSS.escape ??= (value: string) => value.replace(/[^\w-]/g, (c) => `\\${c}`);
    // jsdom resolves computed styles against every stylesheet the plugins inject, which is very slow.
    // Nothing here depends on real styles: answer with the element's inline style.
    (window as any).getComputedStyle = (element: Element) =>
      (element as HTMLElement).style ?? document.createElement('div').style;
    // Plugins that reach for browser APIs jsdom lacks log errors; they are not what this test is about.
    console.error = () => {};
    console.warn = () => {};
  });

  afterAll(() => {
    console.error = originalError;
    console.warn = originalWarn;
    window.getComputedStyle = originalGetComputedStyle;
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
  });

  it('never submits the form from a toolbar button, and the Save button still does', async () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    let clicking = '';
    const submitted: string[] = [];
    const plugins = everyPlugin();
    expect(plugins.length).toBeGreaterThan(40);

    const { container } = render(
      <form
        onSubmit={(event) => {
          submitted.push(clicking);
          onSubmit(event);
        }}
      >
        <EditoraEditor
          defaultValue="<p>Hello <strong>world</strong></p><ul><li>one</li></ul>"
          plugins={plugins}
          floatingToolbar
        />
        <button className="page-save">Save</button>
      </form>,
    );
    await act(async () => {
      await sleep(50);
    });

    const form = container.querySelector('form')!;
    const untyped = () =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
        .filter((button) => !button.hasAttribute('type') && !button.classList.contains('page-save'))
        .map(describeButton);

    // The floating toolbar shows once text is selected.
    await act(async () => {
      selectSomeText(container);
      await sleep(20);
    });
    expect(container.querySelector('.floating-toolbar-btn'), 'floating toolbar shown').toBeTruthy();
    const untypedAtStart = untyped();

    const click = async (button: HTMLButtonElement) => {
      clicking = describeButton(button);
      await act(async () => {
        try {
          button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
          button.click();
        } catch {
          // A command failing in jsdom is not this test's concern; a submit is.
        }
        await sleep(5);
      });
    };

    const floating = Array.from(container.querySelectorAll<HTMLButtonElement>('.floating-toolbar-btn'));
    expect(floating.length).toBeGreaterThan(5);
    for (const button of floating) {
      if (!button.isConnected) continue;
      await click(button);
    }

    const toolbar = Array.from(
      container.querySelectorAll<HTMLButtonElement>('.rte-toolbar-button, .rte-toolbar-more-button'),
    );
    expect(toolbar.length).toBeGreaterThan(50);
    const untypedInPanels = new Set<string>();
    for (const button of toolbar) {
      if (!button.isConnected) continue;
      await act(async () => {
        selectSomeText(container);
      });
      const before = new Set(document.querySelectorAll('button'));
      await click(button);

      // Buttons the click brought up (a panel, a dialog, a menu): each must have a type, and clicking one
      // of each kind must not submit either.
      const appeared = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).filter(
        (other) => !before.has(other),
      );
      for (const other of appeared) {
        if (!other.hasAttribute('type')) untypedInPanels.add(`after ${describeButton(button)}: ${describeButton(other)}`);
      }
      const kinds = new Map<string, HTMLButtonElement>();
      for (const other of appeared) if (!kinds.has(other.className)) kinds.set(other.className, other);
      for (const other of kinds.values()) if (other.isConnected && form.contains(other)) await click(other);
      await act(async () => {
        (document.activeElement ?? document.body).dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
        );
      });
    }

    expect(submitted).toEqual([]);
    expect(untypedAtStart).toEqual([]);
    expect([...untypedInPanels]).toEqual([]);
    expect(onSubmit).not.toHaveBeenCalled();

    await click(form.querySelector<HTMLButtonElement>('.page-save')!);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  }, 120_000);
});
