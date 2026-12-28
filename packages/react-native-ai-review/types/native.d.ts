// The parts of react-native this package uses, so it builds without installing it.
// Not published: an app type-checks the package against its own copy.
declare module 'react-native' {
  import type { Component, ComponentType } from 'react';

  type Native = ComponentType<any>;
  export const View: Native;
  export const Text: Native;
  export const TextInput: Native;
  export const Pressable: Native;
  export const Modal: Native;
  export const ActivityIndicator: Native;
  export const KeyboardAvoidingView: Native;
  export class FlatList<T = any> extends Component<{ data: ArrayLike<T> | null | undefined; [prop: string]: any }> {
    scrollToIndex(params: { index: number; viewPosition?: number; animated?: boolean }): void;
    scrollToOffset(params: { offset: number; animated?: boolean }): void;
  }
  export const I18nManager: { isRTL: boolean };
  export const Platform: { OS: 'ios' | 'android' | 'web' | 'windows' | 'macos' };
  export const Alert: { alert(title: string, message?: string, buttons?: Array<{ text?: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }>, options?: { userInterfaceStyle?: 'light' | 'dark' }): void };
  export const BackHandler: { addEventListener(event: 'hardwareBackPress', handler: () => boolean): { remove(): void } };
  export const AccessibilityInfo: { announceForAccessibility(message: string): void };
  export const StyleSheet: { create<T>(styles: T): T; hairlineWidth: number };
  export function useColorScheme(): string | null | undefined;
}
