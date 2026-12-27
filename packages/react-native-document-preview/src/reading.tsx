import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type Ref } from 'react';
import { FlatList, type ViewStyle } from 'react-native';
import type { Look } from './theme';

/** What every way to show a document can do for the bars around it. */
export interface BodyHandle {
  step: (step: 1 | -1) => void;
}
export interface BodyProps {
  look: Look;
  query: string;
  matchCase: boolean;
  wholeWords: boolean;
  onFound: (found: { current: number; total: number; isDone: boolean }) => void;
  selectable: boolean;
  /** Below the last line. */
  bottom: number;
}

/** Which of the things found people are at. The first one again for another search. */
export function useActive(search: string): [number, (next: number) => void] {
  const [state, setState] = useState({ search, active: 0 });
  const set = useCallback((active: number) => setState({ search, active }), [search]);
  return [state.search === search ? state.active : 0, set];
}

interface Going {
  handle: Ref<BodyHandle>;
  /** For each thing found, the item of the list it is in. */
  at: number[];
  active: number;
  setActive: (next: number) => void;
  hasQuery: boolean;
  onFound: BodyProps['onFound'];
  /** Brings an item of the list into view. */
  go: (index: number, active: number) => void;
}
/** Goes through what was found, one after the other, and tells how many there are. */
export function useGoing({ handle, at, active, setActive, hasQuery, onFound, go }: Going) {
  const latest = useRef({ onFound, go });
  latest.current = { onFound, go };
  const total = at.length;
  useImperativeHandle(handle, () => ({ step: (step) => { if (total) setActive((active + step + total) % total); } }), [active, total, setActive]);
  // Drawn together with the marks. In an update of its own Android showed the count of the step before for a while.
  useLayoutEffect(() => latest.current.onFound({ current: total ? active + 1 : 0, total, isDone: true }), [active, total, hasQuery]);
  const index = hasQuery ? at[active] : undefined;
  useEffect(() => {
    if (index !== undefined) latest.current.go(index, active);
  }, [index, active]);
}

/** Goes to an item of a list that does not know how tall the ones are that it has not drawn: about there, and then looks again. */
export function useScrollTo(most: number) {
  const list = useRef<FlatList>(null);
  const wanted = useRef<{ index: number; tries: number } | null>(null);
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const go = useCallback(() => {
    if (wanted.current) list.current?.scrollToIndex({ index: wanted.current.index, viewPosition: 0.3, animated: false });
  }, []);
  const scrollTo = useCallback((index: number) => {
    clearTimeout(timer.current);
    wanted.current = { index, tries: 0 };
    go();
  }, [go]);
  const onScrollToIndexFailed = useCallback(({ index, averageItemLength }: { index: number; averageItemLength: number }) => {
    const going = wanted.current;
    if (!going || (going.tries += 1) > most) return;
    list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
    clearTimeout(timer.current);
    timer.current = setTimeout(go, 60);
  }, [go, most]);
  /** People scroll by themselves now. */
  const onScrollBeginDrag = useCallback(() => {
    wanted.current = null;
  }, []);
  return { list, scrollTo, scrollProps: { onScrollToIndexFailed, onScrollBeginDrag } };
}

/** Items drawn at once at the start. */
const FIRST = 40;
/** What is above a place people jumped to, and how much more comes when they scroll up. */
const ABOVE = 15;
const MORE = 80;

export interface LongListHandle {
  scrollTo: (index: number) => void;
}
interface LongListProps<T> {
  items: T[];
  /** `index` counts from the first of all items. */
  renderItem: (item: T, index: number) => ReactElement;
  bottom: number;
  footer?: ReactElement | null;
  style?: ViewStyle;
}
/**
 * A list of very many items of any height. To go far away it starts again a little before that place, and gets what is
 * above as people scroll up: drawing everything on the way there would take a minute in a long file.
 */
export const LongList = forwardRef(function LongList<T>({ items, renderItem, bottom, footer, style }: LongListProps<T>, handle: Ref<LongListHandle>) {
  const [{ start, jump }, setWindow] = useState({ start: 0, jump: 0 });
  const { list, scrollTo, scrollProps } = useScrollTo(40);
  const seen = useRef({ first: 0, last: FIRST - 1 });
  const target = useRef<number | null>(null);
  const shown = useMemo(() => (start ? items.slice(start) : items), [items, start]);
  useImperativeHandle(handle, () => ({
    scrollTo: (index) => {
      const { first, last } = seen.current;
      if (index >= Math.max(start, first - MORE) && index <= last + FIRST) return scrollTo(index - start);
      target.current = index;
      quietUntil.current = Date.now() + 1500;
      seen.current = { first: index, last: index };
      return setWindow((now) => ({ start: Math.max(0, index - ABOVE), jump: now.jump + 1 }));
    },
  }), [scrollTo, start]);
  // What comes above moves everything: not while the list is still on its way to a place.
  const quietUntil = useRef(0);
  const grow = useCallback(() => {
    if (Date.now() > quietUntil.current) setWindow((now) => (now.start ? { ...now, start: Math.max(0, now.start - MORE) } : now));
  }, []);
  useEffect(() => {
    if (target.current === null) return;
    scrollTo(target.current - start);
    target.current = null;
  }, [jump, start, scrollTo]);
  const latest = useRef(start);
  latest.current = start;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: Array<{ index: number | null }> }) => {
    const [one, other] = [viewableItems[0]?.index, viewableItems[viewableItems.length - 1]?.index];
    if (typeof one === 'number' && typeof other === 'number') seen.current = { first: one + latest.current, last: other + latest.current };
  }).current;
  return (
    <FlatList
      key={jump}
      ref={list}
      data={shown}
      renderItem={({ item, index }: { item: T; index: number }) => renderItem(item, index + start)}
      keyExtractor={(_: T, index: number) => String(index + start)}
      {...scrollProps}
      onViewableItemsChanged={onViewableItemsChanged}
      onStartReached={start ? grow : undefined}
      onScrollBeginDrag={() => {
        scrollProps.onScrollBeginDrag();
        quietUntil.current = 0;
        if (seen.current.first - start < ABOVE * 2) grow();
      }}
      onMomentumScrollEnd={() => seen.current.first - start < ABOVE && grow()}
      onStartReachedThreshold={1}
      maintainVisibleContentPosition={start || jump ? KEEP : undefined}
      initialNumToRender={FIRST}
      maxToRenderPerBatch={FIRST}
      ListFooterComponent={footer}
      style={[{ flex: 1 }, style]}
      contentContainerStyle={{ paddingBottom: 24 + bottom }}
    />
  );
}) as <T>(props: LongListProps<T> & { ref?: Ref<LongListHandle> }) => ReactElement;
const KEEP = { minIndexForVisible: 0 };
