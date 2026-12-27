import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { PixelRatio, Platform, Pressable, ScrollView, Text, TextInput, View, type GestureResponderEvent, type LayoutChangeEvent, type NativeScrollEvent, type NativeTouchEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { G, Path, Rect } from 'react-native-svg';
import { frameOf, pixelsOf, toPng, toSvg, type PngOptions, type SvgOptions } from './drawing';
import { emptyDrawing, eraseAt, fitTo, isEmpty, isSigned, placeOn, SIZE, type Drawing, type Stroke } from './model';
import { growing } from './outline';
import { fontOf, Ink } from './Signature';
import { LABELS, useSignatureTheme, type SignatureLabels, type SignatureMode, type SignatureTheme } from './theme';

export type SignatureTool = 'pen' | 'marker' | 'eraser';
export type SignatureControl = SignatureTool | 'undo' | 'redo' | 'clear' | 'type';

export interface SignaturePadHandle {
  clear(): void;
  undo(): void;
  redo(): void;
  setTool(tool: SignatureTool): void;
  setColor(color: string | undefined): void;
  isEmpty(): boolean;
  getDrawing(): Drawing;
  toSvg(options?: SvgOptions): string;
  /** A `data:` address, or `null` when the pad is empty. Also paints a typed name. */
  toPng(options?: PngOptions): Promise<string | null>;
}

export interface SignaturePadProps {
  /** What is on the pad. Pass what `onChange` gave you, or `null` for an empty pad. */
  value?: Drawing | null;
  /** What is on the pad at first, when you do not pass `value`. */
  defaultValue?: Drawing | null;
  /** After each stroke, not while the finger moves. */
  onChange?: (drawing: Drawing) => void;
  onBegin?: () => void;
  onEnd?: () => void;
  /** Shows a button for it. It can be pressed once there is more than a dot. */
  onDone?: (drawing: Drawing) => void;
  /** Default: `['undo', 'clear']`. `[]` for none. */
  controls?: readonly SignatureControl[];
  /** Colors to choose from. The first one is used at first. */
  colors?: readonly string[];
  /** Default: the first of `colors`, or the ink of the theme. */
  penColor?: string;
  /** The line gets thinner the faster it is drawn. Default: 1.4 to 3.6. */
  penWidth?: number | readonly [thin: number, thick: number];
  markerWidth?: number;
  /** Across. Default: 24. */
  eraserWidth?: number;
  /** Rubs out the whole stroke that is touched. */
  eraseStrokes?: boolean;
  /** Turned a quarter, to sign along the long side of a phone that is held upright. */
  rotated?: boolean;
  /** The line to sign on, and the words under it. */
  guide?: boolean;
  disabled?: boolean;
  /** Under the ink, such as a photo to draw on. It fills the pad. */
  children?: ReactNode;
  /** Of the area to draw on. Default: 200. */
  height?: number;
  mode?: SignatureMode;
  theme?: Partial<SignatureTheme>;
  labels?: Partial<SignatureLabels>;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

const CONTROLS: readonly SignatureControl[] = ['undo', 'clear'];
const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
const BAR = 48;
const isIOS = Platform.OS === 'ios';
const ROOM = 3000;
// A scroller goes both ways on iOS, only up and down on Android.
const MIDDLE = { x: isIOS ? ROOM : 0, y: ROOM };
const round = (value: number) => Math.round(value * 100) / 100;

interface NameFieldProps { [prop: string]: unknown; text: string; getText: () => string; onChangeText: (text: string) => void }

/** The phone keeps what is typed. Writing it back after each letter could lose those that are typed faster than the pad is drawn. */
function NameField({ text, getText, onChangeText, ...rest }: NameFieldProps) {
  const field = useRef<TextInput>(null);
  const written = useRef(text);
  const [round, setRound] = useState(0);
  const latest = useRef(getText);
  latest.current = getText;
  useEffect(() => {
    const wanted = latest.current();
    if (wanted === written.current) return;
    // Changed from outside, for example with "Clear".
    written.current = wanted;
    if (wanted) setRound((last) => last + 1);
    else field.current?.clear();
  }, [text]);
  return (
    <TextInput
      {...rest}
      key={round}
      ref={field}
      defaultValue={written.current}
      onChangeText={(next) => {
        written.current = next;
        onChangeText(next);
      }}
      autoFocus
      maxLength={80}
      autoCapitalize="words"
      autoComplete="name"
      autoCorrect={false}
    />
  );
}

interface Holding { id: string | number; points: number[]; path: () => string; erasing: boolean; from: Drawing }
interface Line { path: string; color?: string; opacity?: number }
interface Picture { options: PngOptions; width: number; height: number; done: (data: string | null) => void }

export const SignaturePad = forwardRef<SignaturePadHandle, SignaturePadProps>(function SignaturePad(props, handle) {
  const { value, defaultValue, controls = CONTROLS, colors, penWidth = [1.4, 3.6], markerWidth = 16, eraserWidth = 24, eraseStrokes, rotated = false, guide = true, disabled = false, children, height = 200, style, accessibilityLabel, testID } = props;
  const look = useSignatureTheme(props.mode, props.theme);
  const words = { ...LABELS, ...props.labels };
  const latest = useRef(props);
  latest.current = props;

  const [drawing, setDrawing] = useState<Drawing>(() => value ?? defaultValue ?? emptyDrawing());
  const now = useRef(drawing);
  const past = useRef<Drawing[]>([]);
  const future = useRef<Drawing[]>([]);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [tool, setTool] = useState<SignatureTool>('pen');
  const [chosen, setColor] = useState<string | undefined>(undefined);
  const [typing, setTyping] = useState(false);
  const color = chosen ?? props.penColor ?? colors?.[0];

  // The pad as the one who signs sees it.
  const size = useMemo(() => (rotated ? { width: area.height, height: area.width } : area), [area, rotated]);

  const show = useCallback((next: Drawing) => {
    now.current = next;
    setDrawing(next);
  }, []);
  const told = useRef<Drawing | null | undefined>(value);
  const tell = useCallback((next: Drawing) => {
    told.current = next;
    show(next);
    latest.current.onChange?.(next);
  }, [show]);
  const change = useCallback((next: Drawing, from = now.current) => {
    if (next === from) return;
    past.current = [...past.current.slice(-99), from];
    future.current = [];
    tell(next);
  }, [tell]);

  const live = useRef<Holding | null>(null);
  const frame = useRef(0);
  const [stroke, setStroke] = useState<Line | null>(null);
  const started = useRef(0);
  const ended = useRef(0);
  const origin = useRef({ x: 0, y: 0 });

  const drop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    live.current = null;
    setStroke(null);
  }, []);
  // Something else was put on the pad from outside.
  useEffect(() => {
    if (value === undefined || value === told.current) return;
    told.current = value;
    past.current = [];
    future.current = [];
    drop();
    setTyping(false);
    show(value ?? emptyDrawing());
  }, [value, drop, show]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const move = useCallback((back: boolean) => {
    if (live.current) return;
    const [from, to] = back ? [past, future] : [future, past];
    const next = from.current[from.current.length - 1];
    if (!next) return;
    from.current = from.current.slice(0, -1);
    to.current = [...to.current, now.current];
    setTyping(!!next.typed);
    tell(next);
  }, [tell]);
  const undo = useCallback(() => move(true), [move]);
  const redo = useCallback(() => move(false), [move]);
  const clear = useCallback(() => {
    drop();
    if (!isEmpty(now.current)) change(emptyDrawing(now.current.width, now.current.height));
  }, [change, drop]);

  const inkNow: Pick<Stroke, 'color' | 'opacity'> = { ...(color ? { color } : null), ...(tool === 'marker' ? { opacity: 0.4 } : null) };
  const redraw = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const held = live.current;
      if (held && !held.erasing) setStroke({ path: held.path(), ...inkNow });
    });
  };

  const at = (touch: NativeTouchEvent) => {
    const [x, y] = [touch.pageX - origin.current.x, touch.pageY - origin.current.y];
    return rotated ? [y, area.width - x] : [x, y];
  };
  const add = (held: Holding, touch: NativeTouchEvent, last = false) => {
    const [x, y] = at(touch);
    if (held.erasing) {
      const { points } = held;
      const [fromX, fromY] = points.length ? points.slice(-2) : [x, y];
      const steps = Math.max(1, Math.ceil(Math.hypot(x - fromX, y - fromY) / (eraserWidth / 4)));
      let next = now.current;
      for (let i = 1; i <= steps; i++) next = eraseAt(next, fromX + ((x - fromX) * i) / steps, fromY + ((y - fromY) * i) / steps, eraserWidth / 2, eraseStrokes);
      held.points = [x, y];
      if (next !== now.current) show(next);
      return;
    }
    const { points } = held;
    const time = Date.now() - started.current;
    const [thin, thick] = tool === 'marker' ? [markerWidth, markerWidth] : typeof penWidth === 'number' ? [penWidth, penWidth] : penWidth;
    if (!points.length) {
      points.push(round(x), round(y), round((thin + thick) / 2), time);
      return;
    }
    const n = points.length - SIZE;
    const far = Math.hypot(x - points[n], y - points[n + 1]);
    if (far < (last ? 0.3 : 1)) return;
    const speed = far / Math.max(4, time - points[n + 3]);
    const wanted = thick - (thick - thin) * Math.min(1, speed / 1.6);
    points.push(round(x), round(y), round(points[n + 2] * 0.7 + wanted * 0.3), time);
  };
  const find = (list: readonly NativeTouchEvent[] | undefined, id: string | number) => list?.find((touch) => touch.identifier === id);

  // A page goes on scrolling below a finger that a view in it has taken: always on iOS, and on Android until JavaScript has
  // answered. Only another scroller keeps it still from the start, so there is an invisible one below the finger, with much
  // room on every side. The ink is not in it.
  const scroller = useRef<ScrollView>(null);
  const offset = useRef(MIDDLE);
  // Only when it is at rest: put back while it moves, it would never say that it has stopped, and give the page the next finger.
  const resting = useRef<number | undefined>(undefined);
  const center = () => {
    if (!live.current) scroller.current?.scrollTo({ ...MIDDLE, animated: false });
  };
  const rest = () => {
    clearTimeout(resting.current);
    resting.current = setTimeout(center, 80);
  };
  useEffect(() => () => clearTimeout(resting.current), []);
  const onScroll = ({ nativeEvent }: { nativeEvent: NativeScrollEvent }) => {
    offset.current = nativeEvent.contentOffset;
    // Android does not say when it has stopped.
    if (!isIOS && !live.current && Math.abs(offset.current.y - ROOM) > 0.5) rest();
  };

  const begin = ({ nativeEvent }: GestureResponderEvent) => {
    if (live.current || !(size.width > 0 && size.height > 0)) return;
    if (now.current.typed) return;
    const erasing = tool === 'eraser';
    // From here on the drawing belongs to a pad of this size.
    const from = now.current;
    if (isEmpty(from)) {
      show(emptyDrawing(size.width, size.height));
      started.current = Date.now();
    } else {
      show(fitTo(from, size.width, size.height));
      if (!started.current) started.current = Date.now() - from.strokes.reduce((most, { points }) => Math.max(most, points[points.length - 1]), 0);
    }
    const { identifier: id, locationX, locationY, pageX, pageY } = nativeEvent;
    // Where the pad is on the page. Right after another stroke it is still there, while the scroller may be on its way back.
    if (Date.now() - ended.current > 400) origin.current = { x: pageX - locationX + offset.current.x, y: pageY - locationY + offset.current.y };
    const points: number[] = [];
    const held: Holding = { id, points, path: growing(points), erasing, from };
    live.current = held;
    add(held, nativeEvent);
    redraw();
    latest.current.onBegin?.();
  };
  const finish = (touch?: NativeTouchEvent) => {
    const held = live.current;
    if (!held) return;
    if (touch) add(held, touch, true);
    const { erasing, points, from } = held;
    const before = now.current;
    drop();
    ended.current = Date.now();
    if (!isIOS) rest();
    if (erasing) {
      // The fitted drawing alone is no change.
      if (before.strokes.length !== from.strokes.length || before.strokes.some((each, i) => each.points.length !== from.strokes[i].points.length)) change(before, from);
      else show(from);
    } else if (points.length) change({ ...before, strokes: [...before.strokes, { points, ...inkNow }] }, from);
    latest.current.onEnd?.();
  };
  const onMove = ({ nativeEvent }: GestureResponderEvent) => {
    const held = live.current;
    const touch = held && find(nativeEvent.touches, held.id);
    if (!held || !touch) return;
    add(held, touch);
    redraw();
  };
  // Another finger that is lifted does not end the stroke.
  const onLift = ({ nativeEvent }: GestureResponderEvent) => {
    const held = live.current;
    if (held && !find(nativeEvent.touches, held.id)) finish(find(nativeEvent.changedTouches, held.id));
  };

  const finishNow = useRef(finish);
  finishNow.current = finish;
  const onLayout = useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    setArea((last) => {
      if (Math.abs(last.width - layout.width) < 0.5 && Math.abs(last.height - layout.height) < 0.5) return last;
      return { width: layout.width, height: layout.height };
    });
  }, []);
  // A stroke does not go on after the pad has got another size.
  useEffect(() => {
    finishNow.current();
    ended.current = 0;
  }, [area, rotated, disabled]);

  const type = (text: string) => {
    const from = now.current;
    const next: Drawing = text ? { ...emptyDrawing(size.width, size.height), typed: { text, ...(color ? { color } : null) } } : emptyDrawing(size.width, size.height);
    // All that is typed at once is one step back.
    if (from.typed && text) tell(next);
    else if (!(isEmpty(from) && !text)) change(next);
  };
  const switchTyping = () => {
    if (typing && now.current.typed) change(emptyDrawing(size.width, size.height));
    setTyping(!typing);
  };

  const pick = useCallback((next: string | undefined) => {
    setColor(next);
    const { typed } = now.current;
    if (typed) change({ ...now.current, typed: { text: typed.text, ...(next ? { color: next } : null) } });
    setTool((last) => (last === 'eraser' ? 'pen' : last));
  }, [change]);

  // A typed name is painted by the phone, which has the fonts, from a copy that is not seen.
  const [picture, setPicture] = useState<Picture | null>(null);
  const svg = useRef<{ toDataURL(done: (data: string) => void, options?: object): void } | null>(null);
  const waiting = useRef<Picture | null>(null);
  useEffect(() => {
    if (!picture) return undefined;
    waiting.current = picture;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        if (!svg.current) return;
        // iOS takes the size of the view, times the pixels for each point. On Android that is not exact, but it can be told.
        svg.current.toDataURL((data) => {
          if (waiting.current !== picture) return;
          waiting.current = null;
          picture.done(data ? `data:image/png;base64,${data.replace(/\s/g, '')}` : null);
          setPicture(null);
        }, isIOS ? undefined : { width: picture.width, height: picture.height });
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [picture]);
  useEffect(() => () => waiting.current?.done(null), []);

  useImperativeHandle(handle, () => ({
    clear, undo, redo, setTool, setColor: pick,
    isEmpty: () => isEmpty(now.current),
    getDrawing: () => now.current,
    toSvg: (options) => toSvg(now.current, options),
    toPng: async (options = {}) => {
      if (!now.current.typed?.text.trim()) return toPng(now.current, options);
      const { width, height } = pixelsOf(frameOf(now.current), options);
      waiting.current?.done(null);
      return new Promise((done) => setPicture({ options, width, height, done }));
    },
  }), [clear, pick, redo, undo]);

  const touches = {
    testID: testID ? `${testID}-surface` : undefined,
    onStartShouldSetResponder: () => canDraw,
    onResponderTerminationRequest: () => false,
    // Keeps what is around the pad on Android from taking the finger, such as pages to swipe sideways.
    onResponderGrant: () => true,
    // A scroller that still moves is asked first, but the touches come here all the same.
    onTouchStart: (event: GestureResponderEvent) => {
      if (canDraw) begin(event);
    },
    onTouchMove: onMove,
    onTouchEnd: onLift,
    onTouchCancel: () => finish(),
  };

  const place = placeOn(drawing, size.width, size.height);
  const turn = rotated ? `matrix(0 1 -1 0 ${area.width} 0)` : undefined;
  const ready = area.width > 0 && area.height > 0;
  const blank = isEmpty(drawing) && !stroke;
  const canDraw = !disabled && !typing;
  const lineAt = size.height * 0.74;
  // As wide as the pad is long, turned around its middle.
  const turned = rotated ? { position: 'absolute', width: size.width, height: size.height, left: (area.width - size.width) / 2, top: (area.height - size.height) / 2, transform: [{ rotate: '90deg' }] } : FILL;
  const actions = [
    ...(past.current.length ? [{ name: 'undo', label: words.undo }] : []),
    ...(isEmpty(drawing) ? [] : [{ name: 'clear', label: words.clear }]),
  ];
  const state = drawing.typed?.text.trim() ? words.typed.replace('{name}', () => drawing.typed!.text.trim()) : isEmpty(drawing) ? words.empty : words.signed;

  const button = (key: string, label: string, onPress: () => void, { off = false, on, strong = false }: { off?: boolean; on?: boolean; strong?: boolean } = {}) => (
    <Pressable
      key={key}
      onPress={onPress}
      disabled={off || disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: off || disabled, ...(on === undefined ? null : { selected: on }) }}
      style={({ pressed }: { pressed: boolean }) => ({
        minHeight: 36, minWidth: 44, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
        backgroundColor: strong ? look.accent : 'transparent', borderWidth: 1, borderColor: on ? look.accent : 'transparent',
        opacity: off || disabled ? 0.4 : pressed ? 0.6 : 1,
      })}
      hitSlop={{ top: 4, bottom: 4 }}
    >
      <Text maxFontSizeMultiplier={1.6} style={{ fontSize: 15, fontWeight: '600', fontFamily: look.fontFamily, color: strong ? look.accentText : on ? look.accent : look.text }}>{label}</Text>
    </Pressable>
  );
  const items = controls.filter((name) => !(rotated && name === 'type')).map((name) => {
    if (name === 'undo') return button(name, words.undo, undo, { off: !past.current.length });
    if (name === 'redo') return button(name, words.redo, redo, { off: !future.current.length });
    if (name === 'clear') return button(name, words.clear, clear, { off: isEmpty(drawing) });
    if (name === 'type') return button(name, typing ? words.draw : words.type, switchTyping);
    return button(name, words[name], () => setTool(name), { on: tool === name && !typing, off: typing });
  });
  const swatches = (colors ?? []).map((each, i) => (
    <Pressable
      key={i}
      onPress={() => pick(each)}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={words.color.replace('{number}', String(i + 1))}
      accessibilityState={{ checked: color === each, disabled }}
      hitSlop={4}
      style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: color === each ? look.accent : 'transparent', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1 }}
    >
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: each, borderWidth: 1, borderColor: look.border }} />
    </Pressable>
  ));
  const hasBar = items.length > 0 || swatches.length > 0 || !!props.onDone;
  const bar = (
    <View style={{ flexDirection: 'row', flexWrap: rotated ? 'nowrap' : 'wrap', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 6, minHeight: BAR }}>
      {swatches}
      {items}
      <View style={{ flexGrow: 1 }} />
      {props.onDone ? button('done', words.done, () => latest.current.onDone?.(now.current), { strong: true, off: !isSigned(drawing) }) : null}
    </View>
  );

  return (
    <View testID={testID} style={[{ borderWidth: 1, borderColor: look.border, borderRadius: look.radius, backgroundColor: look.background, overflow: 'hidden' }, rotated && { flexDirection: 'row-reverse', direction: 'ltr' }, style]}>
      <View onLayout={onLayout} style={rotated ? { flex: 1, minHeight: height } : { height, flexGrow: 1 }}>
        {children ? <View pointerEvents="none" style={turned}>{children}</View> : null}
        {ready && guide ? (
          <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={turned}>
            <View style={{ position: 'absolute', left: '8%', right: '8%', top: lineAt, height: 1, backgroundColor: look.border }} />
            <Text numberOfLines={1} maxFontSizeMultiplier={1.6} style={{ position: 'absolute', left: '8%', right: '8%', top: lineAt + 6, textAlign: 'center', fontSize: 13, fontFamily: look.fontFamily, color: look.mutedText, opacity: blank ? 1 : 0 }}>{words.hint}</Text>
          </View>
        ) : null}
        {ready ? (
          <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={FILL}>
            <Svg width={area.width} height={area.height}>
              <G transform={turn}>
                <G transform={`translate(${place.x} ${place.y}) scale(${place.scale})`}>
                  <Ink drawing={drawing} ink={look.ink} font={fontOf(look)} />
                </G>
                {stroke ? <Path d={stroke.path} fill={stroke.color ?? look.ink} fillOpacity={stroke.opacity ?? 1} /> : null}
              </G>
            </Svg>
          </View>
        ) : null}
        <View
          {...(isIOS ? null : touches)}
          style={FILL}
          accessible
          accessibilityRole="image"
          accessibilityLabel={accessibilityLabel ?? words.pad}
          accessibilityValue={{ text: state }}
          accessibilityState={{ disabled }}
          accessibilityActions={disabled ? [] : actions}
          onAccessibilityAction={({ nativeEvent }) => (nativeEvent.actionName === 'undo' ? undo() : clear())}
        >
          {ready ? (
            <ScrollView
              // The offset it starts with is only used once.
              key={`${area.width} ${area.height}`}
              ref={scroller}
              style={[FILL, { direction: 'ltr' }]}
              contentContainerStyle={{ width: area.width + 2 * MIDDLE.x, height: area.height + 2 * ROOM }}
              contentOffset={MIDDLE}
              onLayout={() => {
                offset.current = MIDDLE;
              }}
              onScroll={onScroll}
              scrollEventThrottle={1}
              onScrollEndDrag={rest}
              onMomentumScrollBegin={() => clearTimeout(resting.current)}
              onMomentumScrollEnd={rest}
              scrollEnabled={canDraw}
              decelerationRate={0}
              keyboardShouldPersistTaps="always"
              contentInsetAdjustmentBehavior="never"
              scrollsToTop={false}
              nestedScrollEnabled
              overScrollMode="never"
              pointerEvents={isIOS ? 'auto' : 'box-only'}
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}
            >
              {isIOS ? <View {...touches} style={{ flex: 1 }} /> : null}
            </ScrollView>
          ) : null}
        </View>
      </View>
      {typing && !rotated ? (
        <NameField
          testID={testID ? `${testID}-name` : undefined}
          text={drawing.typed?.text ?? ''}
          getText={() => now.current.typed?.text ?? ''}
          onChangeText={type}
          editable={!disabled}
          accessibilityLabel={words.typeHint}
          placeholder={words.typeHint}
          placeholderTextColor={look.mutedText}
          style={{ minHeight: 44, paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: 1, borderColor: look.border, fontSize: 16, fontFamily: look.fontFamily, color: look.text }}
        />
      ) : null}
      {hasBar && !rotated ? <View style={{ borderTopWidth: 1, borderColor: look.border }}>{bar}</View> : null}
      {hasBar && rotated ? (
        <View style={{ width: BAR, borderRightWidth: 1, borderColor: look.border }}>
          {ready ? <View style={{ position: 'absolute', width: area.height, height: BAR, left: (BAR - area.height) / 2, top: (area.height - BAR) / 2, transform: [{ rotate: '90deg' }] }}>{bar}</View> : null}
        </View>
      ) : null}
      {picture && drawing.typed ? (
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: 'absolute', left: 0, top: 0, opacity: 0 }}>
          <Svg ref={svg} width={picture.width / PixelRatio.get()} height={picture.height / PixelRatio.get()} viewBox={`0 0 ${drawing.width} ${drawing.height}`}>
            {picture.options.background ? <Rect width={drawing.width} height={drawing.height} fill={picture.options.background} /> : null}
            <Ink drawing={drawing} ink={picture.options.ink ?? '#000000'} font={fontOf(look)} />
          </Svg>
        </View>
      ) : null}
    </View>
  );
});
