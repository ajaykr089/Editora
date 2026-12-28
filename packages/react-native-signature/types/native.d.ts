// The parts of react-native and react-native-svg this package uses, so it builds without installing them.
// Not published: an app type-checks against its own copies of both.
declare function requestAnimationFrame(run: (time: number) => void): number;
declare function cancelAnimationFrame(request: number): void;
declare function setTimeout(run: () => void, ms: number): number;
declare function clearTimeout(timer: number | undefined): void;

declare module 'react-native' {
  import type { Component, ComponentType, ReactNode } from 'react';
  export type StyleProp<T> = T | null | undefined | false | readonly StyleProp<T>[];
  export type ViewStyle = Record<string, unknown>;
  export interface LayoutChangeEvent { nativeEvent: { layout: { x: number; y: number; width: number; height: number } } }
  export interface NativeTouchEvent { identifier: string | number; locationX: number; locationY: number; pageX: number; pageY: number; force?: number }
  export interface GestureResponderEvent { nativeEvent: NativeTouchEvent & { touches: readonly NativeTouchEvent[]; changedTouches: readonly NativeTouchEvent[] } }
  export interface NativeScrollEvent { contentOffset: { x: number; y: number } }
  interface ViewProps {
    [prop: string]: unknown;
    children?: ReactNode;
    style?: unknown;
    onLayout?: (event: LayoutChangeEvent) => void;
    onAccessibilityAction?: (event: { nativeEvent: { actionName: string } }) => void;
    onStartShouldSetResponder?: (event: GestureResponderEvent) => boolean;
    onResponderGrant?: (event: GestureResponderEvent) => void | boolean;
    onResponderMove?: (event: GestureResponderEvent) => void;
    onResponderEnd?: (event: GestureResponderEvent) => void;
    onResponderRelease?: (event: GestureResponderEvent) => void;
    onResponderTerminate?: (event: GestureResponderEvent) => void;
    onTouchStart?: (event: GestureResponderEvent) => void;
    onTouchMove?: (event: GestureResponderEvent) => void;
    onTouchEnd?: (event: GestureResponderEvent) => void;
    onTouchCancel?: (event: GestureResponderEvent) => void;
    onResponderTerminationRequest?: (event: GestureResponderEvent) => boolean;
  }
  export const View: ComponentType<ViewProps>;
  export const Text: ComponentType<ViewProps>;
  export class TextInput extends Component<ViewProps & { onChangeText?: (text: string) => void }> {
    clear(): void;
  }
  export const Pressable: ComponentType<ViewProps & { onPress?: () => void }>;
  interface ScrollViewProps extends ViewProps { onScroll?: (event: { nativeEvent: NativeScrollEvent }) => void }
  export class ScrollView extends Component<ScrollViewProps> {
    scrollTo(to: { x?: number; y?: number; animated?: boolean }): void;
  }
  export const Image: ComponentType<ViewProps & { onLoad?: (event: { nativeEvent: { source: { width: number; height: number } } }) => void }>;
  export const Modal: ComponentType<ViewProps & { visible?: boolean; onRequestClose?: () => unknown }>;
  export const KeyboardAvoidingView: ComponentType<ViewProps>;
  export const BackHandler: { addEventListener(event: 'hardwareBackPress', run: () => boolean): { remove(): void } };
  export const Keyboard: { dismiss(): void };
  export const Alert: { alert(title: string, message?: string, buttons?: { text: string; style?: 'cancel' | 'destructive' | 'default'; onPress?: () => void }[], options?: { cancelable?: boolean; userInterfaceStyle?: 'light' | 'dark' }): void };
  export function useWindowDimensions(): { width: number; height: number; scale: number; fontScale: number };
  export const Platform: { OS: string };
  export const I18nManager: { isRTL: boolean };
  export const PixelRatio: { get(): number };
  export function useColorScheme(): 'light' | 'dark' | 'unspecified' | null | undefined;
}

declare module 'react-native-svg' {
  import type { ComponentType } from 'react';
  type Shape = ComponentType<any>;
  const Svg: Shape;
  export default Svg;
  export const Circle: Shape;
  export const ForeignObject: Shape;
  export const G: Shape;
  export const Image: Shape;
  export const Path: Shape;
  export const Rect: Shape;
  export const Text: Shape;
}
