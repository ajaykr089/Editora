import { useRef, type RefObject } from 'react';
import { Platform, ScrollView, View, type GestureResponderEvent } from 'react-native';

export interface SurfaceProps {
  width: number;
  height: number;
  /** A finger that goes sideways selects what it passes. */
  scrub: boolean;
  onTouch: (x: number, y: number, isTap: boolean) => void;
  testID?: string;
}

const FULL = { position: 'absolute', left: 0, top: 0 } as const;
const ACTIONS = [{ name: 'increment' }, { name: 'decrement' }];

/** For the view around a plot: one stop for a screen reader, where swiping up and down goes from point to point. */
export function readable(isInteractive: boolean, label: string, value: string, onStep: (by: 1 | -1) => void) {
  if (!isInteractive) return { accessible: true, accessibilityRole: 'image', accessibilityLabel: label };
  return {
    accessible: true,
    accessibilityRole: 'adjustable',
    accessibilityLabel: label,
    accessibilityValue: value ? { text: value } : undefined,
    accessibilityActions: ACTIONS,
    onAccessibilityAction: ({ nativeEvent }: { nativeEvent: { actionName: string } }) => {
      if (nativeEvent.actionName === 'increment') onStep(1);
      if (nativeEvent.actionName === 'decrement') onStep(-1);
    },
  };
}

/**
 * Lies over the drawing and gets all touches: positions are then always measured from the same view. A page that scrolls up
 * and down still does when the finger starts on a chart and goes that way.
 */
export function Surface({ width, height, scrub, onTouch, testID }: SurfaceProps) {
  const start = useRef<{ x: number; y: number; at: number; top: number; moved: boolean } | null>(null);
  const isScroller = scrub && Platform.OS === 'ios';
  const spot = ({ nativeEvent }: GestureResponderEvent) => ({ x: nativeEvent.locationX - (isScroller ? width : 0), y: nativeEvent.locationY });
  const distance = ({ nativeEvent }: GestureResponderEvent): [number, number] => (start.current ? [Math.abs(nativeEvent.pageX - start.current.x), Math.abs(nativeEvent.pageY - start.current.y)] : [0, 0]);
  // Android measures from what is below the finger, which is another view once it has left this one.
  const drag = ({ nativeEvent }: GestureResponderEvent) => start.current && onTouch(start.current.at + nativeEvent.pageX - start.current.x, start.current.top + nativeEvent.pageY - start.current.y, false);
  const touches = {
    onTouchStart: (event: GestureResponderEvent) => {
      start.current = event.nativeEvent.touches.length > 1 ? null : { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY, at: spot(event).x, top: spot(event).y, moved: false };
    },
    onTouchMove: (event: GestureResponderEvent) => {
      const [dx, dy] = distance(event);
      if (start.current && (dx > 8 || dy > 8)) start.current.moved = true;
    },
    onTouchEnd: (event: GestureResponderEvent) => {
      const isTap = start.current && !start.current.moved;
      start.current = null;
      if (isTap) onTouch(spot(event).x, spot(event).y, true);
    },
  };
  return (
    <View
      testID={testID}
      style={{ ...FULL, width, height }}
      {...(isScroller
        ? null
        : {
            ...touches,
            onMoveShouldSetResponder: (event: GestureResponderEvent) => {
              const [dx, dy] = distance(event);
              return scrub && dx > 6 && dx > dy;
            },
            onResponderGrant: (event: GestureResponderEvent) => {
              drag(event);
              // Nothing around it scrolls until the finger is up.
              return true;
            },
            onResponderMove: drag,
            onResponderTerminationRequest: () => false,
          })}
    >
      {isScroller ? <Scrubber width={width} height={height} touches={touches} onDrag={(by) => start.current && onTouch(start.current.at + by, 0, false)} /> : null}
    </View>
  );
}

/**
 * On iOS a page goes on scrolling below a finger that a view in it has taken. Only another scroller can keep it still, so an
 * invisible one follows the finger sideways and says how far it went; up and down is left to the page.
 */
function Scrubber({ width, height, touches, onDrag }: { width: number; height: number; touches: object; onDrag: (by: number) => void }) {
  const scroller = useRef<ScrollView>(null);
  const isDragged = useRef(false);
  const back = () => {
    isDragged.current = false;
    scroller.current?.scrollTo({ x: width, animated: false });
  };
  return (
    <ScrollView
      ref={scroller as RefObject<ScrollView>}
      horizontal
      directionalLockEnabled
      scrollsToTop={false}
      showsHorizontalScrollIndicator={false}
      contentOffset={{ x: width, y: 0 }}
      // The page may have a width that comes later or changes.
      onContentSizeChange={back}
      decelerationRate={0}
      scrollEventThrottle={16}
      onScrollBeginDrag={() => {
        isDragged.current = true;
      }}
      onScroll={({ nativeEvent }) => {
        if (isDragged.current) onDrag(width - nativeEvent.contentOffset.x);
      }}
      onScrollEndDrag={back}
      onMomentumScrollEnd={back}
      style={{ width, height, direction: 'ltr' }}
      contentContainerStyle={{ width: width * 3, height, direction: 'ltr' }}
    >
      <View style={{ width: width * 3, height }} {...touches} />
    </ScrollView>
  );
}
