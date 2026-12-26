import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { AccessibilityInfo, Animated, AppState, ScrollView, Text, View, type ScrollViewProps, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { Engine, PageModel, type AreaModel, type GroupProps, type Held, type SortablePiece, type SortablePlace } from './engine';

export const EngineContext = createContext<Engine | null>(null);
/** For those who want to scroll by themselves. */
export function give<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}
/** In what a board scrolls. */
export const WithinContext = createContext(false);
export const PageContext = createContext<PageModel | null>(null);
/** How each list draws what is held. */
export const drawings = new WeakMap<object, (held: Held) => ReactNode>();

export interface SortableGroupProps extends GroupProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Of what is held, such as another shadow. */
  heldStyle?: StyleProp<ViewStyle>;
  /** Drawn over what is held if several are moved, in place of a badge with their number. */
  renderCount?: (count: number) => ReactNode;
}

const Badge = ({ count }: { count: number }) => (
  <View style={{ position: 'absolute', top: -10, end: -6, minWidth: 24, height: 24, paddingHorizontal: 6, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1d4ed8' }}>
    <Text allowFontScaling={false} style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>
      {count}
    </Text>
  </View>
);

const LIFTED: ViewStyle = { shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } };

function Overlay({ engine, style, renderCount }: { engine: Engine; style?: StyleProp<ViewStyle>; renderCount?: (count: number) => ReactNode }) {
  const held = useSyncExternalStore(engine.subscribe, () => engine.held, () => null);
  if (!held) return null;
  const { model, origin, size, position, count } = held;
  return (
    // Places in it are from the left, also in a right-to-left layout.
    <View
      pointerEvents="none"
      // The item itself is still there for a screen reader.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 1000, elevation: 8, direction: 'ltr' }}
    >
      <Animated.View
        key={held.key}
        style={[{ position: 'absolute', left: 0, top: 0, width: size.width, height: size.height }, LIFTED, style, { direction: model.isRTL ? 'rtl' : 'ltr', transform: [{ translateX: origin.x }, { translateY: origin.y }, { translateX: position.x }, { translateY: position.y }, { scale: 1.03 }] }]}
      >
        {drawings.get(model)?.(held)}
        {count > 1 ? (renderCount ? renderCount(count) : <Badge count={count} />) : null}
      </Animated.View>
    </View>
  );
}

/** Lists in it exchange their items. What is held is drawn over all of it, so give it the room there is. */
export function SortableGroup({ children, style, heldStyle, renderCount, ...props }: SortableGroupProps) {
  return (
    <Provide props={props} style={style} heldStyle={heldStyle} renderCount={renderCount}>
      {children}
    </Provide>
  );
}

export function Provide({ props, inLine = false, engine: given, children, style, heldStyle, renderCount }: { props: GroupProps; inLine?: boolean; engine?: Engine; children: ReactNode; style?: StyleProp<ViewStyle>; heldStyle?: StyleProp<ViewStyle>; renderCount?: (count: number) => ReactNode }) {
  const [own] = useState(() => given ?? new Engine());
  const engine = given ?? own;
  const page = useContext(PageContext);
  const dragging = useSyncExternalStore(engine.subscribe, () => !!engine.held, () => false);
  useLayoutEffect(() => {
    engine.page = page;
    engine.props = props;
    engine.inLine = inLine;
  });
  useEffect(() => {
    let on = true;
    const set = (reduce: boolean) => {
      if (on) engine.reduceMotion = !!reduce;
    };
    AccessibilityInfo.isReduceMotionEnabled().then(set, () => undefined);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', set);
    const app = AppState.addEventListener('change', (state: string) => state === 'background' && engine.cancel());
    return () => {
      on = false;
      listener?.remove();
      app?.remove();
    };
  }, [engine]);
  return (
    <EngineContext.Provider value={engine}>
      <View
        ref={(view) => {
          engine.root = view;
        }}
        collapsable={false}
        onLayout={() => engine.moved()}
        // Buttons in an item let go of the finger once the item is held.
        onMoveShouldSetResponderCapture={() => engine.isBusy}
        onResponderTerminationRequest={() => !engine.isBusy}
        // Above what comes after it.
        style={[style, dragging && { zIndex: 1000 }]}
      >
        {children}
        <Overlay engine={engine} style={heldStyle} renderCount={renderCount} />
      </View>
    </EngineContext.Provider>
  );
}

/**
 * A `ScrollView` for a page with sortable lists among other things. It stays where it is while an item is held, and scrolls
 * when the item comes near its edge. The lists in it get `scrollEnabled={false}`, as it is the page that scrolls.
 */
export function SortableScrollView({ children, scrollRef, scrollEnabled = true, onScroll, onLayout, onContentSizeChange, ...rest }: ScrollViewProps & { children?: ReactNode; scrollRef?: Ref<ScrollView> }) {
  const [page] = useState(() => new PageModel());
  const locked = useSyncExternalStore(page.subscribe, () => page.locked, () => false);
  return (
    // While Android shows that a list ends, which takes about a second, no touch gets past the list: no handle hears of it.
    <ScrollView
      scrollEventThrottle={16}
      keyboardShouldPersistTaps="handled"
      overScrollMode="never"
      {...rest}
      ref={useCallback(
        (view: ScrollView | null) => {
          page.scrollView = view;
          give(scrollRef, view);
        },
        [page, scrollRef]
      )}
      scrollEnabled={scrollEnabled && !locked}
      onLayout={(event: any) => {
        page.viewport = event.nativeEvent.layout.height;
        page.seen.bump();
        onLayout?.(event);
      }}
      onContentSizeChange={(width: number, height: number) => {
        page.content = height;
        page.seen.bump();
        onContentSizeChange?.(width, height);
      }}
      onScroll={(event: any) => {
        if (!page.locked) {
          page.scroll = event.nativeEvent.contentOffset.y;
          page.seen.bump();
        }
        onScroll?.(event);
      }}
    >
      <PageContext.Provider value={page}>{children}</PageContext.Provider>
    </ScrollView>
  );
}

export interface SortableDropAreaProps<T> extends Omit<ViewProps, 'children'> {
  /** `items` are all that were dropped, if several are moved together. */
  onDrop: (item: T, from: SortablePlace, items: SortablePiece<T>[]) => void;
  /** Asked for each of them. */
  accepts?: (item: T, from: SortablePlace) => boolean;
  children?: ReactNode | ((state: { over: boolean; dragging: boolean }) => ReactNode);
}

/** A place in a group to drop items on, such as a bin. */
export function SortableDropArea<T = any>({ onDrop, accepts, children, onLayout, ...rest }: SortableDropAreaProps<T>) {
  const engine = useContext(EngineContext);
  if (!engine) throw new Error('A SortableDropArea belongs in a SortableGroup.');
  const within = useContext(WithinContext);
  const [over, setOver] = useState(false);
  const dragging = useSyncExternalStore(engine.subscribe, () => !!engine.held, () => false);
  const area = useRef<AreaModel | null>(null);
  area.current ??= { within, view: null, frame: null, onDrop, setOver };
  useLayoutEffect(() => {
    Object.assign(area.current!, { onDrop, accepts });
  });
  useLayoutEffect(() => {
    const own = area.current!;
    return engine.addArea(own);
  }, [engine]);
  return (
    <View
      {...rest}
      ref={(view: View | null) => {
        area.current!.view = view;
      }}
      collapsable={false}
      onLayout={(event: any) => {
        engine.moved();
        onLayout?.(event);
      }}
    >
      {typeof children === 'function' ? children({ over, dragging }) : children}
    </View>
  );
}

/** Whether something is held in the group around it. */
export function useIsDragging(): boolean {
  const engine = useContext(EngineContext);
  const subscribe = useMemo(() => engine?.subscribe ?? (() => () => undefined), [engine]);
  return useSyncExternalStore(subscribe, () => !!engine?.held, () => false);
}
