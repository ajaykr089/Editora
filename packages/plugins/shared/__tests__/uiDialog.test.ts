import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUiDialog } from '../uiDialog';
import { openPicker } from '../uiPicker';

let text: HTMLElement;
const escape = (target: EventTarget = document.body) => {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

beforeEach(() => {
  document.body.innerHTML = '<div data-editora-editor><div class="rte-content" contenteditable="true"><p>Text</p></div></div>';
  text = document.querySelector('.rte-content')!;
});
afterEach(() => {
  document.querySelectorAll('.rte-ui-overlay').forEach((overlay) => overlay.remove());
  escape();
});

describe('createUiDialog', () => {
  it('is a named modal dialog with one close button', () => {
    const ui = createUiDialog({ source: text, title: 'A title', name: 'x' });
    ui.open();
    expect(ui.dialog.getAttribute('role')).toBe('dialog');
    expect(ui.dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(ui.dialog.getAttribute('aria-labelledby')!)?.textContent).toBe('A title');
    expect(ui.closeButton.getAttribute('aria-label')).toBe('Close');
    ui.closeButton.click();
    expect(ui.overlay.isConnected).toBe(false);
  });

  it('cancels on Escape and on a click outside, not on a click inside', () => {
    const onCancel = vi.fn();
    const ui = createUiDialog({ source: text, title: 'T', name: 'x', onCancel });
    ui.open();
    ui.body.click();
    expect(onCancel).not.toHaveBeenCalled();
    ui.overlay.click();
    expect(escape().defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('gives Escape to the dialog on top only, and to nobody once closed', () => {
    const under = createUiDialog({ source: text, title: 'Under', name: 'x' });
    const over = createUiDialog({ source: text, title: 'Over', name: 'y' });
    under.open();
    over.open();
    escape();
    expect([under.overlay.isConnected, over.overlay.isConnected]).toEqual([true, false]);
    escape();
    expect(under.overlay.isConnected).toBe(false);
    expect(escape().defaultPrevented).toBe(false);
  });

  it('leaves Escape alone when the dialog says so', () => {
    const ui = createUiDialog({ source: text, title: 'T', name: 'x', onEscape: () => false });
    ui.open();
    expect(escape().defaultPrevented).toBe(false);
    expect(ui.overlay.isConnected).toBe(true);
    ui.close();
  });

  it('calls onClosed once', () => {
    const onClosed = vi.fn();
    const ui = createUiDialog({ source: text, title: 'T', name: 'x', onClosed });
    ui.open();
    ui.close();
    ui.close();
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it('matches a dark editor', () => {
    text.parentElement!.setAttribute('data-theme', 'dark');
    expect(createUiDialog({ source: text, title: 'T', name: 'x' }).overlay.getAttribute('data-rte-ui')).toBe('dark');
  });
});

describe('openPicker', () => {
  const open = (onPick = vi.fn()) => {
    const ui = openPicker({
      source: text,
      title: 'Pick',
      name: 'letters',
      categories: [
        { id: 'all', name: 'All', items: ['a', 'b', 'c'] },
        { id: 'late', name: 'Late', items: ['c'] },
      ],
      describe: (item: string) => ({ a: 'alpha', b: 'beta', c: 'gamma' })[item] ?? '',
      searchLabel: 'Search letters',
      itemData: 'letter',
      onPick,
    } as Parameters<typeof openPicker>[0]);
    const search = ui.dialog.querySelector<HTMLInputElement>('input')!;
    const items = () => Array.from(ui.dialog.querySelectorAll<HTMLButtonElement>('.letters-item'));
    const key = (target: HTMLElement, name: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
    return { ui, search, items, key, onPick };
  };

  it('starts in a named search field, with one Tab stop in the grid', () => {
    const { search, items } = open();
    expect(document.activeElement).toBe(search);
    expect(search.getAttribute('aria-label')).toBe('Search letters');
    expect(items().map((item) => item.tabIndex)).toEqual([0, -1, -1]);
    expect(items()[0].getAttribute('aria-label')).toBe('alpha');
  });

  it('moves through the items with the arrow keys', () => {
    const { search, items, key } = open();
    key(search, 'ArrowDown');
    expect(document.activeElement).toBe(items()[0]);
    key(items()[0], 'ArrowRight');
    expect(document.activeElement).toBe(items()[1]);
    key(items()[1], 'End');
    expect(document.activeElement).toBe(items()[2]);
    key(items()[2], 'ArrowRight');
    expect(document.activeElement).toBe(items()[2]);
  });

  it('finds an item by its name and inserts the first match on Enter', () => {
    const { ui, search, items, key, onPick } = open();
    key(search, 'Enter');
    expect(onPick).not.toHaveBeenCalled();
    search.value = 'BET';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(items().map((item) => item.textContent)).toEqual(['b']);
    key(search, 'Enter');
    expect(onPick).toHaveBeenCalledWith('b');
    expect(ui.overlay.isConnected).toBe(false);
  });

  it('says when nothing is found, without reading the search as HTML', () => {
    const { ui, search } = open();
    search.value = '<b>zz</b>';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    const status = ui.dialog.querySelector('[role="status"]')!;
    expect(status.textContent).toContain('<b>zz</b>');
    expect(status.querySelector('b')).toBeNull();
  });
});
