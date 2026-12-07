import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolbarRenderer } from '../ToolbarRenderer';

// The toolbar row and the editor clip their content (overflow: hidden), and a toolbar menu was placed inside
// them, under its button: the Text style menu opened but nothing could be seen. An open menu now goes to the
// top layer (a popover) and is placed under its button in viewport coordinates.

const PLUGIN = {
  name: 'menus',
  toolbar: [
    { label: 'P', ariaLabel: 'Text style', command: 'setBlockType', type: 'dropdown', options: [{ label: 'P', value: 'p' }, { label: 'H2', value: 'h2' }] },
    { label: 'Align', command: 'setTextAlignment', type: 'inline-menu', icon: 'A', options: [{ label: 'Left', value: 'left' }] },
  ],
} as any;

let host: HTMLElement;
let renderer: ToolbarRenderer;
const shown = new Set<Element>();

beforeEach(() => {
  shown.clear();
  // jsdom has no popovers: stand in for them, as a browser that has them would behave.
  Object.assign(HTMLElement.prototype, {
    showPopover(this: HTMLElement) { shown.add(this); },
    hidePopover(this: HTMLElement) { shown.delete(this); },
  });
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
    return selector === ':popover-open' ? shown.has(this) : matches.call(this, selector);
  });
});

afterEach(() => {
  renderer.destroy?.();
  host.remove();
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as any).showPopover;
  delete (HTMLElement.prototype as any).hidePopover;
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function render() {
  host = document.createElement('div');
  document.body.appendChild(host);
  renderer = new ToolbarRenderer({ items: 'setBlockType setTextAlignment' }, [PLUGIN]);
  renderer.render(host);
}

function at(el: Element, rect: { left: number; top: number; width: number; height: number }) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    ...rect, x: rect.left, y: rect.top, right: rect.left + rect.width, bottom: rect.top + rect.height, toJSON() {},
  } as DOMRect);
}

describe('toolbar menu placement', () => {
  it.each([
    ['dropdown', '.editora-toolbar-dropdown-trigger'],
    ['inline menu', '.editora-toolbar-inline-menu > button'],
  ])('a %s opens in the top layer, under its button, and leaves it when closed', async (_kind, selector) => {
    render();
    const trigger = host.querySelector(selector) as HTMLButtonElement;
    const menu = trigger.parentElement!.querySelector('.editora-toolbar-dropdown-menu') as HTMLElement;
    expect(menu.getAttribute('popover')).toBe('manual');
    at(trigger, { left: 120, top: 40, width: 30, height: 30 });

    trigger.click();
    await flush();
    expect(shown.has(menu)).toBe(true);
    expect(menu.style.position).toBe('fixed');
    expect(menu.style.top).toBe('74px'); // 40 + 30 + a 4px gap
    expect(menu.style.left).toBe('120px');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    trigger.click();
    await flush();
    expect(shown.has(menu)).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('follows its button when the page scrolls, and stops when it closes', async () => {
    render();
    const trigger = host.querySelector('.editora-toolbar-dropdown-trigger') as HTMLButtonElement;
    const menu = trigger.parentElement!.querySelector('.editora-toolbar-dropdown-menu') as HTMLElement;
    at(trigger, { left: 10, top: 300, width: 30, height: 30 });
    trigger.click();
    await flush();
    expect(menu.style.top).toBe('334px');

    at(trigger, { left: 10, top: 100, width: 30, height: 30 });
    window.dispatchEvent(new Event('scroll'));
    expect(menu.style.top).toBe('134px');

    menu.style.display = 'none';
    await flush();
    at(trigger, { left: 10, top: 500, width: 30, height: 30 });
    window.dispatchEvent(new Event('scroll'));
    expect(menu.style.top).toBe('134px');
  });

  it('still takes the menu out of the clipping boxes where there are no popovers', async () => {
    delete (HTMLElement.prototype as any).showPopover;
    delete (HTMLElement.prototype as any).hidePopover;
    render();
    const trigger = host.querySelector('.editora-toolbar-dropdown-trigger') as HTMLButtonElement;
    const menu = trigger.parentElement!.querySelector('.editora-toolbar-dropdown-menu') as HTMLElement;
    expect(menu.hasAttribute('popover')).toBe(false);
    at(trigger, { left: 50, top: 20, width: 30, height: 30 });
    trigger.click();
    await flush();
    expect(menu.style.display).toBe('block');
    expect(menu.style.position).toBe('fixed');
    expect(menu.style.top).toBe('54px');
  });
});
