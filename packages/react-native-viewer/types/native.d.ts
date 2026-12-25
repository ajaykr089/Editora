// The parts of react-native this package uses, so it builds without installing it.
// Not published: an app type-checks the viewer against its own copy.
declare module 'react-native' {
  import type { Component, ComponentType } from 'react';

  export type ViewStyle = Record<string, any>;
  export type StyleProp<T> = T | false | null | undefined | Array<StyleProp<T>>;
  export interface ImageURISource {
    uri?: string;
    headers?: { [key: string]: string };
  }
  export interface LayoutChangeEvent {
    nativeEvent: { layout: { x: number; y: number; width: number; height: number } };
  }
  export interface FlatListProps<T> {
    data: ArrayLike<T> | null | undefined;
    renderItem: ((info: { item: T; index: number }) => any) | null | undefined;
    [prop: string]: any;
  }

  type Native = ComponentType<any>;
  export const View: Native;
  export const Text: Native;
  export const Image: Native;
  export const Pressable: Native;
  export const ScrollView: Native;
  export class FlatList<T = any> extends Component<FlatListProps<T>> {}
  export const Platform: { OS: 'ios' | 'android' | 'web' | 'windows' | 'macos' };
  export const Linking: { openURL(url: string): Promise<any> };
  export function useColorScheme(): string | null | undefined;
  export function useWindowDimensions(): { width: number; height: number; scale: number; fontScale: number };
}
