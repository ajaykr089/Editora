import { memo, useRef } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import type { Point, Size } from './geometry';

interface Scroller {
  scrollTo(to: { x: number; y: number; animated: boolean }): void;
}
interface TouchPlace {
  pageX: number;
  pageY: number;
  locationX: number;
  locationY: number;
}
/** On an iPhone what takes the finger is in the guard, elsewhere around it. */
export const isInGuard = (): boolean => Platform.OS === 'ios';
/** Where the corner of the touched area is on the screen: nothing has to be measured, and it is right in a scrolled page. */
export const cornerOf = ({ pageX, pageY, locationX, locationY }: TouchPlace, { current }: { current: Point }): Point => ({ x: pageX - locationX + current.x, y: pageY - locationY + current.y });

type Event = { nativeEvent: { touches: readonly { target: unknown }[]; changedTouches: readonly { target: unknown }[] } };
type Handlers = Record<string, (event: never) => unknown>;
/**
 * The same, told by the touches themselves. The scroller takes the finger in JavaScript while it comes to rest,
 * and a tap right after a drag would be lost.
 */
function byTouch({ onStartShouldSetResponder, onResponderTerminationRequest, ...on }: Handlers): object {
  const tell = (name: string, event: Event) => on[`onResponder${name}`]?.(event as never);
  return {
    onStartShouldSetResponder,
    onResponderTerminationRequest,
    onTouchStart: (event: Event) => {
      const { touches, changedTouches } = event.nativeEvent;
      const { target } = changedTouches[0] ?? touches[0];
      if (touches.filter((one) => one.target === target).length <= changedTouches.length) tell('Grant', event);
      tell('Start', event);
    },
    onTouchMove: (event: Event) => tell('Move', event),
    onTouchEnd: (event: Event) => tell('Release', event),
    onTouchCancel: (event: Event) => tell('Terminate', event),
  };
}

/**
 * Keeps a page or a sheet around the canvas still while a finger is on it. A scroller further out takes the finger along,
 * unless there is one further in. That is this one: the finger moves it, which nobody sees, as there is nothing in it.
 * It is always far from its ends, where the page would go on.
 *
 * An iPhone never asks who has the finger in JavaScript. What takes it is in the scroller, and `moved` is how far that has
 * gone; places in it are off by that. Android asks, but a quick finger is faster than the answer. There, the scroller itself
 * must be touched, so what takes the finger is around it, and places are right as they are.
 */
export const Guard = memo(function Guard({ width, height, moved, touches }: Size & { moved: { current: Point }; touches: Handlers }) {
  const view = useRef<Scroller>(null);
  const back = () => view.current?.scrollTo({ x: isInGuard() ? width : 0, y: height, animated: false });
  const isIn = isInGuard();
  return (
    <ScrollView
      ref={view}
      testID="workflow-guard"
      // Another size is another place in the middle.
      key={`${width},${height}`}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      nestedScrollEnabled
      overScrollMode="never"
      alwaysBounceHorizontal
      alwaysBounceVertical
      scrollsToTop={false}
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="always"
      decelerationRate={0}
      // Android scrolls one way only.
      contentOffset={{ x: isIn ? width : 0, y: height }}
      // Told in the order things happen, so it is up to date when the next finger comes.
      scrollEventThrottle={1}
      onScroll={isIn ? ({ nativeEvent: { contentOffset } }: { nativeEvent: { contentOffset: Point } }) => void (moved.current = contentOffset) : undefined}
      onTouchEnd={isIn ? undefined : back}
      onTouchCancel={isIn ? undefined : back}
      onScrollEndDrag={back}
      onMomentumScrollEnd={back}
      style={{ position: 'absolute', left: 0, top: 0, width, height }}
      contentContainerStyle={{ width: isIn ? width * 3 : width, height: height * 3, pointerEvents: isIn ? 'auto' : 'none' }}
    >
      {/* In the scroller, not around it: that keeps still when something around it has the finger. */}
      {isIn ? <View {...byTouch(touches)} collapsable={false} style={{ width: width * 3, height: height * 3 }} /> : null}
    </ScrollView>
  );
});
/** For `moved`, from the start. */
export const useMoved = ({ width, height }: Size): { current: Point } => {
  const moved = useRef<Point>({ x: 0, y: 0 });
  const size = useRef('');
  if (size.current !== `${width},${height}`) {
    size.current = `${width},${height}`;
    moved.current = isInGuard() ? { x: width, y: height } : { x: 0, y: 0 };
  }
  return moved;
};
