// The parts of react-native and react-native-webview this package uses, so it builds without installing them.
// Not published: an app type-checks the package against its own copies.
declare const __DEV__: boolean | undefined;
declare const console: { warn(message: string): void };
declare function setTimeout(run: () => void, after?: number): number;
declare function clearTimeout(timer: number | undefined): void;
interface Blob { readonly size: number; readonly type: string; slice(from: number, to: number): Blob }
declare class FileReader {
  result: unknown;
  error: unknown;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  readAsDataURL(blob: Blob): void;
  readAsText(blob: Blob): void;
}
declare class XMLHttpRequest {
  responseType: string;
  readonly response: unknown;
  readonly status: number;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  ontimeout: (() => void) | null;
  onprogress: ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null;
  open(method: string, url: string): void;
  setRequestHeader(name: string, value: string): void;
  getResponseHeader(name: string): string | null;
  send(): void;
  abort(): void;
}

declare module 'react-native' {
  import type { Component, ComponentType } from 'react';

  type Native = ComponentType<any>;
  export type StyleProp<T> = T | null | undefined | false | '' | ReadonlyArray<StyleProp<T>>;
  export interface ViewStyle { [name: string]: any }
  export interface TextStyle { [name: string]: any }
  export interface ImageURISource { uri?: string; [name: string]: any }
  export interface FlatListProps<T> { [name: string]: any }
  export class FlatList<T = any> extends Component<any> {
    scrollToIndex(to: { index: number; viewPosition?: number; animated?: boolean }): void;
    scrollToOffset(to: { offset: number; animated?: boolean }): void;
  }
  export class TextInput extends Component<any> { focus(): void }
  export const View: Native;
  export const Text: Native;
  export const Pressable: Native;
  export const ScrollView: Native;
  export const ActivityIndicator: Native;
  export const Image: Native & { getSize(uri: string, done: (width: number, height: number) => void, failed: (error: unknown) => void): void };
  export const Animated: any;
  export const PanResponder: { create(handlers: Record<string, any>): { panHandlers: Record<string, any> } };
  export const I18nManager: { isRTL: boolean };
  export const PixelRatio: { get(): number };
  export const Platform: { OS: 'ios' | 'android' | 'web' | 'windows' | 'macos' };
  export const Linking: { openURL(url: string): Promise<unknown> };
  export const BackHandler: { addEventListener(event: 'hardwareBackPress', handler: () => boolean): { remove(): void } };
  export const AccessibilityInfo: { announceForAccessibility(message: string): void };
  export function useColorScheme(): string | null | undefined;
  export function useWindowDimensions(): { width: number; height: number; fontScale: number };
}

declare module 'react-native-webview' {
  import { Component } from 'react';
  export interface WebViewMessageEvent { nativeEvent: { data: string } }
  export class WebView extends Component<any> { postMessage(message: string): void }
}
