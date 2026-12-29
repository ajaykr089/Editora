// The parts of react-native this package uses, so it builds without installing it.
// Not published: an app type-checks against its own copy.
declare function requestAnimationFrame(run: () => void): number;
declare function cancelAnimationFrame(request: number): void;
declare function setTimeout(run: () => void, time: number): number;
declare function clearTimeout(timer: number | undefined): void;
interface AbortSignal { readonly aborted: boolean }
declare class AbortController { readonly signal: AbortSignal; abort(): void }
declare function fetch(url: string, options?: object): Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
declare const console: { warn(...words: unknown[]): void };

declare module 'react-native' {
  import type { Component, ComponentType, ReactNode, Ref } from 'react';
  export interface ViewHandle { measureInWindow(done: (x: number, y: number, width: number, height: number) => void): void }
  export interface InputHandle { focus(): void; blur(): void }
  interface Props { [prop: string]: unknown; children?: ReactNode; style?: unknown; testID?: string }
  export const View: ComponentType<Props>;
  export const Text: ComponentType<Props>;
  export const TextInput: ComponentType<Props & { ref?: Ref<InputHandle>; onChangeText?: (text: string) => void }>;
  export const Pressable: ComponentType<{ children?: ReactNode; disabled?: boolean; accessibilityRole?: string; accessibilityLabel?: string; accessibilityHint?: string; accessibilityState?: object; testID?: string; onPress?: () => void; style?: object | ((state: { pressed: boolean }) => unknown) }>;
  export const Modal: ComponentType<Props>;
  export const Image: ComponentType<Props>;
  export const ActivityIndicator: ComponentType<Props>;
  export const KeyboardAvoidingView: ComponentType<Props>;
  export function FlatList<Item>(props: { data: Item[]; renderItem: (row: { item: Item }) => ReactNode; keyExtractor: (item: Item) => string; extraData?: unknown; keyboardShouldPersistTaps?: string; style?: object; ListEmptyComponent?: ReactNode }): JSX.Element;
  interface Gesture { dx: number; dy: number; moveX: number }
  export const PanResponder: { create(config: { [name: string]: (event: any, gesture: Gesture) => unknown }): { panHandlers: object } };
  export function useWindowDimensions(): { width: number; height: number; fontScale: number };
  export class ScrollView extends Component<Props & { onScroll?: (event: { nativeEvent: { contentOffset: { x: number; y: number } } }) => void }> {
    scrollTo(to: { x?: number; y?: number; animated?: boolean }): void;
  }
  export const Keyboard: {
    isVisible(): boolean;
    addListener(name: 'keyboardDidShow' | 'keyboardDidHide', listener: (event: { endCoordinates: { screenY: number } }) => void): { remove(): void };
    dismiss(): void;
  };
  export const AccessibilityInfo: { announceForAccessibility?(text: string): void };
  export const I18nManager: { isRTL: boolean };
  export const Linking: { openSettings(): Promise<void> };
  export const StyleSheet: { absoluteFill: object };
  export const Platform: { OS: string };
  export function useColorScheme(): 'light' | 'dark' | 'unspecified' | null | undefined;
}
