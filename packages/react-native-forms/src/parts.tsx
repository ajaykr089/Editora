import { useEffect, useRef, useState, type ReactNode } from 'react';
import { I18nManager, Image, Keyboard, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import type { FormContext } from './context';
import type { Look } from './theme';
import type { FieldState } from './types';

export interface Part { state: FieldState; form: FormContext }

export const nameOf = ({ field }: FieldState) => field.label || ('description' in field ? field.description : '') || field.name;
/** The name as it is read aloud. */
export const spoken = (state: FieldState, { labels }: FormContext, ...more: Array<string | null | undefined | false>) => [nameOf(state), state.required && labels.mustAnswer, ...more].filter(Boolean).join(', ');

/** An iPhone keeps text at the left in an app that reads from the right, unless it is asked for "left", which it mirrors. */
const atStart = I18nManager.isRTL && Platform.OS === 'ios' ? { textAlign: 'left' } : undefined;
export const bold = (look: Look, more?: object) => [{ color: look.colors.text, fontSize: look.fontSize }, look.bold, atStart, more];
export const words = (look: Look, more?: object) => [{ color: look.colors.text, fontSize: look.fontSize }, look.font, atStart, more];
export const small = (look: Look, more?: object) => [{ color: look.colors.mutedText, fontSize: look.fontSize - 2 }, look.font, atStart, more];

/** The box around everything that can be filled in or chosen. */
export const box = (look: Look, { on, error, off }: { on?: boolean; error?: unknown; off?: boolean }) => ({
  borderWidth: 1, borderRadius: look.radius, minHeight: 48, paddingHorizontal: 12, paddingVertical: 10,
  borderColor: error ? look.colors.dangerText : on ? look.colors.primaryText : look.colors.fieldBorder,
  backgroundColor: off ? look.colors.pressed : look.colors.surface,
});

interface ButtonProps { look: Look; label: string; spoken?: string; main?: boolean; danger?: boolean; busy?: boolean; disabled?: boolean; testID?: string; onPress(): void }

export function Button({ look, label, spoken: aloud, main, danger, busy, disabled, testID, onPress }: ButtonProps) {
  const color = main ? look.colors.onPrimary : danger ? look.colors.dangerText : look.colors.primaryText;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={aloud ?? label}
      accessibilityState={{ busy: !!busy, disabled: !!(busy || disabled) }}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: main ? 50 : 44, borderRadius: look.radius, paddingHorizontal: main ? 20 : 12, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: main ? look.colors.primary : pressed ? look.colors.pressed : 'transparent', opacity: busy || disabled || (main && pressed) ? 0.6 : 1 })}
    >
      <Text style={bold(look, { color, fontSize: look.fontSize, textAlign: 'center' })}>{label}</Text>
    </Pressable>
  );
}

/** The mark in front of an option: a circle for one of them, a square for several. */
export function Mark({ look, on, several }: { look: Look; on: boolean; several?: boolean }) {
  return (
    <View style={{ width: 20, height: 20, borderRadius: several ? 5 : 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center', borderColor: on ? look.colors.primaryText : look.colors.fieldBorder, backgroundColor: on && several ? look.colors.primaryText : 'transparent' }}>
      {!on ? null : several
        ? <View style={{ width: 11, height: 6, marginTop: -3, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: look.colors.chosen, transform: [{ rotate: '-45deg' }] }} />
        : <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: look.colors.primaryText }} />}
    </View>
  );
}

/** Looks like a field, and opens something. */
export function Trigger({ state, form, text, placeholder, open, disabled, onPress }: Part & { text: string; placeholder?: string; open: boolean; disabled?: boolean; onPress(): void }) {
  const { look, labels } = form;
  const off = state.readOnly || !!disabled;
  return (
    <Pressable
      testID={`open-${state.id}`}
      accessibilityRole="button"
      accessibilityLabel={spoken(state, form, text || labels.choose)}
      accessibilityHint={state.error ?? state.field.hint}
      accessibilityState={{ expanded: open, disabled: off }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => ({ ...box(look, { on: open, error: state.error, off: pressed || off }), flexDirection: 'row', alignItems: 'center', gap: 10 })}
    >
      <Text style={words(look, { flex: 1, color: text ? look.colors.text : look.colors.mutedText })}>{text || placeholder || labels.choose}</Text>
      <View style={{ width: 8, height: 8, marginTop: -4, borderRightWidth: 2, borderBottomWidth: 2, borderColor: look.colors.mutedText, transform: [{ rotate: '45deg' }] }} />
    </Pressable>
  );
}

