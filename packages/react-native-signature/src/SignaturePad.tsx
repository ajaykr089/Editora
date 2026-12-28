import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { Image, PixelRatio, Platform, Pressable, Text, TextInput, View, type GestureResponderEvent, type LayoutChangeEvent, type NativeTouchEvent, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, ForeignObject, Image as SvgImage, Path, Rect } from 'react-native-svg';
import { frameOf, pixelsOf, toPng, toSvg, type PngOptions, type SvgOptions } from './drawing';
import { emptyDrawing, eraseAt, fitTo, isEmpty, isSigned, placeOn, SIZE, type Box, type Drawing, type Stroke } from './model';
import { lineDrawn, lineTaken } from './back';
import { Icon, type IconName } from './icons';
import { growing } from './outline';
import { fontOf, Ink } from './Signature';
import { Surface } from './Surface';
import { LABELS, useMode, useSignatureTheme, type SignatureLabels, type SignatureMode, type SignatureTheme } from './theme';

export type SignatureTool = 'pen' | 'marker' | 'eraser';
export type SignatureControl = SignatureTool | 'undo' | 'redo' | 'clear' | 'type';

/** A file, a web address or a `data:` address, or a picture of the app from `require`. */
export type SignaturePhoto = { uri: string; headers?: Record<string, string> } | number;

