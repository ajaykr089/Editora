// The parts of react-native this package uses, so it builds without installing it.
// Not published: an app type-checks against its own copy.
declare function requestAnimationFrame(run: () => void): number;
declare function setTimeout(run: () => void, delay: number): number;
declare function clearTimeout(timer: number | undefined): void;
declare function cancelAnimationFrame(request: number): void;

declare module 'react-native' {
  import type { Component, ComponentType, ReactNode, Ref } from 'react';
  export interface LayoutChangeEvent { nativeEvent: { layout: { x: number; y: number; width: number; height: number } } }
  export interface ScrollEvent { nativeEvent: { contentOffset: { x: number; y: number }; layoutMeasurement?: { width: number; height: number } } }
  interface ViewProps {
    [prop: string]: unknown;
    children?: ReactNode;
    style?: unknown;
    testID?: string;
    onLayout?: (event: LayoutChangeEvent) => void;
    onAccessibilityAction?: (event: { nativeEvent: { actionName: string } }) => void;
  }
  export class View extends Component<ViewProps> {
    measure(done: (x: number, y: number, width: number, height: number, pageX: number, pageY: number) => void): void;
    measureInWindow(done: (x: number, y: number, width: number, height: number) => void): void;
  }
  export const Keyboard: {
    addListener(name: 'keyboardDidShow' | 'keyboardDidHide', listener: (event: { endCoordinates: { screenY: number } }) => void): { remove(): void };
  };
  export const Text: ComponentType<ViewProps>;
  export const Modal: ComponentType<ViewProps>;
  export const KeyboardAvoidingView: ComponentType<ViewProps>;
  export const ActivityIndicator: ComponentType<ViewProps>;
  export const RefreshControl: ComponentType<ViewProps>;
  export const TextInput: ComponentType<ViewProps & { value?: string; onChangeText?: (text: string) => void }>;
  export const Pressable: ComponentType<Omit<ViewProps, 'style' | string> & { children?: ReactNode; disabled?: boolean; accessible?: boolean; accessibilityRole?: string; accessibilityLabel?: string; accessibilityState?: object; testID?: string; onPress?: () => void; style?: object | ((state: { pressed: boolean }) => unknown) }>;
  export const AccessibilityInfo: {
    isScreenReaderEnabled(): Promise<boolean>;
    isReduceMotionEnabled?(): Promise<boolean>;
    addEventListener(name: 'screenReaderChanged', listener: (on: boolean) => void): { remove?: () => void } | undefined;
    announceForAccessibility?(text: string): void;
  };
  export function useColorScheme(): 'light' | 'dark' | 'unspecified' | null | undefined;
  export function useWindowDimensions(): { width: number; height: number; fontScale?: number };
  interface ScrollViewProps extends ViewProps { ref?: Ref<ScrollView>; onScroll?: (event: ScrollEvent) => void }
  export class ScrollView extends Component<ScrollViewProps> {
    scrollTo(options: { x?: number; y?: number; animated?: boolean }): void;
  }
  export const I18nManager: { isRTL: boolean };
  export const Platform: { OS: string };
  export const StyleSheet: { create<T>(styles: T): T; absoluteFill: object };
  export const Easing: { cubic: unknown; in(easing: unknown): unknown; out(easing: unknown): unknown };
  export namespace Animated {
    class Value { constructor(value: number); setValue(value: number): void; addListener(run: (state: { value: number }) => void): string; removeListener(id: string): void; interpolate(map: { inputRange: number[]; outputRange: number[]; extrapolate?: 'clamp' }): unknown }
    function timing(value: Value, config: object): { start(done?: (result: { finished: boolean }) => void): void; stop(): void };
    const View: ComponentType<ViewProps>;
    const ScrollView: ComponentType<ScrollViewProps>;
    function multiply(a: Value, b: number): Value;
    function modulo(a: Value, b: number): Value;
    function event(map: unknown[], config: { useNativeDriver: boolean; listener: (event: ScrollEvent) => void }): (event: ScrollEvent) => void;
  }
}

declare module 'expo-clipboard' {
  export function getStringAsync(): Promise<string>;
  export function setStringAsync(text: string): Promise<boolean>;
}

declare const __DEV__: boolean;
declare const console: { warn(text: string): void };
