import { useEffect, useRef, useState } from 'react';
import { Animated, I18nManager, Image, PanResponder, PixelRatio, Platform, View } from 'react-native';
import { Waiting } from './PdfView';
import { WHOLE, detail, fitted, held, zoomed, type Place, type Size } from './zoom';

interface TouchEvent {
  nativeEvent: { touches: Array<{ pageX: number; pageY: number }>; timestamp: number };
}
interface Move {
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  numberActiveTouches: number;
}
export interface PictureProps {
  uri: string;
  /** `null` when the file does not say. The phone is asked then. */
  natural: Size | null;
  name?: string;
  background: string;
  maxZoom: number;
  onTap?: () => void;
  onError: () => void;
}
/** A picture: two fingers or a double tap zoom, one finger moves it. */
export function Picture({ uri, natural, name, background, maxZoom, onTap, onError }: PictureProps) {
  const [size, setSize] = useState<Size | null>(natural);
  /** It is drawn once to see how large it is. */
  const [isMeasured, setMeasured] = useState(false);
  const [isDrawn, setDrawn] = useState(false);
  const [settled, setSettled] = useState(1);
  const [view, setView] = useState<Size | null>(null);
  const latest = useRef({ onTap, onError });
  latest.current = { onTap, onError };
  const box = useRef<any>(null);
  const place = useRef<Place>(WHOLE);
  const shown = useRef({ picture: { width: 0, height: 0 }, view: { width: 1, height: 1 }, x: 0, y: 0, most: maxZoom });
  const measure = useRef<() => void>(() => {});
  const values = useRef({ zoom: new Animated.Value(1), x: new Animated.Value(0), y: new Animated.Value(0) }).current;

  useEffect(() => {
    if (natural) return undefined;
    let isOver = false;
    // On Android this fails for every picture that is not on a server.
    const draw = () => !isOver && setMeasured(true);
    Image.getSize(uri, (width, height) => !isOver && (width > 0 && height > 0 ? setSize({ width, height }) : draw()), draw);
    return () => { isOver = true; };
  }, [uri, natural]);

  const pan = useRef<{ panHandlers: Record<string, any> }>(null as never);
  if (!pan.current) {
    const put = (next: Place, isSmooth = false) => {
      place.current = held(next, shown.current.picture, shown.current.view);
      for (const key of ['zoom', 'x', 'y'] as const) {
        values[key].stopAnimation();
        if (isSmooth) Animated.timing(values[key], { toValue: place.current[key], duration: 220, useNativeDriver: false }).start();
        else values[key].setValue(place.current[key]);
      }
    };
    const point = ({ pageX, pageY }: { pageX: number; pageY: number }) => ({ x: pageX - shown.current.x - shown.current.view.width / 2, y: pageY - shown.current.y - shown.current.view.height / 2 });
    let fingers: { apart: number; x: number; y: number } | null = null;
    let last = { x: 0, y: 0 };
    let hadTwo = false;
    let tap: { x: number; y: number; time: number } | null = null;
    let timer: number | undefined;
    // The answer comes later, sometimes while fingers move already: what is known about them moves along.
    measure.current = () => box.current?.measureInWindow?.((x: number, y: number) => {
      const [byX, byY] = [shown.current.x - x, shown.current.y - y];
      if (!Number.isFinite(byX + byY)) return;
      Object.assign(shown.current, { x, y });
      last = { x: last.x + byX, y: last.y + byY };
      if (fingers) fingers = { ...fingers, x: fingers.x + byX, y: fingers.y + byY };
    });
    pan.current = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => place.current.zoom === 1,
      onPanResponderGrant: (event: TouchEvent) => {
        // The view may have moved since it was laid out.
        measure.current();
        fingers = null;
        hadTwo = false;
        last = point(event.nativeEvent.touches[0]);
      },
      onPanResponderMove: ({ nativeEvent: { touches } }: TouchEvent) => {
        if (touches.length >= 2) {
          const [a, b] = [point(touches[0]), point(touches[1])];
          const next = { apart: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          if (fingers) put(zoomed(place.current, place.current.zoom * (next.apart / fingers.apart), fingers, next, shown.current.most));
          fingers = next;
          hadTwo = true;
          return;
        }
        if (!touches.length) return;
        const now = point(touches[0]);
        // The finger that stays after a pinch goes on from where it is.
        if (!fingers) put({ ...place.current, x: place.current.x + now.x - last.x, y: place.current.y + now.y - last.y });
        fingers = null;
        last = now;
      },
      onPanResponderRelease: ({ nativeEvent: { timestamp } }: TouchEvent, { dx, dy, vx, vy }: Move) => {
        if (hadTwo) {
          setSettled(place.current.zoom);
          return;
        }
        if (Math.hypot(dx, dy) > 10) {
          // Rolls out after a quick push.
          if (Math.hypot(vx, vy) > 0.2) put({ ...place.current, x: place.current.x + vx * 160, y: place.current.y + vy * 160 }, true);
          return;
        }
        if (tap && timestamp - tap.time < 300 && Math.hypot(last.x - tap.x, last.y - tap.y) < 40) {
          tap = null;
          clearTimeout(timer);
          put(place.current.zoom > 1.1 ? WHOLE : zoomed(place.current, Math.min(2.5, shown.current.most), last), true);
          setSettled(place.current.zoom);
          return;
        }
        tap = { ...last, time: timestamp };
        timer = setTimeout(() => latest.current.onTap?.(), 300);
      },
    });
  }

  const fit = size && view ? fitted(size, view) : null;
  if (fit && view) {
    // Small pictures can be enlarged until their dots are large enough to count.
    Object.assign(shown.current, { picture: fit, view, most: Math.max(maxZoom, (size!.width / fit.width) * 2) });
  }
  // The phone was turned.
  useEffect(() => {
    place.current = WHOLE;
    setSettled(1);
    values.zoom.setValue(1);
    values.x.setValue(0);
    values.y.setValue(0);
  }, [view?.width, view?.height, values]);

  // The whole picture is decoded for the size of the screen. A sharper one goes on top once it is enlarged.
  const more = size && fit ? detail(size, fit, settled, PixelRatio.get(), Platform.OS === 'android') : 1;
  return (
    <View
      ref={box}
      accessible
      accessibilityRole="image"
      accessibilityLabel={name}
      collapsable={false}
      onLayout={({ nativeEvent: { layout } }: { nativeEvent: { layout: Size } }) => {
        measure.current();
        setView((now) => (now?.width === layout.width && now.height === layout.height ? now : { width: layout.width, height: layout.height }));
      }}
      style={{ flex: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: background }}
      {...pan.current.panHandlers}
    >
      {fit ? (
        <Animated.View style={{ transform: [{ translateX: values.x }, { translateY: values.y }, { scale: values.zoom }], ...(I18nManager.isRTL ? { direction: 'ltr' } : {}) }}>
          <Image
            source={{ uri }}
            onLoad={() => setDrawn(true)}
            onError={() => latest.current.onError()}
            resizeMode="contain"
            resizeMethod="resize"
            // Android fades every picture in otherwise.
            fadeDuration={0}
            style={{ width: fit.width, height: fit.height }}
          />
          {more > 1 ? (
            <Image
              key={more}
              source={{ uri }}
              resizeMode="contain"
              resizeMethod="resize"
              fadeDuration={0}
              style={{ position: 'absolute', width: fit.width * more, height: fit.height * more, left: (fit.width * (1 - more)) / 2, top: (fit.height * (1 - more)) / 2, transform: [{ scale: 1 / more }] }}
            />
          ) : null}
        </Animated.View>
      ) : null}
      {isMeasured && !size ? (
        <Image
          source={{ uri }}
          onLoad={({ nativeEvent: { source } }: { nativeEvent: { source?: Size } }) => (source?.width && source.height ? setSize({ width: source.width, height: source.height }) : latest.current.onError())}
          onError={() => latest.current.onError()}
          resizeMethod="resize"
          fadeDuration={0}
          style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0 }}
        />
      ) : null}
      {isDrawn ? null : <Waiting />}
    </View>
  );
}
