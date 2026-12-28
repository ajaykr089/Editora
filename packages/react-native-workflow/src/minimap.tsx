import { memo, useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import { Animated, View } from 'react-native';
import type { DriverValues } from './driver';
import type { Engine } from './engine';
import { grow, type Rect, type Size } from './geometry';
import { cornerOf, Guard, isInGuard, useMoved } from './guard';
import { statusColor } from './status';
import type { WorkflowTheme } from './theme';

const SIZE: Size = { width: 116, height: 84 };
const EDGE = 6;
/** More boxes than this are too small to tell apart, and cost time. */
const MOST = 240;

/** The steps as small boxes. Steps that would fall on each other are one box. */
export function boxes(steps: readonly { rect: Rect; color: string }[], content: Rect, scale: number): (Rect & { color: string })[] {
  for (let cell = 2; ; cell *= 1.5) {
    const seen = new Map<string, Rect & { color: string }>();
    for (const { rect, color } of steps) {
      const x = Math.floor(((rect.x - content.x) * scale) / cell) * cell;
      const y = Math.floor(((rect.y - content.y) * scale) / cell) * cell;
      const at = `${x},${y}`;
      if (!seen.has(at)) seen.set(at, { x, y, width: Math.max(2, rect.width * scale), height: Math.max(2, rect.height * scale), color });
    }
    if (seen.size <= MOST) return [...seen.values()];
  }
}

/** All of the workflow, small, with a frame around what is on the screen. The frame moves without JavaScript. */
export const Minimap = memo(function Minimap({ engine, values, size, theme }: { engine: Engine; values: DriverValues; size: Size; theme: WorkflowTheme }) {
  const content = useSyncExternalStore(
    useCallback((listener) => engine.subscribe('content', listener), [engine]),
    () => engine.content,
  );
  const painted = useSyncExternalStore(
    useCallback((listener) => engine.subscribe('paint', listener), [engine]),
    () => engine.painted,
  );
  // What it shows of the canvas: all steps, in the middle.
  const [area, scale] = useMemo(() => {
    const { x, y, width, height } = grow(content, 40);
    const fit = Math.min((SIZE.width - 2 * EDGE) / width, (SIZE.height - 2 * EDGE) / height);
    const [across, down] = [SIZE.width / fit, SIZE.height / fit];
    return [{ x: x + (width - across) / 2, y: y + (height - down) / 2, width: across, height: down }, fit] as const;
  }, [content]);
  const steps = useMemo(() => boxes(engine.props.graph.nodes.map(({ id }) => engine.state(id)!).map((state) => ({ rect: state, color: state.look.run ? statusColor(state.look.run.status, theme) : theme.tones[state.look.tone] ?? theme.tones.gray })), area, scale), [engine, area, scale, theme, painted]);
  const frame = useMemo(() => {
    const along = (value: Animated.Value, length: number, from: number) =>
      Animated.add(Animated.multiply(Animated.divide(Animated.subtract(length / 2, value), values.zoom), scale), -from * scale - (length * scale) / 2);
    return [{ translateX: along(values.x, size.width, area.x) }, { translateY: along(values.y, size.height, area.y) }, { scale: Animated.divide(1, values.zoom) }];
  }, [values, size, area, scale]);

  const start = useRef({ corner: { x: 0, y: 0 }, pageX: 0, pageY: 0 });
  const moved = useMoved(SIZE);
  const go = (pageX: number, pageY: number, isGlide: boolean) => {
    const { x, y } = start.current.corner;
    engine.lookAt({ x: area.x + (pageX - x) / scale, y: area.y + (pageY - y) / scale }, isGlide);
  };
  const touches = {
    onStartShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: ({ nativeEvent }: { nativeEvent: Record<'locationX' | 'locationY' | 'pageX' | 'pageY', number> }) => {
      const { pageX, pageY } = nativeEvent;
      start.current = { corner: cornerOf(nativeEvent, moved), pageX, pageY };
      go(pageX, pageY, true);
      // As in the canvas: the page stays.
      return true;
    },
    onResponderMove: ({ nativeEvent: { pageX, pageY } }: { nativeEvent: Record<'pageX' | 'pageY', number> }) => {
      // A finger never rests: a small move is still a tap.
      if (Math.hypot(pageX - start.current.pageX, pageY - start.current.pageY) > 4) go(pageX, pageY, false);
    },
  };
  return (
    <View
      {...(isInGuard() ? null : touches)}
      testID="workflow-minimap"
      // It shows nothing a screen reader cannot find in the steps.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', right: 10, bottom: 10, ...SIZE, overflow: 'hidden', borderRadius: 10, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card }}
    >
      <Guard {...SIZE} moved={moved} touches={touches} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, ...SIZE }}>
        {steps.map(({ x, y, width, height, color }, index) => (
          <View key={index} style={{ position: 'absolute', left: x, top: y, width, height, borderRadius: 1, backgroundColor: color }} />
        ))}
        <Animated.View style={{ position: 'absolute', left: 0, top: 0, width: Math.max(1, size.width * scale), height: Math.max(1, size.height * scale), opacity: 0.22, backgroundColor: theme.accent, transform: frame }} />
      </View>
    </View>
  );
});
