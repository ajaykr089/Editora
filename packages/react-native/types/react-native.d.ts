// react-native and react-native-webview are not installed in this repo: React Native needs another React major than
// the rest of the workspace. These are only the parts the package uses, for building it; an app type-checks against
// the real packages (examples/react-native-expo does).
declare module 'react-native' {
  import type { Component, ComponentType, ForwardRefExoticComponent, ReactNode, RefAttributes } from 'react';
  export type StyleProp<T> = T | null | undefined | false | ReadonlyArray<StyleProp<T>>;
  export type ViewStyle = Record<string, unknown>;
  export type TextStyle = Record<string, unknown>;
  export const View: ComponentType<{ children?: ReactNode; style?: StyleProp<ViewStyle>; testID?: string; accessible?: boolean; accessibilityLabel?: string; onLayout?: (event: { nativeEvent: { layout: { width: number; height: number } } }) => void;
    accessibilityLiveRegion?: 'none' | 'polite' | 'assertive' }>;
  export const Image: ComponentType<{ source: { uri: string }; style?: StyleProp<TextStyle>; accessible?: boolean }>;
  export const Text: ComponentType<{ children?: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number; maxFontSizeMultiplier?: number; accessibilityLiveRegion?: 'none' | 'polite' | 'assertive' }>;
  export class ScrollView extends Component<{ children?: ReactNode; style?: StyleProp<ViewStyle>; contentContainerStyle?: StyleProp<ViewStyle>; horizontal?: boolean; keyboardShouldPersistTaps?: 'always' | 'never' | 'handled'; showsHorizontalScrollIndicator?: boolean; contentOffset?: { x: number; y: number }; scrollEventThrottle?: number; onScroll?: (event: { nativeEvent: { contentOffset: { x: number; y: number }; contentSize: { width: number; height: number }; layoutMeasurement: { width: number; height: number } } }) => void; onLayout?: (event: { nativeEvent: { layout: { width: number; height: number } } }) => void; onContentSizeChange?: (width: number, height: number) => void }> {
    scrollToEnd(): void;
    scrollTo(place: { x?: number; y?: number; animated?: boolean }): void;
  }
  export const I18nManager: { isRTL: boolean };
  export const Pressable: ComponentType<{
    children?: ReactNode;
    style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
    onPress?: () => void;
    disabled?: boolean;
    focusable?: boolean;
    testID?: string;
    accessibilityRole?: 'button';
    accessibilityLabel?: string;
    accessibilityState?: { selected?: boolean; disabled?: boolean };
  }>;
  export interface TextInput {
    clear(): void;
  }
  export const TextInput: ForwardRefExoticComponent<{
    style?: StyleProp<TextStyle>;
    value?: string;
    defaultValue?: string;
    onChangeText?: (text: string) => void;
    onSubmitEditing?: () => void;
    multiline?: boolean;
    submitBehavior?: 'submit' | 'newline' | 'blurAndSubmit';
    placeholder?: string;
    placeholderTextColor?: string;
    keyboardAppearance?: 'light' | 'dark';
    autoFocus?: boolean;
    autoCapitalize?: 'none';
    autoCorrect?: boolean;
    keyboardType?: 'url';
    returnKeyType?: 'done';
    accessibilityLabel?: string;
    testID?: string;
  } & RefAttributes<TextInput>>;
  interface Subscription {
    remove(): void;
  }
  export const Keyboard: {
    addListener(event: 'keyboardDidShow' | 'keyboardDidHide', listener: (event: { endCoordinates: { height: number } }) => void): Subscription;
    dismiss(): void;
  };
  export const BackHandler: { addEventListener(event: 'hardwareBackPress', listener: () => boolean): Subscription };
  export const Alert: { alert(title: string, message?: string, buttons?: Array<{ text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }>, options?: { userInterfaceStyle?: 'light' | 'dark' }): void };
  export const AccessibilityInfo: { announceForAccessibility(text: string): void };
  export const StyleSheet: { create<T extends Record<string, ViewStyle | TextStyle>>(styles: T): T; hairlineWidth: number };
  export function useColorScheme(): 'light' | 'dark' | 'unspecified' | null | undefined;
  export function useWindowDimensions(): { width: number; height: number; scale: number; fontScale: number };
  export const Platform: { OS: 'ios' | 'android' | 'web' | 'windows' | 'macos' };
}

declare module 'react-native-webview' {
  import type { Component } from 'react';
  export interface WebViewMessageEvent { nativeEvent: { data: string } }
  export class WebView extends Component<Record<string, unknown>> {
    injectJavaScript(script: string): void;
    requestFocus(): void;
  }
}
