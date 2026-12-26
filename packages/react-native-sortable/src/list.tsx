import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode, type Ref } from 'react';
import { Animated, Platform, ScrollView, TextInput, View, type ScrollViewProps, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { Engine, ListModel, measureScroller, toStart, type GroupProps, type ListProps } from './engine';
import { drawings, EngineContext, give, Provide } from './group';
import { hasRows } from './geometry';
import { fill } from './labels';

export interface SortableItemInfo<T> {
  item: T;
  index: number;
  /** This is the copy under the finger. */
  held: boolean;
  /** How many are moved, in the copy under the finger. Otherwise 1. */
  count: number;
  selected: boolean;
}

export interface SortableListProps<T> extends ListProps<T>, Omit<GroupProps, 'onMove'>, Omit<ScrollViewProps, 'children' | 'horizontal' | 'data' | 'onChange' | 'style'> {
  /** Needed in a `SortableGroup`. */
  id?: string;
  renderItem: (info: SortableItemInfo<T>) => ReactElement | null;
  /** `handle`: only a `SortableHandle` in the item starts a drag. Default `longPress`: the whole item, after a moment. */
  activation?: 'longPress' | 'handle';
  /** Of a long press, in milliseconds. Default 250. */
  delay?: number;
  horizontal?: boolean;
  numColumns?: number;
  /** Items as wide as they are, side by side on as many rows as that takes: for tags. Draws all of them. */
  wrap?: boolean;
  /** Between items. */
  gap?: number;
  header?: ReactNode;
  footer?: ReactNode;
  empty?: ReactNode;
  /** The end is less than one screen away. */
  onEndReached?: () => void;
  /** The `ScrollView`, to scroll it yourself. */
  scrollRef?: Ref<ScrollView>;
  style?: StyleProp<ViewStyle>;
  heldStyle?: StyleProp<ViewStyle>;
  /** Drawn over what is held if several are moved, in place of a badge with their number. */
  renderCount?: (count: number) => ReactNode;
  /** @internal */
  areaRef?: { current: View | null };
  /** @internal These are the columns of a board, whose items belong to this engine. */
  cards?: Engine;
}

/** Longer lists draw only what is near the screen. */
const SHORT = 40;

interface RowPlace {
  engine: Engine;
  model: ListModel;
  itemKey: string;
}
const RowContext = createContext<RowPlace | null>(null);

const touchOf = ({ nativeEvent }: any, id?: string | number) => {
  const all: any[] = nativeEvent.changedTouches?.length ? nativeEvent.changedTouches : [nativeEvent];
  const touch = id === undefined ? all[0] : all.find((one) => one.identifier === id);
  return touch && { id: touch.identifier ?? 0, x: touch.pageX, y: touch.pageY };
};
/** Touches as they come, whoever else listens to them. */
function useTouches({ engine, model, itemKey }: RowPlace, on: boolean, handle: boolean, delay: number) {
  return useMemo(() => {
    if (!on) return undefined;
    const end = (cancelled: boolean) => (event: any) => {
      const touch = touchOf(event);
      if (touch) engine.release(touch.id, cancelled);
    };
    return {
      onTouchStart: (event: any) => {
        // A second finger is for something else.
        if ((event.nativeEvent.touches?.length ?? 1) > 1) return;
        engine.press(model, itemKey, touchOf(event), handle, delay);
      },
      onTouchMove: (event: any) => {
        for (const { identifier } of event.nativeEvent.changedTouches ?? []) {
          const touch = touchOf(event, identifier);
          if (touch) engine.move(touch);
        }
      },
      onTouchEnd: end(false),
      onTouchCancel: end(true),
    };
  }, [engine, model, itemKey, on, handle, delay]);
}

const nothing = () => () => undefined;
const never = () => 0;
function useActions(place: RowPlace | null) {
  // Where it can go depends on what else there is.
  const model = place?.model;
  const roster = place?.engine.roster;
  useSyncExternalStore(model?.subscribe ?? nothing, model?.getVersion ?? never, model?.getVersion ?? never);
  useSyncExternalStore(roster?.subscribe ?? nothing, roster?.getVersion ?? never, roster?.getVersion ?? never);
  return place ? actionsOf(place) : { actions: [], onAction: () => undefined };
}
function actionsOf({ engine, model, itemKey }: RowPlace) {
  const { labels } = engine;
  const { lists, back, on } = engine.options(model, itemKey);
  // In a row, up is not where it goes.
  const isAlong = model.shape.horizontal || hasRows(model.shape);
  const actions = [
    ...(back ? [{ name: 'back', label: isAlong ? labels.left : labels.up }] : []),
    ...(on ? [{ name: 'on', label: isAlong ? labels.right : labels.down }] : []),
    ...lists.map(({ id, props }) => ({ name: `to ${id}`, label: fill(labels.to, { list: props.title ?? id }) })),
  ];
  const onAction = ({ nativeEvent: { actionName } }: any) => {
    if (actionName === 'back' || actionName === 'decrement') engine.shift(model, itemKey, -1);
    else if (actionName === 'on' || actionName === 'increment') engine.shift(model, itemKey, 1);
    else {
      const goal = engine.lists.get(String(actionName).slice(3));
      if (goal) engine.send(model, itemKey, goal);
    }
  };
  return { actions, onAction };
}

export interface SortableActions {
  accessibilityActions: { name: string; label?: string }[];
  onAccessibilityAction: (event: any) => void;
}
/**
 * For an item that is one button as a whole: a screen reader sees only the button then, not a handle in it. Spread these on
 * the button, and it can be moved from there.
 */
export function useSortableActions(): SortableActions {
  const { actions, onAction } = useActions(useContext(RowContext));
  return { accessibilityActions: actions, onAccessibilityAction: onAction };
}

/**
 * On Android a scroller takes the finger as soon as it moves, unless it was told not to, and JavaScript may be too busy to do
 * that in time. A text field that can scroll tells it at the first touch, without JavaScript. This one is never seen.
 */
const LINES = '\n'.repeat(100);
const Grip = memo(function Grip() {
  return (
    <TextInput
      editable={false}
      multiline
      value={LINES}
      caretHidden
      contextMenuHidden
      importantForAutofill="no"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, padding: 0, opacity: 0 }}
    />
  );
});