export interface SignaturePadHandle {
  clear(): void;
  undo(): void;
  redo(): void;
  setTool(tool: SignatureTool): void;
  setColor(color: string | undefined): void;
  isEmpty(): boolean;
  getDrawing(): Drawing;
  toSvg(options?: SvgOptions): string;
  /** A `data:` address, or `null` when nothing was drawn. Also paints a typed name, and the `photo` below the ink. */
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
  /** Shows a button for it, for a pad on a screen of its own. */
  onCancel?: () => void;
  /** Default: `['undo', 'clear']`. `[]` for none. */
  controls?: readonly SignatureControl[];
  /** Colors to choose from. The first one is used at first. */
  colors?: readonly string[];
  /** Default: the first of `colors`, or the ink of the theme. */
  penColor?: string;
  /** The line gets thinner the faster it is drawn, or follows the pressure where the phone tells it, as with an Apple Pencil. Default: 1.4 to 3.6. */
  penWidth?: number | readonly [thin: number, thick: number];
  markerWidth?: number;
  /** Across. Default: 24. */
  eraserWidth?: number;
  /** Rubs out the whole stroke that is touched. */
  eraseStrokes?: boolean;
  /** Turned a quarter, to sign along the long side of a phone that is held upright. While a name is typed it is upright. */
  rotated?: boolean;
  /** The line to sign on, and the words under it. */
  guide?: boolean;
  disabled?: boolean;
  /** A photo to draw on. The pad takes its shape, no higher than `height` if you give one, and `toPng()` of the pad has it in the picture. */
  photo?: SignaturePhoto;
  /** Under the ink. It fills the pad, and is not in the export. */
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
const BAR = 52;
const PHOTO_FAILED = 'The photo could not be loaded.';
const LARGE = 1000000;
// Where a swipe can mean "back" on Android, at most.
const EDGE = 48;
const isIOS = Platform.OS === 'ios';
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

interface Holding { id: string | number; points: number[]; path: () => string; erasing: boolean; from: Drawing; pressed: boolean; edge: boolean }
interface Line { path: string; color?: string; opacity?: number }
interface Painter { toDataURL(done: (data: string) => void, options?: object): void }
interface Picture { drawing: Drawing; frame: Box; photo?: SignaturePhoto; options: PngOptions; width: number; height: number; done: (data: string | null) => void; failed: (error: Error) => void }

export const SignaturePad = forwardRef<SignaturePadHandle, SignaturePadProps>(function SignaturePad(props, handle) {
  const { value, defaultValue, controls = CONTROLS, colors, penWidth = [1.4, 3.6], markerWidth = 16, eraserWidth = 24, eraseStrokes, photo, guide = !photo, disabled = false, children, height = 200, style, accessibilityLabel, testID } = props;
  const look = useSignatureTheme(props.mode, props.theme);
  const keyboardAppearance = useMode(props.mode);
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
  const canType = controls.includes('type');
  const [typing, setTyping] = useState(() => canType && !!drawing.typed);
  // The keyboard is upright, so the pad is too while someone types.
  const rotated = !!props.rotated && !typing && !photo;
  const [rubber, setRubber] = useState<{ x: number; y: number } | null>(null);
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
    setRubber(null);
  }, []);
  // Something else was put on the pad from outside.
  useEffect(() => {
    if (value === undefined || value === told.current) return;
    told.current = value;
    past.current = [];
    future.current = [];
    drop();
    setTyping(canType && !!value?.typed);
    show(value ?? emptyDrawing());
  }, [value, canType, drop, show]);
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
      if (!held) return;
      if (held.erasing) setRubber({ x: held.points[0], y: held.points[1] });
      else setStroke({ path: held.path(), ...inkNow });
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
    // Pressure is told as a part of the most there is; writing is about a quarter of that.
    const force = touch.force ?? 0;
    if (force > 0) held.pressed = true;
    const wanted = thin + (thick - thin) * (held.pressed ? Math.min(1, Math.sqrt(force) * 1.3) : 1 - Math.min(1, speed / 1.6));
    points.push(round(x), round(y), round(points[n + 2] * 0.7 + wanted * 0.3), time);
  };
  const find = (list: readonly NativeTouchEvent[] | undefined, id: string | number) => list?.find((touch) => touch.identifier === id);

  const offset = useRef({ x: 0, y: 0 });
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
    const held: Holding = { id, points, path: growing(points), erasing, from, pressed: false, edge: pageX < EDGE || pageX > screen - EDGE };
    live.current = held;
    add(held, nativeEvent);
    redraw();
    latest.current.onBegin?.();
  };
  const finish = (touch?: NativeTouchEvent, lost = false) => {
    const held = live.current;
    if (!held) return;
    if (touch) add(held, touch, true);
    const { erasing, points, from } = held;
    const before = now.current;
    drop();
    ended.current = Date.now();
    if (lost) show(from);
    else if (erasing) {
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
    if (!held || find(nativeEvent.touches, held.id)) return;
    finish(find(nativeEvent.changedTouches, held.id));
    lineDrawn();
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
    if (live.current) return;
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
  const svg = useRef<Painter | null>(null);
  const waiting = useRef<Picture | null>(null);
  // The photo has to be there before the picture is taken.
  const [loaded, setLoaded] = useState<Picture | null>(null);
  useEffect(() => {
    if (!picture) return undefined;
    waiting.current = picture;
    if (!picture.photo || loaded === picture) return undefined;
    const late = setTimeout(() => {
      if (waiting.current !== picture) return;
      waiting.current = null;
      picture.failed(new Error(PHOTO_FAILED));
      setPicture(null);
    }, 15000);
    return () => clearTimeout(late);
  }, [picture, loaded]);
  useEffect(() => {
    if (!picture || (picture.photo && loaded !== picture)) return undefined;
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
  }, [picture, loaded]);
  useEffect(() => () => waiting.current?.done(null), []);

  useImperativeHandle(handle, () => ({
    clear, undo, redo, setTool, setColor: pick,
    isEmpty: () => isEmpty(now.current),
    getDrawing: () => now.current,
    toSvg: (options) => toSvg(now.current, options),
    toPng: async (options = {}) => {
      const taken = now.current;
      const under = latest.current.photo;
      if (isEmpty(taken)) return null;
      // A photo is kept whole.
      const frame = frameOf(taken, under ? {} : options);
      const { width, height } = pixelsOf(frame, options);
      // The phone paints a large picture much faster than JavaScript does.
      if (!under && !taken.typed?.text.trim() && width * height <= LARGE) return toPng(taken, options);
      waiting.current?.done(null);
      return new Promise((done, failed) => setPicture({ drawing: taken, frame, photo: under, options, width, height, done, failed }));
    },
  }), [clear, pick, redo, undo]);

  const [ratio, setRatio] = useState(0);
  const [broken, setBroken] = useState(false);
  const [room, setRoom] = useState(0);
  const source = typeof photo === 'object' ? photo.uri : photo;
  useEffect(() => {
    setBroken(false);
    setRatio(0);
  }, [source]);
  const tall = ratio && room ? Math.min(room / ratio, props.height ?? Infinity) : 0;
  const shape = rotated ? { flex: 1, minHeight: height } : tall ? { width: tall * ratio, height: tall, alignSelf: 'center' } : { height, flexGrow: 1 };

  const place = placeOn(drawing, size.width, size.height);
  // Never `undefined`: on iOS the SVG then keeps the turn it had.
  const turn = rotated ? `matrix(0 1 -1 0 ${area.width} 0)` : 'matrix(1 0 0 1 0 0)';
  const ready = area.width > 0 && area.height > 0;
  const blank = isEmpty(drawing) && !stroke;
  const canDraw = !disabled && !typing && !(photo && !ratio);
  const lineAt = size.height * 0.74;
  // As wide as the pad is long, turned around its middle.
  const turned = rotated ? { position: 'absolute', width: size.width, height: size.height, left: (area.width - size.width) / 2, top: (area.height - size.height) / 2, transform: [{ rotate: '90deg' }] } : FILL;
  const actions = [
    ...(past.current.length ? [{ name: 'undo', label: words.undo }] : []),
    ...(isEmpty(drawing) ? [] : [{ name: 'clear', label: words.clear }]),
  ];
  const state = drawing.typed?.text.trim() ? words.typed.replace('{name}', () => drawing.typed!.text.trim()) : isEmpty(drawing) ? words.empty : words.signed;

  const { fontScale = 1, width: screen } = useWindowDimensions();
  // While the keyboard is open a page that scrolls keeps the first tap to itself, to close it, also from a pad in a Modal.
  // The touches still come here, so a button need not be tapped twice.
  const tap = useRef<{ x: number; y: number } | null>(null);
  const heard = useRef(false);
  const once = (run: () => void) => ({
    onPress: run,
    onPressIn: () => {
      heard.current = true;
    },
    onTouchStart: ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => {
      tap.current = { x: pageX, y: pageY };
    },
    onTouchEnd: ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => {
      const missed = !heard.current && tap.current && Math.hypot(pageX - tap.current.x, pageY - tap.current.y) < 10;
      heard.current = false;
      tap.current = null;
      if (missed) run();
    },
    onTouchCancel: () => {
      heard.current = false;
      tap.current = null;
    },
  });
  const button = (key: string, label: string, onPress: () => void, { off = false, on, strong = false, icon }: { off?: boolean; on?: boolean; strong?: boolean; icon?: IconName } = {}) => {
    const color = strong ? look.accentText : on ? look.accent : look.text;
    return (
      <Pressable
        key={key}
        {...(off || disabled ? null : once(onPress))}
        disabled={off || disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: off || disabled, ...(on === undefined ? null : { selected: on }) }}
        style={({ pressed }: { pressed: boolean }) => ({ minHeight: 44, minWidth: 44, justifyContent: 'center', opacity: off || disabled ? 0.4 : pressed ? 0.6 : 1 })}
      >
        <View style={{ minHeight: 36, minWidth: 40, paddingHorizontal: icon ? 6 : strong ? 16 : 10, borderRadius: Math.min(10, look.radius), alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: strong ? look.accent : 'transparent' }}>
          {on ? <View style={[FILL, { backgroundColor: look.accent, opacity: 0.14 }]} /> : null}
          {icon ? <Icon name={icon} color={color} size={Math.round(22 * Math.max(1, Math.min(1.6, fontScale)))} /> : <Text maxFontSizeMultiplier={1.6} style={{ fontSize: 15, fontWeight: '600', fontFamily: look.fontFamily, color }}>{label}</Text>}
        </View>
      </Pressable>
    );
  };
  const items = controls.map((name) => {
    if (name === 'undo') return button(name, words.undo, undo, { off: !past.current.length, icon: 'undo' });
    if (name === 'redo') return button(name, words.redo, redo, { off: !future.current.length, icon: 'redo' });
    // Beside tools, colors or "Cancel" there is no room for a word.
    if (name === 'clear') return button(name, words.clear, clear, { off: isEmpty(drawing), icon: props.onCancel || colors?.length || controls.some((each) => each === 'pen' || each === 'marker' || each === 'eraser') ? 'clear' : undefined });
    if (name === 'type') return button(name, typing ? words.draw : words.type, switchTyping);
    return button(name, words[name], () => setTool(name), { on: tool === name && !typing, off: typing, icon: name });
  });
  const swatches = (colors ?? []).map((each, i) => (
    <Pressable
      key={i}
      {...(disabled ? null : once(() => pick(each)))}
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
  const hasBar = items.length > 0 || swatches.length > 0 || !!props.onDone || !!props.onCancel;
  const bar = (
    <View style={{ flexDirection: 'row', flexWrap: rotated ? 'nowrap' : 'wrap', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, minHeight: BAR }}>
      {props.onCancel ? button('cancel', words.cancel, () => latest.current.onCancel?.()) : null}
      {swatches}
      {items}
      {props.onDone ? <View style={{ marginStart: 'auto' }}>{button('done', words.done, () => latest.current.onDone?.(now.current), { strong: true, off: !isSigned(drawing) })}</View> : null}
    </View>
  );

  return (
    <View
      testID={testID}
      onLayout={photo ? ({ nativeEvent: { layout } }) => setRoom(layout.width - 2) : undefined}
      style={[{ borderWidth: 1, borderColor: look.border, borderRadius: look.radius, backgroundColor: look.background, overflow: 'hidden' }, rotated && { flexDirection: 'row-reverse', direction: 'ltr' }, style]}
    >
      <View onLayout={onLayout} style={shape}>
        {photo ? (
          <Image
            source={photo}
            resizeMode="contain"
            resizeMethod="resize"
            onLoad={({ nativeEvent: { source: { width, height } } }) => width > 0 && height > 0 && setRatio(width / height)}
            onError={() => setBroken(true)}
            style={{ position: 'absolute', width: '100%', height: '100%' }}
          />
        ) : null}
        {broken ? <Text accessibilityRole="alert" maxFontSizeMultiplier={1.6} style={{ margin: 16, textAlign: 'center', fontSize: 15, fontFamily: look.fontFamily, color: look.mutedText }}>{words.photoFailed}</Text> : null}
        {children ? <View pointerEvents="none" style={turned}>{children}</View> : null}
        {ready && guide ? (
          <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={turned}>
            <View style={{ position: 'absolute', left: '8%', right: '8%', top: lineAt, height: 1, backgroundColor: look.border }} />
            <Text maxFontSizeMultiplier={1} style={{ position: 'absolute', left: '8%', top: lineAt - 25, fontSize: 18, fontFamily: look.fontFamily, color: look.mutedText, opacity: blank ? 1 : drawing.typed ? 0 : 0.5 }}>×</Text>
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
                {rubber ? <Circle cx={rubber.x} cy={rubber.y} r={eraserWidth / 2} fill={look.background} fillOpacity={0.5} stroke={look.mutedText} strokeWidth={1.5} /> : null}
              </G>
            </Svg>
          </View>
        ) : null}
        <View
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
            <Surface
              width={area.width}
              height={area.height}
              on={canDraw}
              busy={() => !!live.current}
              offset={offset}
              testID={testID ? `${testID}-surface` : undefined}
              onTouchStart={(event) => {
                if (canDraw) begin(event);
              }}
              onTouchMove={onMove}
              onTouchEnd={onLift}
              // What was drawn is kept when the system takes the finger.
              onTouchCancel={() => {
                // Except the little that a swipe from the edge leaves behind.
                const stray = !isIOS && !!live.current?.edge;
                if (stray) lineTaken();
                finish(undefined, stray);
              }}
            />
          ) : null}
        </View>
      </View>
      {typing ? (
        <NameField
          keyboardAppearance={keyboardAppearance}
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
      {/* A photo is only loaded on Android when it is drawn, and what cannot be seen at all is not. */}
      {picture ? (
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, overflow: 'hidden', opacity: 0.01 }}>
          <Svg ref={svg} style={{ position: 'absolute', left: 0, top: 0 }} width={picture.width / PixelRatio.get()} height={picture.height / PixelRatio.get()} viewBox={`${picture.frame.x} ${picture.frame.y} ${picture.frame.width} ${picture.frame.height}`}>
            {picture.options.background ? <Rect x={picture.frame.x} y={picture.frame.y} width={picture.frame.width} height={picture.frame.height} fill={picture.options.background} /> : null}
            {/* The pad has its shape. What the photo itself says can be from before it was turned upright. */}
            {picture.photo && isIOS ? <SvgImage href={picture.photo} width={picture.drawing.width} height={picture.drawing.height} preserveAspectRatio="none" onLoad={() => setLoaded(picture)} /> : null}
            {/* The SVG would load all of it on Android, too much for its memory. An image is only read as large as it is shown. */}
            {picture.photo && !isIOS ? (
              <G transform={`scale(${(picture.drawing.width * PixelRatio.get()) / picture.width})`}>
                <ForeignObject x={0} y={0} width={picture.width / PixelRatio.get()} height={picture.height / PixelRatio.get()}>
                  <Image
                    source={picture.photo}
                    resizeMethod="resize"
                    resizeMode="stretch"
                    fadeDuration={0}
                    onLoad={() => setLoaded(picture)}
                    onError={() => {
                      if (waiting.current !== picture) return;
                      waiting.current = null;
                      picture.failed(new Error(PHOTO_FAILED));
                      setPicture(null);
                    }}
                    style={{ width: picture.width / PixelRatio.get(), height: picture.height / PixelRatio.get() }}
                  />
                </ForeignObject>
              </G>
            ) : null}
            <Ink drawing={picture.drawing} ink={picture.options.ink ?? '#000000'} font={fontOf(look)} />
          </Svg>
        </View>
      ) : null}
    </View>
  );
});
