import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, View } from 'react-native';
import { useKeyboardOpen, useReducedMotion, useScreenReader, useUI } from './context';
import { Cross } from './marks';
import { Text } from './Text';
import type { Tone } from './theme';

export interface ToastOptions {
  message: string;
  title?: string;
  tone?: Tone;
  /** Milliseconds. `0` keeps it until it is closed. Default 4000, or 7000 with an action. */
  duration?: number;
  action?: { label: string; onPress: () => void };
}

export interface ToastControls {
  /** Returns an id for `dismiss`. */
  show: (toast: ToastOptions | string) => number;
  /** Without an id, all of them. */
  dismiss: (id?: number) => void;
}

interface Shown extends ToastOptions {
  id: number;
}

const ToastContext = createContext<ToastControls | null>(null);
/** More than this would cover the screen: the oldest goes. */
const MOST = 3;

export function useToast(): ToastControls {
  const controls = useContext(ToastContext);
  if (!controls) throw new Error('@editora/react-native-ui: useToast() needs a <UIProvider> around your app.');
  return controls;
}

interface Layers {
  toasts: Shown[];
  /** The window in front. Toasts are drawn there, because a window covers everything that is not in it. */
  front: object | undefined;
  enter: (layer: object) => () => void;
  /** Toasts that have faded in already: they do not do so again in another window. */
  seen: Set<number>;
  /** Keeps that much free at the bottom until the returned function is called. */
  reserve: (space: { height: number }) => () => void;
}

const LayersContext = createContext<Layers | null>(null);

export function ToastHost({ position, children }: { position: 'top' | 'bottom'; children?: ReactNode }) {
  const [toasts, setToasts] = useState<Shown[]>([]);
  const [layers, setLayers] = useState<object[]>([]);
  const count = useRef(0);
  const timers = useRef(new Map<number, number>()).current;
  const seen = useRef(new Set<number>()).current;
  const reading = useRef(false);
  reading.current = useScreenReader();
  useEffect(() => () => timers.forEach((timer) => clearTimeout(timer)), [timers]);
  const controls = useMemo<ToastControls>(() => {
    const dismiss = (id?: number) => {
      for (const [key, timer] of timers) if (id === undefined || id === key) {
        clearTimeout(timer);
        timers.delete(key);
      }
      setToasts((all) => (id === undefined ? [] : all.filter((toast) => toast.id !== id)));
    };
    return {
      dismiss,
      show(given) {
        const toast = typeof given === 'string' ? { message: given } : given;
        const id = (count.current += 1);
        setToasts((all) => [...all, { ...toast, id }].slice(-MOST));
        // Someone who listens needs longer to get to the button than a toast lasts.
        const time = toast.action && reading.current ? 0 : (toast.duration ?? (toast.action ? 7000 : 4000));
        if (time) timers.set(id, setTimeout(() => dismiss(id), time));
        if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility([toast.title, toast.message].filter(Boolean).join('. '));
        return id;
      },
    };
  }, [timers]);
  const enter = useCallback((layer: object) => {
    setLayers((all) => [...all, layer]);
    return () => setLayers((all) => all.filter((other) => other !== layer));
  }, []);
  const [spaces, setSpaces] = useState<{ height: number }[]>([]);
  const reserve = useCallback((space: { height: number }) => {
    setSpaces((all) => [...all, space]);
    return () => setSpaces((all) => all.filter((other) => other !== space));
  }, []);
  const shared = useMemo<Layers>(() => ({ toasts, front: layers[layers.length - 1], enter, seen, reserve }), [toasts, layers, enter, seen, reserve]);
  return (
    <ToastContext.Provider value={controls}>
      <LayersContext.Provider value={shared}>
        {children}
        {layers.length ? null : <Stack position={position} offset={spaces[spaces.length - 1]?.height} />}
      </LayersContext.Provider>
    </ToastContext.Provider>
  );
}

/** Shows toasts in a `Modal` of your own while it is open. Dialogs, sheets and menus have it already. */
export function ToastViewport({ position = 'top' }: { position?: 'top' | 'bottom' }) {
  const layers = useContext(LayersContext);
  const layer = useRef({}).current;
  const enter = layers?.enter;
  useEffect(() => enter?.(layer), [enter, layer]);
  return layers?.front === layer ? <Stack position={position} /> : null;
}

/**
 * Keeps toasts at the bottom above a bar of yours, such as a toolbar or tabs: `space` is its height without the home
 * indicator. It holds while the component is there. When several ask for room, the last one counts;
 * `undefined` asks for none, for a screen that is not in front.
 */
export function useToastOffset(space: number | undefined): void {
  const reserve = useContext(LayersContext)?.reserve;
  useEffect(() => (space === undefined ? undefined : reserve?.({ height: space })), [reserve, space]);
}

function Stack({ position, offset = 0 }: { position: 'top' | 'bottom'; offset?: number }) {
  const { insets } = useUI();
  const { dismiss } = useContext(ToastContext)!;
  const { toasts, seen } = useContext(LayersContext)!;
  // The keyboard would cover them at the bottom.
  const side = useKeyboardOpen() ? 'top' : position;
  if (!toasts.length) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', start: 0, end: 0, [side]: insets[side] + 8 + (side === 'bottom' ? offset : 0), alignItems: 'center', gap: 8, paddingHorizontal: 16 }}>
      {toasts.map((toast) => <Toast key={toast.id} {...toast} seen={seen} close={() => dismiss(toast.id)} />)}
    </View>
  );
}

function Toast({ id, title, message, tone = 'neutral', action, seen, close }: Shown & { seen: Set<number>; close: () => void }) {
  const { theme: { colors, radius, tones }, labels } = useUI();
  const still = useReducedMotion();
  const opacity = useRef(new Animated.Value(seen.has(id) ? 1 : 0)).current;
  useEffect(() => {
    seen.add(id);
    Animated.timing(opacity, { toValue: 1, duration: still ? 0 : 180, useNativeDriver: true }).start();
  }, [id, opacity, seen, still]);
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={{ opacity, width: '100%', maxWidth: 480, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: radius + 2, borderWidth: 1, borderStartWidth: 4, borderColor: colors.border, borderStartColor: tones[tone].text, backgroundColor: colors.raised, elevation: 6, shadowColor: '#000000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}
    >
      <View style={{ flex: 1 }}>
        {title ? <Text size="sm" weight="bold">{title}</Text> : null}
        <Text size="sm">{message}</Text>
      </View>
      {action ? (
        <Pressable
          hitSlop={12}
          accessibilityRole="button"
          onPress={() => {
            close();
            action.onPress();
          }}
        >
          <Text size="sm" weight="bold" tone="primary">{action.label}</Text>
        </Pressable>
      ) : null}
      <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel={labels.close}>
        <Cross color={colors.mutedText} size={18} />
      </Pressable>
    </Animated.View>
  );
}
