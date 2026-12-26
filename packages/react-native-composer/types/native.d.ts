// The parts of react-native this package uses, so it builds without installing it.
// Not published: an app type-checks the package against its own copy.
declare function setTimeout(run: () => void, after?: number): number;
declare function clearTimeout(timer: number | undefined): void;
declare function setInterval(run: () => void, every: number): number;
declare function clearInterval(timer: number | undefined): void;
interface AbortSignal { readonly aborted: boolean }
declare class AbortController { readonly signal: AbortSignal; abort(): void }

declare module 'react-native' {
  import type { Component, ComponentType } from 'react';

  type Native = ComponentType<any>;
  export type StyleProp<T> = T | null | undefined | false | '' | ReadonlyArray<StyleProp<T>>;
  export interface ViewStyle { [name: string]: any }
  export interface TextInputProps { [name: string]: any }
  export class TextInput extends Component<any> { focus(): void; blur(): void; setSelection(start: number, end: number): void }
  export const View: Native;
  export const Text: Native;
  export const Image: Native;
  export const Pressable: Native;
  export const ScrollView: Native;
  export const ActivityIndicator: Native;
  export const I18nManager: { isRTL: boolean };
  export const Platform: { OS: 'ios' | 'android' | 'web' | 'windows' | 'macos' };
  export const Keyboard: { isVisible(): boolean; addListener(event: string, handler: () => void): { remove(): void } };
  export const AppState: { addEventListener(event: 'change', handler: (state: string) => void): { remove(): void } };
  export const AccessibilityInfo: { announceForAccessibility(message: string): void };
  export function useColorScheme(): string | null | undefined;
  export function useWindowDimensions(): { width: number; height: number; fontScale: number };
}
