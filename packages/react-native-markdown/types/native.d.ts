// The parts of react-native this package uses, so it builds without installing it.
// Not published: an app type-checks the package against its own copy.
declare module 'react-native' {
  import type { ComponentType } from 'react';

  export type ViewStyle = Record<string, any>;
  export type StyleProp<T> = T | false | null | undefined | Array<StyleProp<T>>;
  export interface ImageURISource {
    uri?: string;
    headers?: { [key: string]: string };
  }
  export interface FlatListProps<T> {
    data: ArrayLike<T> | null | undefined;
    [prop: string]: any;
  }

  type Native = ComponentType<any>;
  export const View: Native;
  export const Text: Native;
  export const Pressable: Native;
  export const ScrollView: Native;
}
declare function setTimeout(run: () => void, ms: number): number;
declare function clearTimeout(timer: number | undefined): void;
