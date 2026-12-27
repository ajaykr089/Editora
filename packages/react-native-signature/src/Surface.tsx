import { memo, useEffect, useRef, type MutableRefObject } from 'react';
import { Platform, ScrollView, Text, TextInput, View, type GestureResponderEvent, type NativeScrollEvent } from 'react-native';

const isIOS = Platform.OS === 'ios';
const ROOM = 3000;
const MIDDLE = { x: ROOM, y: ROOM };
const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
// Enough empty lines that it can always be scrolled.
const LINES = '\n'.repeat(60);

/**
 * For Android. A text field that can be scrolled asks all views around it to leave the finger alone, at once. It cannot be
 * written in, selected or reached. It is never drawn again: while its text is laid out it would let one finger through.
 */
const Shield = memo(function Shield() {
  return (
    <TextInput
      editable={false}
      multiline
      scrollEnabled
      defaultValue={LINES}
      focusable={false}
      caretHidden
      contextMenuHidden
      showSoftInputOnFocus={false}
      underlineColorAndroid="transparent"
      autoComplete="off"
      importantForAutofill="no"
      importantForAccessibility="no-hide-descendants"
      style={[FILL, { padding: 0, fontSize: 60, color: 'transparent', opacity: 0 }]}
    />
  );
});

interface SurfaceProps {
  width: number;
  height: number;
  /** When it is off, the page around the pad scrolls as if the pad were not there. */
  on: boolean;
  /** True while a finger draws. */
  busy: () => boolean;
  /** How far what is below the finger has moved, which `locationX` and `locationY` include. */
  offset: MutableRefObject<{ x: number; y: number }>;
  testID?: string;
  onTouchStart: (event: GestureResponderEvent) => void;
  onTouchMove: (event: GestureResponderEvent) => void;
  onTouchEnd: (event: GestureResponderEvent) => void;
  onTouchCancel: () => void;
}

/**
 * Takes the finger, and keeps everything around the pad from taking it: a page that scrolls, tabs to swipe, a sheet to pull down.
 * Those decide in native code, before JavaScript has answered. So there is something native below the finger that holds them
 * off from the first touch, and is not seen.
 */
export function Surface({ width, height, on, busy, offset, testID, ...touches }: SurfaceProps) {
  const hold = {
    testID,
    onStartShouldSetResponder: () => on,
    onResponderTerminationRequest: () => false,
  };
  if (isIOS) return <Scroller {...{ width, height, on, busy, offset }} finger={{ ...hold, ...touches }} />;
  // React Native lets the view that has the finger take the touches of everything in it, in native code, and is told late that
  // it was lifted. So that cannot be a view around the shield, or it would take the next touch before the shield knows of it.
  return (
    <View {...touches} style={FILL}>
      {on ? <Shield /> : null}
      {on ? <Text {...hold} accessible={false} importantForAccessibility="no-hide-descendants" style={FILL} /> : null}
    </View>
  );
}

/** On iOS only another scroller keeps a page still, so there is one with much room on every side. The ink is not in it. */
function Scroller({ width, height, on, busy, offset, finger }: Pick<SurfaceProps, 'width' | 'height' | 'on' | 'busy' | 'offset'> & { finger: object }) {
  const scroller = useRef<ScrollView>(null);
  // Put back as soon as the finger is lifted. It would glide on for half a second, and with every step the page that is
  // around it takes the finger from the button that is being pressed.
  const resting = useRef<number | undefined>(undefined);
  const rest = () => {
    clearTimeout(resting.current);
    resting.current = setTimeout(() => {
      if (!busy()) scroller.current?.scrollTo({ ...MIDDLE, animated: false });
    }, 10);
  };
  useEffect(() => () => clearTimeout(resting.current), []);
  return (
    <ScrollView
      // The offset it starts with is only used once.
      key={`${width} ${height}`}
      ref={scroller}
      style={[FILL, { direction: 'ltr' }]}
      contentContainerStyle={{ width: width + 2 * ROOM, height: height + 2 * ROOM }}
      contentOffset={MIDDLE}
      onLayout={() => {
        offset.current = MIDDLE;
      }}
      onScroll={({ nativeEvent }: { nativeEvent: NativeScrollEvent }) => {
        offset.current = nativeEvent.contentOffset;
      }}
      scrollEventThrottle={1}
      onScrollEndDrag={rest}
      onMomentumScrollBegin={rest}
      scrollEnabled={on}
      decelerationRate={0}
      keyboardShouldPersistTaps="always"
      contentInsetAdjustmentBehavior="never"
      scrollsToTop={false}
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
    >
      <View {...finger} style={{ flex: 1 }} />
    </ScrollView>
  );
}
