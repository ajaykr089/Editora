import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Keyboard, Platform, useColorScheme } from 'react-native';
import { createTheme, type Mode, type Theme, type ThemeOptions } from './theme';
import { ToastHost } from './Toast';

/** Words the components say themselves. */
export interface UILabels {
  close: string;
  search: string;
  noResults: string;
  show: string;
  hide: string;
  loading: string;
  required: string;
  done: string;
  clear: string;
  previousMonth: string;
  nextMonth: string;
  chooseYear: string;
  hour: string;
  minute: string;
}

const LABELS: UILabels = { close: 'Close', search: 'Search', noResults: 'Nothing found', show: 'Show', hide: 'Hide', loading: 'Loading', required: 'required', done: 'Done', clear: 'Clear', previousMonth: 'Previous month', nextMonth: 'Next month', chooseYear: 'Choose a year', hour: 'Hour', minute: 'Minute' };

/** Space the phone needs at the edges, such as for the home indicator. */
export interface Insets {
  top: number;
  bottom: number;
}

interface UIValue {
  theme: Theme;
  labels: UILabels;
  insets: Insets;
  locale?: string;
  weekStartsOn?: 0 | 1 | 6;
  calendar?: string;
  clock24?: boolean;
}

/** Those that both iOS and Android know, besides the Gregorian one. For any other name they would silently take the usual one of the locale. */
const CALENDARS = 'buddhist chinese coptic ethiopic hebrew indian islamic islamic-civil islamic-tbla islamic-umalqura japanese persian roc'.split(' ');

const THEMES: Record<Mode, Theme> = { light: createTheme('light'), dark: createTheme('dark') };
const INSETS: Insets = Platform.OS === 'ios' ? { top: 54, bottom: 34 } : Platform.OS === 'android' ? { top: 32, bottom: 24 } : { top: 16, bottom: 16 };
const UIContext = createContext<UIValue | null>(null);

export function useUI(): UIValue {
  const scheme = useColorScheme();
  return useContext(UIContext) ?? { theme: THEMES[scheme === 'dark' ? 'dark' : 'light'], labels: LABELS, insets: INSETS };
}

/** The theme in use. Without a `UIProvider` it is the default one, light or dark like the phone. */
export const useTheme = (): Theme => useUI().theme;

export interface UIProviderProps {
  children?: ReactNode;
  /** `system` (the default) follows the phone. */
  mode?: Mode | 'system';
  theme?: ThemeOptions;
  /** What is different in dark mode, on top of `theme`. */
  darkTheme?: ThemeOptions;
  labels?: Partial<UILabels>;
  /** What `useSafeAreaInsets()` returns. Without it, usual values for the system are taken. */
  insets?: Partial<Insets>;
  toastPosition?: 'top' | 'bottom';
  /** For dates and times, such as `de-AT`. Without it, that of the phone. */
  locale?: string;
  /** 0 is Sunday, 1 Monday, 6 Saturday. Without it, what is usual in the region of the locale. */
  weekStartsOn?: 0 | 1 | 6;
  /** The calendar people see, such as `buddhist`, `persian` or `islamic-umalqura`. Values stay `YYYY-MM-DD`. Default `gregory`, also for a name that is not known. */
  calendar?: string | null;
  /** Whether times are written with 24 hours. Without it, what is usual for the locale. */
  clock24?: boolean | null;
}

export function UIProvider({ children, mode = 'system', theme, darkTheme, labels, insets, toastPosition = 'bottom', locale, weekStartsOn, calendar, clock24 }: UIProviderProps) {
  const scheme = useColorScheme();
  const used: Mode = mode === 'system' ? (scheme === 'dark' ? 'dark' : 'light') : mode;
  const top = insets?.top ?? INSETS.top;
  const bottom = insets?.bottom ?? INSETS.bottom;
  // Written in the JSX, these are new objects each time. Only a real change may draw everything again.
  const key = JSON.stringify([used, theme, used === 'dark' && darkTheme, labels]);
  const value = useMemo<UIValue>(() => {
    const own = used === 'dark' ? darkTheme : undefined;
    return {
      theme: createTheme(used, { ...theme, ...own, colors: { ...theme?.colors, ...own?.colors }, fonts: { ...theme?.fonts, ...own?.fonts } }),
      labels: { ...LABELS, ...labels },
      insets: { top, bottom },
      locale,
      weekStartsOn,
      calendar: calendar && CALENDARS.includes(calendar) ? calendar : undefined,
      clock24: clock24 ?? undefined,
    };
    // `key` stands for the options.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, top, bottom, locale, weekStartsOn, calendar, clock24]);
  return (
    <UIContext.Provider value={value}>
      <ToastHost position={toastPosition}>{children}</ToastHost>
    </UIContext.Provider>
  );
}

function useSystemSwitch(read: () => Promise<boolean>, event: 'reduceMotionChanged' | 'screenReaderChanged'): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    read().then((value) => alive && setOn(value), () => {});
    const listener = AccessibilityInfo.addEventListener(event, setOn);
    return () => {
      alive = false;
      listener?.remove();
    };
  }, [read, event]);
  return on;
}

const readMotion = () => AccessibilityInfo.isReduceMotionEnabled();
const readReader = () => AccessibilityInfo.isScreenReaderEnabled();
export const useReducedMotion = () => useSystemSwitch(readMotion, 'reduceMotionChanged');
export const useScreenReader = () => useSystemSwitch(readReader, 'screenReaderChanged');

export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const listeners = [Keyboard.addListener('keyboardDidShow', () => setOpen(true)), Keyboard.addListener('keyboardDidHide', () => setOpen(false))];
    return () => listeners.forEach((listener) => listener.remove());
  }, []);
  return open;
}
