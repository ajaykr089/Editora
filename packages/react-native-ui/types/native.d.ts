// The parts of react-native this package uses, so it builds without installing it.
// Not published: an app type-checks the package against its own copy.
// Engines that know it.
declare namespace Intl {
  interface Locale { weekInfo?: { firstDay: number } }
}
declare function setTimeout(run: () => void, after: number): number;
declare function clearTimeout(timer: number): void;

declare module 'react-native' {
  import type { Component, ComponentType } from 'react';

  type Native = ComponentType<any>;
  export type StyleProp<T> = T | null | undefined | false | '' | ReadonlyArray<StyleProp<T>>;
  export interface ViewStyle { [name: string]: any }
  export interface TextStyle { [name: string]: any }
  export interface TextProps { [name: string]: any }
  export interface TextInputProps { [name: string]: any }
  export class TextInput extends Component<any> { focus(): void; blur(): void; clear(): void }
  export const View: Native;
  export const Text: Native;
  export const Image: Native;
  export const Pressable: Native;
  export const Modal: Native;
  export const Switch: Native;
  export const ScrollView: Native;
  export const FlatList: Native;
  export const ActivityIndicator: Native;
  export const KeyboardAvoidingView: Native;
  export const I18nManager: { isRTL: boolean };
  export const Platform: { OS: 'ios' | 'android' | 'web' | 'windows' | 'macos' };
  export const StyleSheet: { create<T>(styles: T): T; hairlineWidth: number; absoluteFill: any };
  export const Keyboard: { isVisible(): boolean; addListener(event: 'keyboardDidShow' | 'keyboardDidHide', handler: () => void): { remove(): void } };
  export const PanResponder: { create(handlers: Record<string, (event: any, gesture: { dx: number; dy: number; vy: number }) => any>): { panHandlers: object } };
  export const AccessibilityInfo: {
    announceForAccessibility(message: string): void;
    isReduceMotionEnabled(): Promise<boolean>;
    isScreenReaderEnabled(): Promise<boolean>;
    addEventListener(event: 'reduceMotionChanged' | 'screenReaderChanged', handler: (on: boolean) => void): { remove(): void };
  };
  export namespace Animated {
    interface Node { interpolate(config: { inputRange: number[]; outputRange: number[] }): Node }
    class Value implements Node {
      constructor(value: number);
      setValue(value: number): void;
      stopAnimation(): void;
      interpolate(config: { inputRange: number[]; outputRange: number[] }): Node;
    }
    interface Animation { start(done?: (result: { finished: boolean }) => void): void; stop(): void }
    const View: Native;
    function timing(value: Value, config: object): Animation;
    function sequence(steps: Animation[]): Animation;
    function loop(animation: Animation): Animation;
    function add(a: Node, b: Node): Node;
  }
  export const Easing: { out(easing: any): any; in(easing: any): any; cubic: any };
  export function useColorScheme(): string | null | undefined;
  export function useWindowDimensions(): { width: number; height: number; fontScale: number };
}
