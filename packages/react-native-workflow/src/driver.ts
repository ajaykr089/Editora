import { Animated } from 'react-native';
import type { Clock, Driver } from './engine';
import type { Viewport } from './geometry';

const PARTS = ['x', 'y', 'zoom'] as const;
export type DriverValues = Record<(typeof PARTS)[number], Animated.Value>;

/** Three values of the native driver: setting one moves the view without React and without layout. */
export function createDriver(track: (view: Viewport) => void): Driver & { values: DriverValues; style: object; connect(): () => void } {
  const values = { x: new Animated.Value(0, { useNativeDriver: true }), y: new Animated.Value(0, { useNativeDriver: true }), zoom: new Animated.Value(1, { useNativeDriver: true }) };
  const latest: Viewport = { x: 0, y: 0, zoom: 1 };
  let frame: number | null = null;
  let turn = 0;
  const set = (view: Viewport) => PARTS.forEach((part) => values[part].setValue((latest[part] = view[part])));
  return {
    values,
    style: { transform: [{ translateX: values.x }, { translateY: values.y }, { scale: values.zoom }] },
    set,
    glide(to, duration, easing, done) {
      const own = (turn += 1);
      let left = PARTS.length;
      PARTS.forEach((part) =>
        Animated.timing(values[part], { toValue: to[part], duration, easing, useNativeDriver: true }).start(({ finished }) => {
          left -= 1;
          if (!finished || left || own !== turn) return;
          // React draws the view from these when it draws it again.
          set(to);
          done();
        }),
      );
    },
    stop(at) {
      turn += 1;
      let left = PARTS.length;
      PARTS.forEach((part) =>
        values[part].stopAnimation((value) => {
          latest[part] = value;
          left -= 1;
          if (!left) at({ ...latest });
        }),
      );
    },
    connect() {
      const ids = PARTS.map((part) =>
        values[part].addListener(({ value }) => {
          latest[part] = value;
          // Once for the three of them.
          frame ??= requestAnimationFrame(() => {
            frame = null;
            track({ ...latest });
          });
        }),
      );
      return () => {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        PARTS.forEach((part, index) => {
          values[part].stopAnimation();
          values[part].removeListener(ids[index]);
        });
      };
    },
  };
}

export const clock: Clock = {
  now: () => Date.now(),
  after(run, time) {
    const timer = setTimeout(run, time);
    return () => clearTimeout(timer);
  },
  frame(run) {
    const frame = requestAnimationFrame(run);
    return () => cancelAnimationFrame(frame);
  },
};
