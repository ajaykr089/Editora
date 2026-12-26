import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, FlatList, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Button } from './Button';
import { Box, ChoiceRow, Dot, Words, type Option } from './choices';
import { useKeyboardOpen, useReducedMotion, useUI } from './context';
import { Field, TextField, Trigger, type FieldProps } from './Field';
import type { FieldLook } from './frame';
import { Cross, drawIcon, type Icon } from './marks';
import { Heading, Text } from './Text';
import type { Tone } from './theme';
import { ToastViewport } from './Toast';

interface OverlayProps {
  visible: boolean;
  /** The person wants to close it: by pressing beside it, dragging it down, or going back. */
  onClose: () => void;
  /** It is gone from the screen. iOS opens nothing new on top of a window that is still closing. */
  onClosed?: () => void;
  /** `false`: only its own buttons close it. */
  dismissable?: boolean;
  testID?: string;
}

/** The window behind dialogs and sheets. It stays until its closing motion is over. */
function Overlay({ visible, onClose, onClosed, dismissable = true, testID, side, children }: OverlayProps & { side: 'center' | 'bottom'; children: (handle: object) => ReactNode }) {
  const { theme: { colors, radius }, labels, insets } = useUI();
  const { height, width } = useWindowDimensions();
  const still = useReducedMotion();
  // The keyboard covers the home indicator, so its space is not needed then.
  const below = useKeyboardOpen() ? 0 : insets.bottom;
  const [shown, setShown] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const latest = useRef({ onClose, onClosed });
  latest.current = { onClose, onClosed };
  const leaving = useRef(false);

  useEffect(() => {
    if (visible) {
      drag.setValue(0);
      setShown(true);
    } else if (!shown) return;
    const motion = Animated.timing(progress, { toValue: visible ? 1 : 0, duration: still ? 0 : visible ? 260 : 180, easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic), useNativeDriver: true });
    motion.start(({ finished }) => {
      if (!finished || visible) return;
      leaving.current = true;
      setShown(false);
    });
    return () => motion.stop();
    // Only opening and closing start a motion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const gone = () => {
    if (!leaving.current) return;
    leaving.current = false;
    latest.current.onClosed?.();
  };
  useEffect(() => {
    if (shown || !leaving.current) return;
    if (Platform.OS !== 'ios') return gone();
    // `onDismiss` comes first. This is for when it does not come.
    const timer = setTimeout(gone, 600);
    return () => clearTimeout(timer);
  }, [shown]);

  const handle = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, { dx, dy }) => dy > 6 && dy > Math.abs(dx),
        onPanResponderMove: (_, { dy }) => drag.setValue(Math.max(0, dy)),
        onPanResponderRelease: (_, { dy, vy }) => {
          const closes = dy > 90 || (dy > 20 && vy > 0.6);
          if (closes) latest.current.onClose();
          // It closes from where the finger left it. It only comes back when the app kept it open.
          Animated.timing(drag, { toValue: 0, delay: closes ? 300 : 0, duration: 200, useNativeDriver: true }).start();
        },
        onPanResponderTerminate: () => Animated.timing(drag, { toValue: 0, duration: 200, useNativeDriver: true }).start(),
      }).panHandlers,
    [drag],
  );
  const bottom = side === 'bottom';
  const from = still ? 0 : bottom ? height : 24;
  const close = dismissable ? onClose : undefined;
  return (
    <Modal visible={shown} transparent animationType="none" statusBarTranslucent navigationBarTranslucent supportedOrientations={['portrait', 'landscape']} onRequestClose={() => close?.()} onDismiss={gone}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay, opacity: progress }]} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, alignItems: 'center', justifyContent: bottom ? 'flex-end' : 'center', paddingTop: insets.top, ...(bottom ? {} : { paddingBottom: below }) }}>
        <Pressable onPress={close} disabled={!close} accessible={!!close} accessibilityRole="button" accessibilityLabel={labels.close} style={StyleSheet.absoluteFill} />
        <Animated.View
          testID={testID}
          onAccessibilityEscape={close}
          style={[
            { flexShrink: 1, backgroundColor: colors.raised, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth, transform: [{ translateY: Animated.add(progress.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }), drag) }] },
            bottom
              ? { width: '100%', maxWidth: 640, borderTopLeftRadius: radius + 10, borderTopRightRadius: radius + 10, paddingBottom: below }
              : { width: Math.min(width - 40, 440), borderRadius: radius + 6, opacity: progress },
          ]}
        >
          {children(dismissable ? handle : {})}
        </Animated.View>
      </KeyboardAvoidingView>
      {/* Beside a sheet at the bottom, the free place is at the top. */}
      {shown ? <ToastViewport /> : null}
    </Modal>
  );
}

