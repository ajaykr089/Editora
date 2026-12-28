// The parts of react-native this package uses, so it builds without installing it.
// Not published: an app type-checks the package against its own copy.
declare function setTimeout(run: () => void, after?: number): number;
declare function clearTimeout(timer: number | undefined): void;
declare function requestAnimationFrame(run: (now: number) => void): number;
declare function cancelAnimationFrame(frame: number): void;

declare module 'react-native' {
  import type { Component, ComponentType } from 'react';

  type Native = ComponentType<any>;
  export type StyleProp<T> = T | null | undefined | false | '' | ReadonlyArray<StyleProp<T>>;
  export interface ViewStyle { [name: string]: any }
  export interface ViewProps { [name: string]: any }
  export interface ScrollViewProps { [name: string]: any }
  type Measure = (x: number, y: number, width: number, height: number, pageX: number, pageY: number) => void;
  export class View extends Component<any> { measure(done: Measure): void }
  export class ScrollView extends Component<any> { scrollTo(to: { x?: number; y?: number; animated?: boolean }): void; measure(done: Measure): void; getInnerViewRef?(): View | null }
  export const Text: Native;
  export const TextInput: Native;
  export namespace Animated {
    class ValueXY { constructor(value?: { x: number; y: number }); setValue(value: { x: number; y: number }): void; stopAnimation(): void; x: any; y: any }
    class Value { constructor(value: number); setValue(value: number): void; stopAnimation(): void }
    function timing(value: Value | ValueXY, config: { toValue: any; duration: number; easing?: (at: number) => number; useNativeDriver: boolean }): { start(done?: (result: { finished: boolean }) => void): void };
  }
  export namespace Animated { const View: Native }
  export const Easing: { out(easing: (at: number) => number): (at: number) => number; cubic(at: number): number };
  export const Platform: { OS: string };
  export const PixelRatio: { get(): number };
  export const I18nManager: { isRTL: boolean };
  export const AppState: { addEventListener(event: string, handler: (state: string) => void): { remove(): void } };
  export const AccessibilityInfo: { announceForAccessibility(message: string): void; isReduceMotionEnabled(): Promise<boolean>; addEventListener(event: string, handler: (on: boolean) => void): { remove(): void } };
}

declare const __DEV__: boolean;
declare const console: { warn(text: string): void };
