import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** What a plot shows: the values by series and place, and the ends of the value axis. */
export interface Frame {
  id: string;
  min: number;
  max: number;
  values: Map<string, Map<string, number | null>>;
  /** The second axis, and which series are on it. */
  end?: { min: number; max: number; keys: ReadonlySet<string> };
  /** Too much to draw many times in a row. */
  isHeavy: boolean;
}

const DURATION = 450;
let isReduced: boolean | null = null;
let asked: Promise<void> | undefined;
/** Whether the phone is set to less motion. Asked once: a chart that starts moving and stops is worse than none. */
const askReduced = () =>
  (asked ??= new Promise<void>((resolve) => {
    const done = (reduced: boolean) => {
      isReduced = reduced;
      resolve();
    };
    try {
      AccessibilityInfo.isReduceMotionEnabled().then(done, () => done(false));
      AccessibilityInfo.addEventListener('reduceMotionChanged', (reduced: boolean) => (isReduced = reduced));
    } catch {
      done(false);
    }
  }));

function mix(from: Frame | null, to: Frame, part: number): Frame {
  if (part >= 1) return to;
  const between = (a: number, b: number) => a + (b - a) * part;
  const [min, max] = from ? [between(from.min, to.min), between(from.max, to.max)] : [to.min, to.max];
  const base = ({ min: low, max: high }: { min: number; max: number }) => Math.max(low, Math.min(0, high));
  const end = to.end && (from?.end ? { ...to.end, min: between(from.end.min, to.end.min), max: between(from.end.max, to.end.max) } : to.end);
  const values = new Map<string, Map<string, number | null>>();
  to.values.forEach((places, series) => {
    const before = from?.values.get(series);
    const now = new Map<string, number | null>();
    places.forEach((value, place) => {
      const old = before ? before.get(place) ?? value : base(to.end?.keys.has(series) ? to.end : to);
      now.set(place, value === null || old === null ? value : between(old, value));
    });
    values.set(series, now);
  });
  return { ...to, min, max, end, values };
}

/** Moves from what is shown to `target` when that changes. */
export function useMotion(target: Frame, isAnimated: boolean): { frame: Frame; isFirst: boolean } {
  const [state, setState] = useState<{ from: Frame | null; to: Frame; part: number }>(() => ({ from: null, to: target, part: isAnimated ? 0 : 1 }));
  let now = state;
  if (state.to.id !== target.id) {
    now = { from: mix(state.from, state.to, state.part), to: target, part: isAnimated && !target.isHeavy && !state.to.isHeavy ? 0 : 1 };
    setState(now);
  }
  const animate = useRef(isAnimated);
  animate.current = isAnimated;
  const { id } = target;
  useEffect(() => {
    let request = 0;
    let isGone = false;
    let start = 0;
    const step = (time: number) => {
      start = start || time;
      const passed = Math.min(1, (time - start) / DURATION);
      const part = 1 - (1 - passed) ** 3;
      setState((old) => (old.to.id === id && old.part < 1 ? { ...old, part: passed >= 1 ? 1 : Math.max(old.part, part) } : old));
      if (passed < 1) request = requestAnimationFrame(step);
    };
    const finish = () => setState((old) => (old.to.id === id && old.part < 1 ? { ...old, part: 1 } : old));
    if (!animate.current || target.isHeavy) finish();
    else
      void askReduced().then(() => {
        if (isGone) return;
        if (isReduced) finish();
        else request = requestAnimationFrame(step);
      });
    return () => {
      isGone = true;
      cancelAnimationFrame(request);
    };
    // Only a new picture moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return { frame: target.isHeavy ? target : mix(now.from, now.to, now.part), isFirst: !now.from && now.part < 1 };
}