export interface DialogAction {
  label: string;
  onPress: () => void;
  tone?: Tone;
  variant?: 'solid' | 'soft' | 'outline' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
}

export interface DialogProps extends OverlayProps {
  title: string;
  /** Text or components under the title. */
  children?: ReactNode;
  /** The main action comes last. */
  actions: DialogAction[];
}

export function Dialog({ title, children, actions, ...overlay }: DialogProps) {
  // Two short buttons fit side by side. More, or longer ones, go under each other with the main one on top.
  const stacked = actions.length > 2 || actions.some(({ label }) => label.length > 14);
  return (
    <Overlay {...overlay} side="center">
      {() => (
        <>
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ padding: 20, gap: 8 }} keyboardShouldPersistTaps="handled">
            <Heading level={3}>{title}</Heading>
            {typeof children === 'string' ? <Text tone="muted">{children}</Text> : children}
          </ScrollView>
          <View style={{ flexDirection: stacked ? 'column-reverse' : 'row', justifyContent: 'flex-end', gap: 10, paddingHorizontal: 20, paddingBottom: 20 }}>
            {actions.map(({ label, variant, ...action }, index) => (
              <Button key={label} {...action} variant={variant ?? (index === actions.length - 1 ? 'solid' : 'outline')} tone={action.tone ?? (index === actions.length - 1 ? 'primary' : 'neutral')}>{label}</Button>
            ))}
          </View>
        </>
      )}
    </Overlay>
  );
}

export interface SheetProps extends OverlayProps {
  title?: string;
  children?: ReactNode;
  /** `false` when the content scrolls by itself, such as a `FlatList`. */
  scroll?: boolean;
}

/** Comes up from the bottom of the screen, as high as its content, and can be dragged down. */
export function Sheet({ title, children, scroll = true, dismissable = true, ...overlay }: SheetProps) {
  const { theme: { colors }, labels } = useUI();
  return (
    <Overlay {...overlay} dismissable={dismissable} side="bottom">
      {(handle) => (
        <>
          <View {...handle} style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8 }}>
            {dismissable ? <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: 8, backgroundColor: colors.fieldBorder }} /> : <View style={{ height: 8 }} />}
            {title ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 36 }}>
                <Heading level={3} style={{ flex: 1 }}>{title}</Heading>
                {dismissable ? (
                  <Pressable onPress={overlay.onClose} hitSlop={14} accessibilityRole="button" accessibilityLabel={labels.close}>
                    <Cross color={colors.mutedText} size={22} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
          {scroll ? <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16, gap: 12 }} keyboardShouldPersistTaps="handled">{children}</ScrollView> : children}
        </>
      )}
    </Overlay>
  );
}

interface SelectCommon<T extends string> extends FieldProps, FieldLook {
  /** Needed: it is also the title of the list. */
  label: string;
  options: ReadonlyArray<Option<T>>;
  placeholder?: string;
  /** A search field above the list. Without a word about it, lists of more than 10 have one. */
  searchable?: boolean;
  testID?: string;
}

export type SelectProps<T extends string> = SelectCommon<T> &
  (
    | { multiple?: false; value: T | null | undefined; onChange: (value: T) => void }
    /** The values come in the order of the options. */
    | { multiple: true; value: ReadonlyArray<T>; onChange: (value: T[]) => void }
  );

