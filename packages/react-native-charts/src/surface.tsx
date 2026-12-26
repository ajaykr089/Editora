import { useEffect, useRef, useState, type RefObject } from 'react';
import { Platform, ScrollView, View, type GestureResponderEvent, type NativeTouchEvent as Touch } from 'react-native';

export interface SurfaceProps {
  width: number;
  height: number;
  /** What a finger that goes sideways does: select what it passes, the same after a moment without moving, or nothing. */
  mode: 'slide' | 'hold' | 'tap';
  onTouch: (x: number, y: number, isTap: boolean) => void;
  /** A finger has waited, and the chart must not scroll until it is up. */
  onHold: (isHeld: boolean) => void;
  pinch?: Pinch;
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

/** Two fingers: `scale` is how much further apart they are than at first, `shift` how far their middle went. */
export interface Pinch {
  onStart: (at: number) => void;
  onMove: (scale: number, shift: number) => void;
  onEnd: () => void;
}

const HOLD = 250;
const SLOP = 8;
const middle = (touches: readonly Touch[]) => ({ x: (touches[0].pageX + touches[1].pageX) / 2, far: Math.max(1, Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY)) });

/**
 * Lies over the drawing and gets all touches: positions are then always measured from the same view. A page that scrolls up
 * and down still does when the finger starts on a chart and goes that way.
 */
export function Surface({ width, height, mode, onTouch, onHold, pinch, testID }: SurfaceProps) {
  const start = useRef<{ x: number; y: number; at: number; top: number; moved: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const isHeld = useRef(false);
  const pair = useRef<{ x: number; far: number } | null>(null);
  // While two fingers are down, the view they are on has to stay, whatever the chart becomes.
  const [pinchedIn, setPinchedIn] = useState<SurfaceProps['mode'] | null>(null);
  const latest = useRef({ onTouch, onHold });
  latest.current = { onTouch, onHold };
  const now = pinchedIn ?? mode;
  const isScroller = now === 'slide' && Platform.OS === 'ios';

  const spot = ({ nativeEvent }: GestureResponderEvent) => ({ x: nativeEvent.locationX - (isScroller ? width : 0), y: nativeEvent.locationY });
  const distance = ({ nativeEvent }: GestureResponderEvent): [number, number] => (start.current ? [Math.abs(nativeEvent.pageX - start.current.x), Math.abs(nativeEvent.pageY - start.current.y)] : [0, 0]);
  // Android measures from what is below the finger, which is another view once it has left this one.
  const drag = ({ nativeEvent }: GestureResponderEvent) => start.current && !pair.current && nativeEvent.touches.length < 2 && onTouch(start.current.at + nativeEvent.pageX - start.current.x, start.current.top + nativeEvent.pageY - start.current.y, false);
  const release = () => {
    clearTimeout(timer.current);
    if (isHeld.current) latest.current.onHold(false);
    isHeld.current = false;
  };
  const endPinch = () => {
    if (!pair.current) return;
    pair.current = null;
    setPinchedIn(null);
    pinch?.onEnd();
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const touches = {
    onTouchStart: (event: GestureResponderEvent) => {
      const { touches: all, pageX, pageY } = event.nativeEvent;
      release();
      if (all.length > 1) {
        start.current = null;
        if (pinch && all.length === 2 && !pair.current) {
          pair.current = middle(all);
          setPinchedIn(mode);
          pinch.onStart(spot(event).x + pair.current.x - pageX);
        }
        return;
      }
      start.current = { x: pageX, y: pageY, at: spot(event).x, top: spot(event).y, moved: false };
      // On a chart that scrolls, sliding is for scrolling. A finger that waits first selects.
      if (now === 'hold')
        timer.current = setTimeout(() => {
          if (!start.current || start.current.moved) return;
          isHeld.current = true;
          latest.current.onHold(true);
          latest.current.onTouch(start.current.at, start.current.top, false);
        }, HOLD);
    },
    onTouchMove: (event: GestureResponderEvent) => {
      const { touches: all } = event.nativeEvent;
      if (pair.current) {
        if (all.length < 2) return;
        const { x, far } = middle(all);
        pinch?.onMove(far / pair.current.far, x - pair.current.x);
        return;
      }
      if (isHeld.current) return void drag(event);
      const [dx, dy] = distance(event);
      if (start.current && (dx > SLOP || dy > SLOP)) {
        start.current.moved = true;
        clearTimeout(timer.current);
      }
    },
    onTouchEnd: (event: GestureResponderEvent) => {
      const isTap = start.current && !start.current.moved && !isHeld.current;
      release();
      start.current = null;
      if (pair.current && event.nativeEvent.touches.length < 2) endPinch();
      else if (isTap) onTouch(spot(event).x, spot(event).y, true);
    },
    // A scroller around the chart has taken the finger.
    onTouchCancel: () => {
      release();
      start.current = null;
      endPinch();
    },
  };
  return (
    <View
      testID={testID}
      style={{ ...FULL, width, height }}
      {...(isScroller ? null : touches)}
      onStartShouldSetResponder={({ nativeEvent }: GestureResponderEvent) => !!pinch && nativeEvent.touches.length > 1}
      onMoveShouldSetResponder={(event: GestureResponderEvent) => {
        const [dx, dy] = distance(event);
        return !!pair.current || isHeld.current || (now === 'slide' && !isScroller && dx > 6 && dx > dy);
      }}
      onResponderGrant={(event: GestureResponderEvent) => {
        if (now === 'slide' && !isScroller) drag(event);
        // Nothing around it scrolls until the finger is up.
        return true;
      }}
      onResponderMove={(event: GestureResponderEvent) => {
        if (now === 'slide' && !isScroller) drag(event);
      }}
      onResponderTerminationRequest={() => false}
    >
      {isScroller ? <Scrubber width={width} height={height} isEnabled={!pinchedIn} touches={touches} onDrag={(by) => start.current && onTouch(start.current.at + by, 0, false)} /> : null}
    </View>
  );
}

/**
 * On iOS a page goes on scrolling below a finger that a view in it has taken. Only another scroller can keep it still, so an
 * invisible one follows the finger sideways and says how far it went; up and down is left to the page.
 */
function Scrubber({ width, height, isEnabled, touches, onDrag }: { width: number; height: number; isEnabled: boolean; touches: object; onDrag: (by: number) => void }) {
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
      scrollEnabled={isEnabled}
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
