import { describe, expect, it, vi } from 'vitest';
import {
  findListboxTypeaheadIndex,
  getListboxBoundaryIndex,
  moveListboxActiveIndex,
  resolveListboxActiveIndex,
  scrollListboxItemIntoView,
  syncActiveDescendant
} from '../primitives/listbox';

describe('listbox primitive', () => {
  const items = [
    { id: 'one', label: 'One', disabled: false },
    { id: 'two', label: 'Two', disabled: true },
    { id: 'three', label: 'Three', disabled: false }
  ];

  it('resolves an active index from active, selected, or first enabled item', () => {
    expect(resolveListboxActiveIndex(items, { selectedIndex: 2, getDisabled: (item) => item.disabled })).toBe(2);
    expect(resolveListboxActiveIndex(items, { selectedIndex: 1, getDisabled: (item) => item.disabled })).toBe(0);
    expect(getListboxBoundaryIndex(items, 'last', (item) => item.disabled)).toBe(2);
  });

  it('moves and typeaheads through enabled items', () => {
    expect(
      moveListboxActiveIndex(items, 0, 1, { fallbackIndex: -1, getDisabled: (item) => item.disabled })
    ).toBe(2);
    expect(
      findListboxTypeaheadIndex(items, 'th', {
        startIndex: 0,
        getLabel: (item) => item.label,
        getDisabled: (item) => item.disabled
      })
    ).toBe(2);
  });

  it('syncs aria-activedescendant and scrolls defensively', () => {
    const owner = document.createElement('input');
    const container = document.createElement('div');
    const item = document.createElement('button');
    item.id = 'opt-1';
    const nativeScrollSpy = vi.fn();
    item.scrollIntoView = nativeScrollSpy as unknown as typeof item.scrollIntoView;

    Object.defineProperties(container, {
      clientHeight: { configurable: true, value: 80 },
      scrollHeight: { configurable: true, value: 300 },
      clientWidth: { configurable: true, value: 120 },
      scrollWidth: { configurable: true, value: 120 }
    });
    Object.defineProperties(item, {
      getBoundingClientRect: {
        configurable: true,
        value: () => ({ top: 140, left: 0, width: 80, height: 24, bottom: 164, right: 80, x: 0, y: 140, toJSON: () => ({}) })
      }
    });
    Object.defineProperties(container, {
      getBoundingClientRect: {
        configurable: true,
        value: () => ({ top: 0, left: 0, width: 120, height: 80, bottom: 80, right: 120, x: 0, y: 0, toJSON: () => ({}) })
      }
    });
    container.style.overflowY = 'auto';
    container.appendChild(item);
    document.body.appendChild(container);

    syncActiveDescendant(owner, item.id);
    expect(owner.getAttribute('aria-activedescendant')).toBe('opt-1');

    syncActiveDescendant(owner, null);
    expect(owner.hasAttribute('aria-activedescendant')).toBe(false);

    expect(() => scrollListboxItemIntoView(item)).not.toThrow();
    expect(container.scrollTop).toBe(84);
    expect(nativeScrollSpy).not.toHaveBeenCalled();
  });

  it('scrolls the list an item is slotted into, not an ancestor of its host', () => {
    const rect = (top: number, height: number) => () => ({
      top, left: 0, width: 120, height, bottom: top + height, right: 120, x: 0, y: top, toJSON: () => ({})
    });
    const scrollable = (el: HTMLElement, clientHeight: number, scrollHeight: number, top: number) => {
      el.style.overflowY = 'auto';
      Object.defineProperties(el, {
        clientHeight: { configurable: true, value: clientHeight },
        scrollHeight: { configurable: true, value: scrollHeight },
        clientWidth: { configurable: true, value: 120 },
        scrollWidth: { configurable: true, value: 120 },
        getBoundingClientRect: { configurable: true, value: rect(top, clientHeight) }
      });
    };

    // A scrolling page region outside the component, which must not move.
    const page = document.createElement('div');
    scrollable(page, 400, 2000, 0);
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const list = document.createElement('div');
    scrollable(list, 80, 600, 100);
    list.appendChild(document.createElement('slot'));
    shadow.appendChild(list);

    const item = document.createElement('div');
    Object.defineProperty(item, 'getBoundingClientRect', { configurable: true, value: rect(300, 24) });
    host.appendChild(item);
    page.appendChild(host);
    document.body.appendChild(page);

    expect(item.assignedSlot).toBeTruthy();
    scrollListboxItemIntoView(item);
    expect(list.scrollTop).toBe(144);
    expect(page.scrollTop).toBe(0);
  });

  describe('syncActiveDescendant with an option element', () => {
    // jsdom has no ARIA element references; give the owner the property the way browsers do.
    const withReference = (owner: HTMLElement) => {
      Object.defineProperty(owner, 'ariaActiveDescendantElement', { configurable: true, writable: true, value: null });
      return owner as HTMLElement & { ariaActiveDescendantElement: Element | null };
    };

    it('uses the id when the option is in the same tree', () => {
      const owner = withReference(document.createElement('input'));
      const option = document.createElement('div');
      option.id = 'same-tree';
      document.body.append(owner, option);
      syncActiveDescendant(owner, option);
      expect(owner.getAttribute('aria-activedescendant')).toBe('same-tree');
      expect(owner.ariaActiveDescendantElement).toBeNull();
    });

    it('references an option outside the owner\'s shadow root, which an id cannot reach', () => {
      const host = document.createElement('div');
      const owner = withReference(document.createElement('input'));
      host.attachShadow({ mode: 'open' }).appendChild(owner);
      const option = document.createElement('div');
      option.id = 'outside';
      host.appendChild(option);
      document.body.appendChild(host);

      syncActiveDescendant(owner, option);
      expect(owner.ariaActiveDescendantElement).toBe(option);
      expect(owner.hasAttribute('aria-activedescendant')).toBe(false);

      syncActiveDescendant(owner, null);
      expect(owner.ariaActiveDescendantElement).toBeNull();
      expect(owner.hasAttribute('aria-activedescendant')).toBe(false);
    });

    it('references an option that has no id', () => {
      const owner = withReference(document.createElement('input'));
      const option = document.createElement('div');
      document.body.append(owner, option);
      syncActiveDescendant(owner, option);
      expect(owner.ariaActiveDescendantElement).toBe(option);
    });

    it('falls back to the id where the browser has no element references', () => {
      const host = document.createElement('div');
      const owner = document.createElement('input');
      host.attachShadow({ mode: 'open' }).appendChild(owner);
      const option = document.createElement('div');
      option.id = 'fallback';
      host.appendChild(option);
      document.body.appendChild(host);
      syncActiveDescendant(owner, option);
      expect(owner.getAttribute('aria-activedescendant')).toBe('fallback');
    });
  });
});

