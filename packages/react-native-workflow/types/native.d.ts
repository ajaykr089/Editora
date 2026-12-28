// The parts of react-native this package uses, so it builds without installing it.
// Not published: an app type-checks the package against its own copy.
declare const console: { error(...what: unknown[]): void };
declare function setTimeout(run: () => void, after?: number): number;
declare function clearTimeout(timer: number | undefined): void;
declare function requestAnimationFrame(run: (now: number) => void): number;
declare function cancelAnimationFrame(frame: number): void;
interface AbortSignal { readonly aborted: boolean; readonly reason?: any; addEventListener(name: 'abort', run: () => void): void; removeEventListener(name: 'abort', run: () => void): void }
declare class AbortController { readonly signal: AbortSignal; abort(reason?: unknown): void }

declare module 'react-native' {
  import type { Component, ComponentType } from 'react';

  type Native = ComponentType<any>;
  export type StyleProp<T> = T | null | undefined | false | '' | ReadonlyArray<StyleProp<T>>;
  export interface ViewStyle { [name: string]: any }
  export class View extends Component<any> {}
  export const Text: Native;
  export namespace Animated {
    class Value {
      constructor(value: number, config?: { useNativeDriver: boolean });
      setValue(value: number): void;
      stopAnimation(done?: (value: number) => void): void;
      addListener(listener: (state: { value: number }) => void): string;
      removeListener(id: string): void;
    }
    function timing(value: Value, config: { toValue: number; duration: number; easing?: (at: number) => number; useNativeDriver: boolean }): { start(done?: (result: { finished: boolean }) => void): void };
    const View: Native;
    type Number_ = Value | Node_ | number;
    class Node_ {}
    function add(a: Number_, b: Number_): Node_;
    function subtract(a: Number_, b: Number_): Node_;
    function multiply(a: Number_, b: Number_): Node_;
    function divide(a: Number_, b: Number_): Node_;
  }
  export const ActivityIndicator: Native;
  export const AppState: { addEventListener(name: 'change', run: (state: string) => void): { remove(): void } };
  export const FlatList: Native;
  export const BackHandler: { addEventListener(name: 'hardwareBackPress', run: () => boolean): { remove(): void } };
  export const Keyboard: { dismiss(): void; addListener(name: 'keyboardDidShow' | 'keyboardDidHide', run: (event: any) => void): { remove(): void }; isVisible?(): boolean; metrics?(): { height: number } | undefined };
  export const Dimensions: { get(name: 'window'): { width: number; height: number; fontScale: number }; addEventListener(name: 'change', run: () => void): { remove(): void } };
  export const KeyboardAvoidingView: Native;
  export const Modal: Native;
  export const Platform: { OS: string; isPad?: boolean };
  export const PixelRatio: { get(): number };
  export const Pressable: Native;
  export const ScrollView: Native;
  export const StatusBar: { currentHeight?: number };
  export const Switch: Native;
  export const TextInput: Native;
  export const I18nManager: { isRTL: boolean };
  export const AccessibilityInfo: { announceForAccessibility(message: string): void; sendAccessibilityEvent(view: unknown, name: 'focus'): void; isReduceMotionEnabled(): Promise<boolean> };
  export function useColorScheme(): 'light' | 'dark' | 'unspecified' | null | undefined;
}

declare module 'react-native-svg' {
  import type { ComponentType } from 'react';
  export const Svg: ComponentType<any>;
  export const Path: ComponentType<any>;
  export const SvgXml: ComponentType<{ xml: string; width?: number; height?: number; override?: object }>;
}
