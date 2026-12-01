import {
  findFirstEnabledIndex,
  findLastEnabledIndex,
  findNextEnabledIndex,
  findTypeaheadMatch,
  type CollectionMoveOptions,
  type CollectionTypeaheadOptions
} from './collection';

export interface ListboxResolveOptions<T> {
  activeIndex?: number;
  selectedIndex?: number;
  getDisabled?: (item: T) => boolean;
}

export interface ListboxMoveOptions<T> extends CollectionMoveOptions<T> {
  fallbackIndex?: number;
}

function defaultGetDisabled<T>(item: T): boolean {
  return !!(item && typeof item === 'object' && 'disabled' in (item as Record<string, unknown>) && (item as Record<string, unknown>).disabled);
}

export function getListboxBoundaryIndex<T>(
  items: readonly T[],
  edge: 'first' | 'last',
  getDisabled: (item: T) => boolean = defaultGetDisabled
): number {
  return edge === 'first' ? findFirstEnabledIndex(items, getDisabled) : findLastEnabledIndex(items, getDisabled);
}

export function resolveListboxActiveIndex<T>(
  items: readonly T[],
  options: ListboxResolveOptions<T> = {}
): number {
  const getDisabled = options.getDisabled || defaultGetDisabled;
  const activeIndex = options.activeIndex ?? -1;
  const selectedIndex = options.selectedIndex ?? -1;

  if (activeIndex >= 0 && activeIndex < items.length && !getDisabled(items[activeIndex])) {
    return activeIndex;
  }

  if (selectedIndex >= 0 && selectedIndex < items.length && !getDisabled(items[selectedIndex])) {
    return selectedIndex;
  }

  return findFirstEnabledIndex(items, getDisabled);
}

export function moveListboxActiveIndex<T>(
  items: readonly T[],
  currentIndex: number,
  step: 1 | -1,
  options: ListboxMoveOptions<T> = {}
): number {
  const fallbackIndex = typeof options.fallbackIndex === 'number' ? options.fallbackIndex : currentIndex;
  return findNextEnabledIndex(items, currentIndex >= 0 ? currentIndex : fallbackIndex, step, options);
}

export function findListboxTypeaheadIndex<T>(
  items: readonly T[],
  query: string,
  options: CollectionTypeaheadOptions<T> = {}
): number {
  return findTypeaheadMatch(items, query, options);
}

export function scrollListboxItemIntoView(
  item: HTMLElement | null,
  options: ScrollIntoViewOptions = { block: 'nearest', inline: 'nearest' }
): void {
  if (!item) return;

  const doc = item.ownerDocument;
  const win = doc?.defaultView;
  if (!doc || !win) return;

  const isScrollable = (element: HTMLElement, axis: 'x' | 'y'): boolean => {
    const style = win.getComputedStyle(element);
    const overflow = axis === 'y' ? style.overflowY || style.overflow : style.overflowX || style.overflow;
    return /(auto|scroll|overlay)/.test(overflow);
  };

  // Walk the rendered (flat) tree: an item slotted into a component sits inside that component's
  // scrolling list on screen, while its parentElement is the component's host outside it.
  const flatParent = (node: HTMLElement): HTMLElement | null => {
    if (node.assignedSlot) return node.assignedSlot;
    if (node.parentElement) return node.parentElement;
    const root = node.parentNode;
    return root && 'host' in root ? ((root as ShadowRoot).host as HTMLElement) : null;
  };

  let container: HTMLElement | null = flatParent(item);
  while (container) {
    const canScrollY = isScrollable(container, 'y') && container.scrollHeight > container.clientHeight;
    const canScrollX = isScrollable(container, 'x') && container.scrollWidth > container.clientWidth;
    if (canScrollX || canScrollY) break;
    container = flatParent(container);
  }

  if (!container) return;

  const itemRect = item.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  const itemTop = itemRect.top - containerRect.top + container.scrollTop;
  const itemBottom = itemTop + itemRect.height;
  const itemLeft = itemRect.left - containerRect.left + container.scrollLeft;
  const itemRight = itemLeft + itemRect.width;

  const resolveAxis = (
    current: number,
    start: number,
    end: number,
    viewportSize: number,
    mode: ScrollLogicalPosition | undefined
  ): number => {
    const align = mode || 'nearest';
    const itemSize = end - start;

    if (align === 'start') return start;
    if (align === 'end') return end - viewportSize;
    if (align === 'center') return start - (viewportSize - itemSize) / 2;

    if (itemSize >= viewportSize) return start;
    if (start < current) return start;
    if (end > current + viewportSize) return end - viewportSize;
    return current;
  };

  const nextTop = resolveAxis(container.scrollTop, itemTop, itemBottom, container.clientHeight, options.block);
  const nextLeft = resolveAxis(container.scrollLeft, itemLeft, itemRight, container.clientWidth, options.inline);

  const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
  const maxLeft = Math.max(0, container.scrollWidth - container.clientWidth);
  const clampedTop = Math.max(0, Math.min(maxTop, nextTop));
  const clampedLeft = Math.max(0, Math.min(maxLeft, nextLeft));

  if (Math.abs(container.scrollTop - clampedTop) > 0.5) {
    container.scrollTop = clampedTop;
  }
  if (Math.abs(container.scrollLeft - clampedLeft) > 0.5) {
    container.scrollLeft = clampedLeft;
  }
}

type ActiveDescendantOwner = HTMLElement & { ariaActiveDescendantElement?: Element | null };

/**
 * Point `owner` (usually the input that keeps focus) at the active option, so screen readers announce
 * it. Pass the option element where you can: an `aria-activedescendant` id only resolves inside the
 * owner's own tree, so for an option outside it (an item slotted into a component whose input is in
 * the shadow root) or one without an id, this uses the browser's element reference
 * (`ariaActiveDescendantElement`) instead. A string is used as the id, as before.
 */
export function syncActiveDescendant(owner: HTMLElement | null, item?: HTMLElement | string | null): void {
  if (!owner) return;
  const target = owner as ActiveDescendantOwner;
  const canReference = 'ariaActiveDescendantElement' in target;

  if (!item) {
    owner.removeAttribute('aria-activedescendant');
    if (canReference) target.ariaActiveDescendantElement = null;
    return;
  }
  if (typeof item === 'string') {
    owner.setAttribute('aria-activedescendant', item);
    return;
  }

  const sameTree = !!item.id && item.getRootNode() === owner.getRootNode();
  if (sameTree || (!canReference && item.id)) {
    owner.setAttribute('aria-activedescendant', item.id);
  } else if (canReference) {
    target.ariaActiveDescendantElement = item;
  } else {
    owner.removeAttribute('aria-activedescendant');
  }
}