/** For searching: no capitals and no accents. */
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function Select<T extends string>(props: SelectProps<T>) {
  const { options, placeholder = '', searchable = options.length > 10, multiple, value, onChange: _, testID, ...field } = props;
  const { theme: { colors }, labels } = useUI();
  const { height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const isOn = (option: Option<T>) => (props.multiple ? props.value.includes(option.value) : option.value === props.value);
  const found = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    return words.length ? options.filter((option) => words.every((word) => plain(`${option.label} ${option.description ?? ''}`).includes(word))) : options;
  }, [options, query]);
  const choose = (chosen: Option<T>) => {
    if (props.multiple) return props.onChange(options.filter((option) => isOn(option) !== (option.value === chosen.value)).map((option) => option.value));
    setOpen(false);
    if (chosen.value !== props.value) props.onChange(chosen.value);
  };
  return (
    <Field {...field}>
      <Trigger
        field={field}
        testID={testID}
        text={options.filter(isOn).map((option) => option.label).join(', ')}
        placeholder={placeholder}
        open={open}
        onPress={() => {
          setQuery('');
          setOpen(true);
        }}
      />
      <Sheet visible={open} onClose={() => setOpen(false)} title={field.label} scroll={false}>
        {/* A steady height while searching, so that the list does not jump. */}
        <View style={{ flexShrink: 1, ...(searchable ? { height: height * 0.6 } : {}) }}>
          {searchable ? <TextField value={query} onChangeText={setQuery} placeholder={labels.search} accessibilityLabel={labels.search} autoCorrect={false} autoCapitalize="none" style={{ paddingHorizontal: 20, paddingBottom: 8 }} /> : null}
          <FlatList
            data={found}
            extraData={value}
            keyExtractor={(option: Option<T>) => option.value}
            keyboardShouldPersistTaps="handled"
            style={{ flexShrink: 1, ...(searchable ? { flexGrow: 1 } : { flexGrow: 0 }) }}
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12 }}
            ListEmptyComponent={<Text tone="muted" style={{ paddingVertical: 16 }}>{labels.noResults}</Text>}
            renderItem={({ item }: { item: Option<T> }) => (
              <ChoiceRow label={item.label} description={item.description} disabled={item.disabled} role={multiple ? 'checkbox' : 'radio'} checked={isOn(item)} onPress={() => choose(item)}>
                {(pressed) => (
                  <>
                    {multiple ? <Box on={isOn(item)} pressed={pressed} /> : <Dot on={isOn(item)} pressed={pressed} />}
                    <Words {...item} />
                  </>
                )}
              </ChoiceRow>
            )}
          />
          {multiple ? (
            <View style={{ paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border }}>
              <Button onPress={() => setOpen(false)}>{labels.done}</Button>
            </View>
          ) : null}
        </View>
      </Sheet>
    </Field>
  );
}

export interface MenuItem {
  label: string;
  onPress: () => void;
  icon?: Icon;
  tone?: Tone;
  disabled?: boolean;
}

export interface MenuProps extends OverlayProps {
  title?: string;
  items: MenuItem[];
}

/** A sheet of actions. An action runs when the sheet is gone, so it may open a dialog. */
export function Menu({ title, items, onClose, onClosed, ...overlay }: MenuProps) {
  const { theme: { colors, tones } } = useUI();
  const chosen = useRef<MenuItem | undefined>(undefined);
  return (
    <Sheet
      {...overlay}
      title={title}
      onClose={onClose}
      onClosed={() => {
        const item = chosen.current;
        chosen.current = undefined;
        onClosed?.();
        item?.onPress();
      }}
      scroll={false}
    >
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 8 }}>
        {items.map((item) => (
          <Pressable
            key={item.label}
            disabled={item.disabled}
            onPress={() => {
              if (chosen.current) return;
              chosen.current = item;
              onClose();
            }}
            accessibilityRole="menuitem"
            accessibilityState={{ disabled: !!item.disabled }}
            style={({ pressed }: { pressed: boolean }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingHorizontal: 20, paddingVertical: 10, opacity: item.disabled ? 0.5 : 1, backgroundColor: pressed ? colors.fill : 'transparent' })}
          >
            {drawIcon(item.icon, tones[item.tone ?? 'neutral'].text, 22)}
            <Text tone={item.tone} style={{ flex: 1 }}>{item.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </Sheet>
  );
}
