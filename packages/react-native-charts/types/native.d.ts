// The parts of react-native and react-native-svg this package uses, so it builds without installing them.
// Not published: an app type-checks against its own copies of both.
declare function requestAnimationFrame(run: (time: number) => void): number;
declare function setTimeout(run: () => void, ms: number): number;
declare function clearTimeout(timer: number | undefined): void;
declare function cancelAnimationFrame(request: number): void;

declare module 'react-native' {
  import type { Component, ComponentType, ReactNode, Ref } from 'react';
  export type StyleProp<T> = T | null | undefined | false | readonly StyleProp<T>[];
  export type ViewStyle = Record<string, unknown>;
  export interface LayoutChangeEvent { nativeEvent: { layout: { x: number; y: number; width: number; height: number } } }
  export interface NativeTouchEvent { locationX: number; locationY: number; pageX: number; pageY: number }
  export interface GestureResponderEvent { nativeEvent: NativeTouchEvent & { touches: readonly NativeTouchEvent[] } }
  interface ViewProps {
    [prop: string]: unknown;
    children?: ReactNode;
    style?: unknown;
    onLayout?: (event: LayoutChangeEvent) => void;
    onAccessibilityAction?: (event: { nativeEvent: { actionName: string } }) => void;
    onTouchStart?: (event: GestureResponderEvent) => void;
    onTouchMove?: (event: GestureResponderEvent) => void;
    onTouchEnd?: (event: GestureResponderEvent) => void;
    onTouchCancel?: (event: GestureResponderEvent) => void;
    onStartShouldSetResponder?: (event: GestureResponderEvent) => boolean;
    onMoveShouldSetResponder?: (event: GestureResponderEvent) => boolean;
    onResponderGrant?: (event: GestureResponderEvent) => void | boolean;
    onResponderMove?: (event: GestureResponderEvent) => void;
  }
  export const View: ComponentType<ViewProps>;
  export const Text: ComponentType<ViewProps>;
  export const Pressable: ComponentType<ViewProps & { onPress?: () => void }>;
  export const ActivityIndicator: ComponentType<ViewProps>;
  export class ScrollView extends Component<ViewProps & { ref?: Ref<ScrollView>; onScroll?: (event: { nativeEvent: { contentOffset: { x: number; y: number } } }) => void; onContentSizeChange?: (width: number, height: number) => void }> {
    scrollTo(options: { x?: number; y?: number; animated?: boolean }): void;
  }
  export namespace Animated {
    class Value {
      constructor(value: number);
      setValue(value: number): void;
    }
    const View: ComponentType<ViewProps>;
    const ScrollView: ComponentType<ViewProps & { ref?: unknown }>;
    function subtract(a: unknown, b: unknown): unknown;
    function add(a: unknown, b: unknown): unknown;
    function multiply(a: unknown, b: unknown): unknown;
    function event(map: unknown[], config: { useNativeDriver: boolean; listener?: (event: { nativeEvent: { contentOffset: { x: number; y: number } } }) => void }): unknown;
  }
  export const Platform: { OS: string };
  export const PixelRatio: { get(): number };
  export const I18nManager: { isRTL: boolean };
  export const AccessibilityInfo: { isReduceMotionEnabled: () => Promise<boolean>; addEventListener: (name: 'reduceMotionChanged', listener: (reduced: boolean) => void) => unknown };
  export function useColorScheme(): 'light' | 'dark' | 'unspecified' | null | undefined;
  export function useWindowDimensions(): { width: number; height: number; scale: number; fontScale: number };
}

declare module 'react-native-svg' {
  import type { ComponentType } from 'react';
  type Shape = ComponentType<any>;
  const Svg: Shape;
  export default Svg;
  export const Circle: Shape;
  export const ClipPath: Shape;
  export const Defs: Shape;
  export const G: Shape;
  export const LinearGradient: Shape;
  export const Stop: Shape;
  export const Path: Shape;
  export const Rect: Shape;
}
