import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, View } from 'react-native';
import { useReducedMotion, useScreenReader, useUI } from './context';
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

export function ToastHost({ position, children }: { position: 'top' | 'bottom'; children?: ReactNode }) {
  const { insets } = useUI();
  const [toasts, setToasts] = useState<Shown[]>([]);
  const count = useRef(0);
  const controls = useMemo<ToastControls>(
    () => ({
      show(given) {
        const toast = typeof given === 'string' ? { message: given } : given;
        const id = (count.current += 1);
        setToasts((all) => [...all, { ...toast, id }].slice(-MOST));
        if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility([toast.title, toast.message].filter(Boolean).join('. '));
        return id;
      },
      dismiss: (id) => setToasts((all) => (id === undefined ? [] : all.filter((toast) => toast.id !== id))),
    }),
    [],
  );
  return (
    <ToastContext.Provider value={controls}>
      {children}
      {toasts.length ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', start: 0, end: 0, [position]: insets[position] + 8, alignItems: 'center', gap: 8, paddingHorizontal: 16 }}>
          {toasts.map((toast) => <Toast key={toast.id} {...toast} close={() => controls.dismiss(toast.id)} />)}
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

function Toast({ title, message, tone = 'neutral', duration, action, close }: Shown & { close: () => void }) {
  const { theme: { colors, radius, tones }, labels } = useUI();
  const still = useReducedMotion();
  const reading = useScreenReader();
  const opacity = useRef(new Animated.Value(0)).current;
  const latest = useRef(close);
  latest.current = close;
  // Someone who listens needs longer to get to the button than a toast lasts.
  const time = action && reading ? 0 : (duration ?? (action ? 7000 : 4000));
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: still ? 0 : 180, useNativeDriver: true }).start();
  }, [opacity, still]);
  useEffect(() => {
    if (!time) return;
    const timer = setTimeout(() => latest.current(), time);
    return () => clearTimeout(timer);
  }, [time]);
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