/** Room for the clock and the camera of any phone, when the keyboard pushes a sheet up. */
const TOP = 64;

/** Comes up from below. A press beside it or "back" closes it. */
export function Sheet({ form, title, open, tall, onClose, children }: { form: FormContext; title: string; open: boolean; /** Keeps its height, so that a search field stays under the finger. */ tall?: boolean; onClose(): void; children: ReactNode }) {
  const { look, labels, bottomInset } = form;
  const { height } = useWindowDimensions();
  const cover = { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 };
  return (
    <Modal visible={open} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent supportedOrientations={['portrait', 'landscape']} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingTop: TOP, backgroundColor: 'rgba(0,0,0,0.5)', direction: I18nManager.isRTL ? 'rtl' : 'ltr' }}>
        <Pressable testID="sheet-beside" accessibilityRole="button" accessibilityLabel={labels.close} onPress={onClose} style={cover} />
        <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={{ width: '100%', maxWidth: 640, maxHeight: height * 0.85, height: tall ? height * 0.85 : undefined, flexShrink: 1, padding: 16, paddingBottom: 16 + bottomInset, gap: 12, backgroundColor: look.colors.surface, borderTopLeftRadius: look.radius + 8, borderTopRightRadius: look.radius + 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Text accessibilityRole="header" style={bold(look, { flexShrink: 1, color: look.colors.text, fontSize: look.fontSize + 2 })}>{title}</Text>
            <Button look={look} testID="sheet-close" label={labels.close} onPress={onClose} />
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Search({ form, text, onChange }: { form: FormContext; text: string; onChange(text: string): void }) {
  const { look, labels } = form;
  return <TextInput testID="sheet-search" defaultValue={text} onChangeText={onChange} placeholder={labels.search} placeholderTextColor={look.colors.mutedText} accessibilityLabel={labels.search} autoCorrect={false} returnKeyType="done" style={[...words(look, { textAlign: I18nManager.isRTL ? 'right' : 'left' }), box(look, {})]} />;
}

const LINE = 48;

/** A long list of short choices, opened where the chosen one is. */
export function Column({ look, items, value, onChange, label, columns = 1, height }: { look: Look; items: Array<{ value: number; label: string; disabled?: boolean }>; value: number; onChange(value: number): void; label: string; columns?: number; height: number }) {
  const row = LINE * Math.max(1, useWindowDimensions().fontScale);
  const list = useRef<ScrollView | null>(null);
  const placed = useRef(false);
  const line = Math.floor(items.findIndex((item) => item.value === value) / columns);
  return (
    <ScrollView
      ref={list}
      nestedScrollEnabled
      accessibilityLabel={label}
      style={{ flex: columns === 1 ? 1 : undefined, height }}
      contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap' }}
      onContentSizeChange={() => {
        if (placed.current) return;
        placed.current = true;
        list.current?.scrollTo({ y: Math.max(0, line * row - (height - row) / 2), animated: false });
      }}
    >
      {items.map((item) => {
        const on = item.value === value;
        return (
          <Pressable key={item.value} testID={`${label}-${item.value}`} accessibilityRole="radio" accessibilityLabel={columns === 1 ? `${label}: ${item.label}` : item.label} accessibilityState={{ checked: on, disabled: !!item.disabled }} disabled={item.disabled} onPress={() => onChange(item.value)} style={({ pressed }) => ({ width: `${100 / columns}%`, height: row, alignItems: 'center', justifyContent: 'center', borderRadius: look.radius, opacity: item.disabled ? 0.4 : 1, backgroundColor: on ? look.colors.primary : pressed ? look.colors.pressed : 'transparent' })}>
            <Text style={words(look, on ? { color: look.colors.onPrimary } : undefined)}>{item.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** The words under both ends of a scale. */
export function Ends({ state, look }: { state: FieldState; look: Look }) {
  const { field } = state;
  if (!('lowLabel' in field || 'highLabel' in field)) return null;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16 }}>
      <Text style={small(look, { flexShrink: 1 })}>{field.lowLabel}</Text>
      <Text style={small(look, { flexShrink: 1, textAlign: 'right' })}>{field.highLabel}</Text>
    </View>
  );
}

const THUMB = 28;

export function Slider({ state, form }: Part) {
  const { field, id, readOnly } = state;
  const { look, engine, write } = form;
  const [width, setWidth] = useState(0);
  const now = useRef({ width, state });
  now.current = { width, state };
  const { min, max, step = 1 } = field as { min: number; max: number; step?: number };
  const value = state.value as number | undefined;
  const set = (wanted: number) => {
    const near = wanted >= max ? max : Math.max(min, min + Math.round((wanted - min) / step) * step);
    const next = Math.min(max, Number(near.toPrecision(12)));
    if (next !== now.current.state.value) engine.set(id, next);
  };
  const at = useRef<(x: number) => void>(() => {});
  at.current = (x) => {
    const share = (x - THUMB / 2) / Math.max(1, now.current.width - THUMB);
    set(min + (I18nManager.isRTL ? 1 - share : share) * (max - min));
  };
  /** Where the finger came down: on the slider, and on the screen. */
  const touch = useRef({ x: 0, pageX: 0, pageY: 0, moved: false });
  // Only a move along the line counts, so that the page still scrolls when a finger starts on the slider.
  const along = ({ dx, dy }: { dx: number; dy: number }) => {
    if (touch.current.moved || Math.abs(dx) <= 4 || Math.abs(dx) <= Math.abs(dy)) return touch.current.moved;
    form.hold(true);
    return (touch.current.moved = true);
  };
  const hands = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => !now.current.state.readOnly && Math.abs(dx) > 4 && Math.abs(dx) > Math.abs(dy),
    // With an open keyboard the page would take the touch, only to close it.
    onStartShouldSetPanResponder: () => !now.current.state.readOnly && Keyboard.isVisible(),
    onPanResponderGrant: (_, gesture) => void along(gesture),
    // `dx` would leave out the way until the slider took over.
    onPanResponderMove: (_, gesture) => along(gesture) && at.current(touch.current.x + gesture.moveX - touch.current.pageX),
    onPanResponderTerminationRequest: () => false,
    // The end of a quick movement only comes with the finger being lifted.
    onPanResponderRelease: ({ nativeEvent }: Touch) => {
      if (!touch.current.moved) return;
      at.current(touch.current.x + nativeEvent.pageX - touch.current.pageX);
      form.hold(false);
      engine.leave(id);
    },
    onPanResponderTerminate: () => form.hold(false),
  }).panHandlers).current;
  const share = value === undefined ? 0 : Math.min(1, Math.max(0, (value - min) / (max - min)));
  const left = share * Math.max(0, width - THUMB);
  const change = (by: number) => { set((value ?? min) + by * step); engine.leave(id); };
  return (
    <View style={{ gap: 4 }}>
      <Text testID={`value-${id}`} style={bold(look, { color: value === undefined ? look.colors.mutedText : look.colors.text, fontSize: look.fontSize })}>{value === undefined ? '–' : write(value)}</Text>
      <View
        testID={`slider-${id}`}
        {...hands}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={spoken(state, form)}
        accessibilityHint={state.error ?? field.hint}
        accessibilityState={{ disabled: readOnly }}
        accessibilityValue={{ text: value === undefined ? form.labels.unanswered : write(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }: { nativeEvent: { actionName: string } }) => { if (!readOnly) change(nativeEvent.actionName === 'increment' ? 1 : -1); }}
        onLayout={({ nativeEvent }: { nativeEvent: { layout: { width: number } } }) => setWidth(nativeEvent.layout.width)}
        onTouchStart={({ nativeEvent }: Touch) => { touch.current = { x: nativeEvent.locationX, pageX: nativeEvent.pageX, pageY: nativeEvent.pageY, moved: false }; }}
        onTouchEnd={({ nativeEvent }: Touch) => {
          const { x, pageX, pageY, moved } = touch.current;
          if (readOnly || moved || Math.abs(nativeEvent.pageX - pageX) > 4 || Math.abs(nativeEvent.pageY - pageY) > 4) return;
          at.current(x);
          engine.leave(id);
        }}
        style={{ height: 48, justifyContent: 'center', opacity: readOnly ? 0.6 : 1 }}
      >
        {/* Not to be touched themselves, so that places are measured from the edge of the slider. */}
        <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: look.colors.fieldBorder }} />
        <View pointerEvents="none" style={{ position: 'absolute', start: 0, width: left + THUMB / 2, height: 6, borderRadius: 3, backgroundColor: value === undefined ? 'transparent' : look.colors.primaryText }} />
        <View pointerEvents="none" style={{ position: 'absolute', start: left, width: THUMB, height: THUMB, borderRadius: THUMB / 2, borderWidth: 2, borderColor: state.error ? look.colors.dangerText : value === undefined ? look.colors.fieldBorder : look.colors.primaryText, backgroundColor: value === undefined ? look.colors.surface : look.colors.primaryText }} />
      </View>
      <Ends state={state} look={look} />
    </View>
  );
}
interface Touch { nativeEvent: { locationX: number; pageX: number; pageY: number } }

export function Rating({ state, form }: Part) {
  const { field, id, readOnly, value } = state;
  const { look, engine, write, labels } = form;
  if (field.type !== 'rating') return null;
  const { min = 1, max = 5 } = field;
  const stars = (field.look ?? (min === 1 && max <= 5 ? 'stars' : 'numbers')) === 'stars';
  return (
    <View style={{ gap: 4 }}>
      <View accessibilityRole="radiogroup" accessibilityLabel={spoken(state, form)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: stars ? 0 : 8 }}>
        {Array.from({ length: max - min + 1 }, (_, index) => min + index).map((one) => {
          const on = one === value;
          const full = stars && typeof value === 'number' && one <= value;
          const ends = one === min ? field.lowLabel : one === max ? field.highLabel : undefined;
          return (
            <Pressable
              key={one}
              testID={`${id}-${one}`}
              accessibilityRole="radio"
              accessibilityLabel={[labels.rated(write(one), write(max)), ends].filter(Boolean).join(', ')}
              accessibilityState={{ checked: on, disabled: readOnly }}
              disabled={readOnly}
              onPress={() => { engine.set(id, on && !state.required ? undefined : one); engine.leave(id); }}
              style={({ pressed }) => (stars
                ? { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed || readOnly ? 0.6 : 1 }
                : { ...box(look, { on, error: state.error, off: pressed || readOnly }), minWidth: 48, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', ...(on && { backgroundColor: look.colors.primary }) })}
            >
              <Text style={words(look, stars ? { fontSize: look.fontSize * 2, color: full ? look.colors.primaryText : state.error ? look.colors.dangerText : look.colors.fieldBorder } : on ? { color: look.colors.onPrimary } : undefined)}>{stars ? (full ? '★' : '☆') : write(one)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Ends state={state} look={look} />
    </View>
  );
}

export function Picture({ state, form: { look } }: Part) {
  const { field } = state;
  const source = field.type === 'picture' ? field.source : '';
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [source]);
  if (field.type !== 'picture') return null;
  if (failed) return <Text style={small(look)}>{field.description}</Text>;
  return <Image testID={`picture-${state.id}`} source={{ uri: source }} onError={() => setFailed(true)} resizeMode="contain" accessible={!!field.description} accessibilityRole="image" accessibilityLabel={field.description} style={{ width: '100%', aspectRatio: field.ratio ?? 1.5, borderRadius: look.radius }} />;
}