/** The part of an item to drag it by. In an item, wherever it is drawn. */
export function SortableHandle({ children, ...rest }: ViewProps & { children?: ReactNode }) {
  const place = useContext(RowContext);
  // In the copy under the finger there is nothing to drag.
  return place ? <Handle place={place} rest={rest}>{children}</Handle> : <View {...rest}>{children}</View>;
}
function Handle({ place, rest, children }: { place: RowPlace; rest: ViewProps; children: ReactNode }) {
  const { engine, model, itemKey } = place;
  const touches = useTouches(place, true, true, 0);
  const { actions, onAction } = useActions(place);
  const index = model.keys.indexOf(itemKey);
  const item = model.items[index];
  const may = item !== undefined && model.mayMove(item);
  const { labels } = engine;
  const values = { item: item === undefined ? labels.item : model.props.getLabel?.(item) ?? labels.item, position: index + 1, count: model.keys.length };
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={fill(labels.reorder, values)}
      accessibilityHint={labels.hint}
      accessibilityState={{ disabled: !may }}
      hitSlop={8}
      {...rest}
      accessibilityValue={{ text: fill(labels.position, values) }}
      accessibilityActions={[...actions, { name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onAction}
      // The list must not take the finger first.
      onStartShouldSetResponderCapture={() => may}
      onResponderTerminationRequest={() => false}
      {...touches}
    >
      {children}
      {may && Platform.OS === 'android' ? <Grip /> : null}
    </View>
  );
}

interface RowProps<T> {
  engine: Engine;
  model: ListModel<T>;
  itemKey: string;
  item: T;
  index: number;
  count: number;
  shift: Animated.ValueXY;
  turn: number;
  renderItem: SortableListProps<T>['renderItem'];
  whole: boolean;
  /** `undefined` in a list where nothing can be selected. */
  selected: boolean | undefined;
  delay: number;
  style: ViewStyle | undefined;
}

const Content = memo(function Content({ item, index, selected, renderItem }: { item: any; index: number; selected: boolean; renderItem: (info: SortableItemInfo<any>) => ReactElement | null }) {
  return renderItem({ item, index, held: false, count: 1, selected });
});

const Row = memo(function Row({ engine, model, itemKey, item, index, count, shift, turn, renderItem, whole, selected, delay, style }: RowProps<any>) {
  const place = useMemo(() => ({ engine, model, itemKey }), [engine, model, itemKey]);
  const held = useSyncExternalStore(engine.subscribe, () => !!engine.held?.taken.get(model)?.has(itemKey), () => false);
  const touches = useTouches(place, whole, false, delay);
  const { actions, onAction } = useActions(place);
  const label = whole ? model.props.getLabel?.(item) : undefined;
  return (
    <Animated.View
      collapsable={false}
      onLayout={({ nativeEvent: { layout } }: any) => {
        if (model.setSize(itemKey, { width: layout.width, height: layout.height })) engine.sized();
      }}
      style={[style, { opacity: held ? 0 : 1, transform: [{ translateX: shift.x }, { translateY: shift.y }, { rotate: turn % 2 ? '0rad' : '0deg' }] }]}
      {...(label !== undefined ? { accessible: true, accessibilityLabel: label, accessibilityHint: actions.length ? engine.labels.hint : undefined, accessibilityValue: { text: fill(engine.labels.position, { position: index + 1, count }) }, ...(selected === undefined ? {} : { accessibilityState: { selected } }) } : {})}
      {...(whole ? { accessibilityActions: actions, onAccessibilityAction: onAction } : {})}
      {...touches}
    >
      <RowContext.Provider value={place}>
        <Content item={item} index={index} selected={!!selected} renderItem={renderItem} />
      </RowContext.Provider>
    </Animated.View>
  );
});

let made = 0;

/** A list whose items can be dragged to another place, in it or in another list of the same `SortableGroup`. */
export function SortableList<T>(props: SortableListProps<T>) {
  const group = useContext(EngineContext);
  const { style, heldStyle, renderCount, onDragStart, onDragMove, onDragEnd, labels, ...rest } = props;
  // A group of its own.
  if (!group) {
    return (
      <Provide props={{ onDragStart, onDragMove, onDragEnd, labels }} inLine style={[{ flexShrink: 1 }, style]} heldStyle={heldStyle} renderCount={renderCount}>
        <List {...(rest as SortableListProps<T>)} style={{ flexGrow: 0, flexShrink: 1 }} />
      </Provide>
    );
  }
  return <List {...(rest as SortableListProps<T>)} style={style} />;
}

export function List<T>({ cards, scrollRef, id, data, keyExtractor, renderItem, onChange, canDrag, canDrop, getLabel, title, selected, isFixed, activation = 'longPress', delay = 250, horizontal = false, numColumns = 1, wrap = false, gap = 0, header, footer, empty, onEndReached, style, areaRef, onScroll, onLayout, onContentSizeChange, scrollEnabled = true, ...rest }: SortableListProps<T>) {
  const engine = useContext(EngineContext)!;
  const [name] = useState(() => id ?? `list ${(made += 1)}`);
  const model = useMemo(() => {
    const own = new ListModel<T>(id ?? name);
    own.scroll = (horizontal ? rest.contentOffset?.x : rest.contentOffset?.y) ?? 0;
    return own;
  }, [id, name]);
  const isBusy = () => engine.isBusy || !!cards?.isBusy;
  const wraps = wrap && !horizontal;
  const columns = horizontal || wraps ? 1 : Math.max(1, Math.floor(numColumns));
  const needsWidth = columns > 1 || wraps;
  const [width, setWidth] = useState(0);
  // A little less than it could be, or rounding puts the last one of a row on the next.
  const cell = wraps ? width : columns > 1 ? Math.floor(((width - gap * (columns - 1)) / columns) * 10) / 10 : 0;
  model.props = { data, keyExtractor, onChange, canDrag, isFixed, canDrop, getLabel, title, selected };
  model.shape = { horizontal, columns, gap, cell, wrap: wraps };
  useSyncExternalStore(model.subscribe, model.getVersion, model.getVersion);
  const locked = useSyncExternalStore(engine.subscribe, () => engine.locked, () => false);
  const frozen = useSyncExternalStore(cards?.subscribe ?? nothing, () => !!cards?.locked, () => false);
  const heldIndexKey = useSyncExternalStore(engine.subscribe, () => (engine.held?.model === model ? engine.held.key : null), () => null);

  useLayoutEffect(() => {
    model.drawnTurn = model.turn;
  });
  useLayoutEffect(() => engine.add(model), [engine, model]);
  useLayoutEffect(() => {
    if (!cards) return undefined;
    cards.board = { list: model as ListModel, start: 0, frame: null };
    return () => {
      cards.board = null;
    };
  }, [cards, model]);
  useLayoutEffect(() => {
    if (areaRef) model.area = areaRef.current;
  });
  const draw = useRef(renderItem);
  useLayoutEffect(() => {
    draw.current = renderItem;
  });
  useLayoutEffect(() => {
    drawings.set(model, ({ item, index, key, count }) => (
      <RowContext.Provider value={null}>{draw.current({ item, index, held: true, count, selected: model.isSelected(key) })}</RowContext.Provider>
    ));
  }, [model]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else engine.changed(model);
  }, [data, selected, engine, model]);

  // Only what is near the screen
  const { items, keys } = model;
  const windowed = items.length > SHORT && scrollEnabled && !cards && !wraps;
  const [near, setNear] = useState({ from: 0, to: 12 });
  const asked = useRef(-1);
  const look = useCallback(() => {
    const { viewport, content, shape, body } = model;
    const page = shape.horizontal ? viewport.width : viewport.height;
    if (!page || !model.scrollKnown) return;
    const from = model.offset - (shape.horizontal ? 0 : body.y);
    if (model.keys.length > SHORT && !shape.wrap) {
      const places = model.places();
      const start = (index: number) => (shape.horizontal ? places[index].x : places[index].y);
      let low = 0;
      let high = places.length;
      // The first one that starts a page before what is seen.
      while (low < high) {
        const middle = (low + high) >> 1;
        if (start(middle) < from - page) low = middle + 1;
        else high = middle;
      }
      let last = low;
      while (last < places.length && start(last) < from + 2 * page) last += 1;
      const next = { from: Math.max(0, Math.floor((low - 1) / shape.columns) * shape.columns), to: Math.min(places.length, Math.ceil(last / shape.columns) * shape.columns) };
      // Only when it comes near the end of what is drawn, so that a scroll does not draw at every step.
      setNear((now) => (Math.abs(next.from - now.from) < 4 * shape.columns && Math.abs(next.to - now.to) < 4 * shape.columns && next.from !== 0 && next.to !== places.length ? now : now.from === next.from && now.to === next.to ? now : next));
    }
    const whole = shape.horizontal ? content.width : content.height;
    const isNear = !!whole && whole - model.offset - page < page;
    if (isNear && asked.current !== model.keys.length) {
      asked.current = model.keys.length;
      onEndRef.current?.();
    } else if (!isNear) asked.current = -1;
  }, [model]);
  const onEndRef = useRef(onEndReached);
  useLayoutEffect(() => {
    onEndRef.current = onEndReached;
  });
  useEffect(look, [look, items]);

  const shown: number[] = [];
  const from = windowed ? Math.min(near.from, items.length) : 0;
  const to = windowed ? Math.min(near.to, items.length) : items.length;
  for (let index = from; index < to; index += 1) shown.push(index);
  // The one that is held stays, or its touch would end.
  const heldIndex = heldIndexKey === null ? -1 : keys.indexOf(heldIndexKey);
  if (heldIndex >= 0 && heldIndex < from) {
    const row = Math.floor(heldIndex / columns) * columns;
    shown.unshift(...Array.from({ length: Math.min(columns, from - row) }, (_unused, at) => row + at));
  } else if (heldIndex >= to) {
    const row = Math.floor(heldIndex / columns) * columns;
    shown.push(...Array.from({ length: Math.min(columns, items.length - row) }, (_unused, at) => row + at));
  }
  const places = windowed ? model.places() : [];
  const startOf = (index: number) => (index < places.length ? (horizontal ? places[index].x : places[index].y) : 0);
  const rowsEnd = () => {
    const last = items.length - 1;
    const row = Math.floor(last / columns) * columns;
    let size = 0;
    for (let index = row; index <= last; index += 1) size = Math.max(size, horizontal ? model.size(keys[index]).width : model.size(keys[index]).height);
    return startOf(last) + size + gap;
  };
  const space = (key: string, length: number) => (length > 0.5 ? <View key={key} style={horizontal ? { width: length } : { height: length, width: '100%' }} /> : null);

  const rows: (ReactElement | null)[] = [];
  let next = 0;
  for (const index of shown) {
    // Where the last one that is drawn ends, the ones up to here are only room.
    if (index > next) rows.push(space(`space ${rows.length ? 'after' : 'before'}`, startOf(index) - startOf(next)));
    const key = keys[index];
    rows.push(
      <Row
        key={`:${key}`}
        engine={engine as Engine}
        model={model as ListModel}
        itemKey={key}
        item={items[index]}
        index={index}
        count={items.length}
        shift={model.shift(key)}
        turn={model.turn}
        renderItem={renderItem as any}
        whole={activation === 'longPress'}
        selected={selected && model.isSelected(key)}
        delay={delay}
        style={wraps ? WRAPPED : styleOf(horizontal, columns, cell, gap, index % columns === columns - 1, horizontal || columns === 1 ? index === items.length - 1 : index >= Math.floor((items.length - 1) / columns) * columns)}
      />
    );
    next = index + 1;
  }
  if (next < items.length) rows.push(space('space end', rowsEnd() - gap - startOf(next)));

  return (
    <ScrollView
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      {...rest}
      ref={useCallback(
        (view: ScrollView | null) => {
          model.scrollView = view;
          give(scrollRef, view);
        },
        [model, scrollRef]
      )}
      horizontal={horizontal}
      scrollEnabled={scrollEnabled && !locked && !frozen}
      style={style}
      onLayout={(event: any) => {
        const { layout } = event.nativeEvent;
        model.viewport = { width: layout.width, height: layout.height };
        engine.moved();
        cards?.moved();
        look();
        onLayout?.(event);
      }}
      onContentSizeChange={(contentWidth: number, height: number) => {
        if (horizontal && !model.content.width && !rest.contentOffset) toStart(model.scrollView, contentWidth);
        model.content = { width: contentWidth, height };
        engine.moved();
        cards?.moved();
        if (horizontal && model.isRTL && !isBusy()) {
          model.scrollKnown = false;
          void measureScroller(model.scrollView).then(({ scroll }) => {
            if (!model.scrollKnown && scroll) model.scroll = scroll.x;
            model.scrollKnown = true;
            look();
          });
        } else look();
        onContentSizeChange?.(contentWidth, height);
      }}
      onScroll={(event: any) => {
        const { contentOffset } = event.nativeEvent;
        // While something is held, the list goes where it is told, and this only says so later.
        if (!isBusy()) {
          model.scroll = horizontal ? contentOffset.x : contentOffset.y;
          model.scrollKnown = true;
        }
        look();
        onScroll?.(event);
      }}
    >
      {header}
      <View
        collapsable={false}
        onLayout={({ nativeEvent: { layout } }: any) => {
          model.body = layout;
          engine.moved();
          // Also when it is not needed yet: a list that becomes a grid is as wide as before, and hears nothing of it.
          if (!horizontal) setWidth(layout.width);
        }}
        style={horizontal ? { flexDirection: 'row' } : wraps ? { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap } : columns > 1 ? { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' } : undefined}
      >
        {needsWidth && !width ? null : rows}
      </View>
      {items.length || model.extra ? null : empty}
      {model.extra ? <View style={horizontal ? { width: model.extra } : { height: model.extra }} /> : null}
      {footer}
    </ScrollView>
  );
}

const WRAPPED: ViewStyle = { maxWidth: '100%' };
const styles = new Map<string, ViewStyle>();
/** The same object for the same look, so that rows need not be drawn again. */
function styleOf(horizontal: boolean, columns: number, cell: number, gap: number, endOfRow: boolean, last: boolean): ViewStyle | undefined {
  if (columns === 1 && (!gap || last)) return undefined;
  const key = [horizontal, columns, cell, gap, endOfRow, last].join();
  let style = styles.get(key);
  if (!style) {
    style = columns > 1 ? { width: cell, marginEnd: endOfRow ? 0 : gap, marginBottom: last ? 0 : gap } : horizontal ? { marginEnd: gap } : { marginBottom: gap };
    if (styles.size > 200) styles.clear();
    styles.set(key, style);
  }
  return style;
}
