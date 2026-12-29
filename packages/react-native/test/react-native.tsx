// Stands in for react-native, which this repo does not install: enough of it to press the bars' buttons.
import { forwardRef, useEffect, useImperativeHandle, useRef, type ReactNode } from 'react';

type Props = Record<string, any> & { children?: ReactNode };
const flat = (style: any): any => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style || {});

/** What a bar measures: its own width, and that of what scrolls in it. Nothing is measured while the screen has no width. */
export const measured = { screen: 0, content: 0, button: 45 };
export const View = ({ children, testID, accessibilityLabel, onLayout, style }: Props) => {
  useEffect(() => {
    if (measured.screen) onLayout?.({ nativeEvent: { layout: { width: style ? measured.screen : measured.button, height: 48 } } });
  }, []);
  return <div data-testid={testID} aria-label={accessibilityLabel}>{children}</div>;
};
export const I18nManager = { isRTL: false };
/** What the last ScrollView was given, and where it was sent. */
export const scroller = { props: {} as Props, sent: [] as any[] };
export const ScrollView = forwardRef(({ children, ...props }: Props, ref) => {
  const { onContentSizeChange } = (scroller.props = props);
  useImperativeHandle(ref, () => ({ scrollTo: (place: any) => scroller.sent.push(place), scrollToEnd: () => undefined }));
  useEffect(() => {
    if (measured.screen) onContentSizeChange?.(measured.content, 44);
  }, []);
  return <div>{children}</div>;
});
export const Text = ({ children }: Props) => <span>{children}</span>;
export const Image = ({ source, style }: Props) => <img alt="" src={source.uri} data-tint={flat(style).tintColor} />;
export const Pressable = ({ children, onPress, disabled, accessibilityLabel, accessibilityState }: Props) => (
  <button type="button" onClick={onPress} disabled={disabled} aria-label={accessibilityLabel} aria-pressed={!!accessibilityState?.selected}>
    {children}
  </button>
);
export const TextInput = forwardRef(({ defaultValue, onChangeText, onSubmitEditing, accessibilityLabel, placeholder, keyboardAppearance }: Props, ref) => {
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({ clear: () => (input.current!.value = '') }));
  return (
    <input
      ref={input}
      defaultValue={defaultValue}
      aria-label={accessibilityLabel}
      placeholder={placeholder}
      data-keyboard={keyboardAppearance}
      onChange={(event) => onChangeText(event.target.value)}
      onKeyDown={(event) => event.key === 'Enter' && onSubmitEditing?.()}
    />
  );
});
export const StyleSheet = { create: <T,>(styles: T) => styles, hairlineWidth: 1 };
export const AccessibilityInfo = { announceForAccessibility: (text: string) => system.announced.push(text) };
export const Platform = { OS: 'ios' };
export const useWindowDimensions = () => ({ width: 390, height: 800, scale: 3, fontScale: 1 });
export const system = { scheme: 'light' as 'light' | 'dark', announced: [] as string[], asked: [] as unknown[], back: null as null | (() => boolean) };
export const useColorScheme = () => system.scheme;
export const Keyboard = { dismiss() {}, addListener: () => ({ remove() {} }) };
export const BackHandler = {
  addEventListener: (_: string, listener: () => boolean) => {
    system.back = listener;
    return { remove: () => (system.back = null) };
  },
};
/** Answers with the last button, which is the one that does it. */
export const Alert = { alert: (_title: string, _message: unknown, buttons: Array<{ onPress?: () => void }>, options?: { userInterfaceStyle?: string }) => {
  system.asked.push(options?.userInterfaceStyle);
  buttons[buttons.length - 1].onPress?.();
} };
