/** What the bars and the comments are made of. */
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { EditorController } from './controller';
import { ICONS } from './icons.generated';
import { useEditorTheme } from './useEditora';

// Made once: a new source object would load the picture again on every render.
const IMAGES = Object.fromEntries(
  Object.entries(ICONS).map(([name, png]) => [name, { uri: `data:image/png;base64,${png}` }]),
) as Record<keyof typeof ICONS, { uri: string }>;

export interface BarColors {
  background: string;
  border: string;
  text: string;
  mutedText: string;
  activeBackground: string;
  activeText: string;
}

const LIGHT: BarColors = { background: '#f4f4f5', border: '#d4d4d8', text: '#18181b', mutedText: '#52525b', activeBackground: '#dbeafe', activeText: '#1d4ed8' };
const DARK: BarColors = { background: '#27272a', border: '#3f3f46', text: '#fafafa', mutedText: '#a1a1aa', activeBackground: '#1e3a8a', activeText: '#dbeafe' };

export interface BarProps {
  editor: EditorController;
  /** Replaces some of the colors of the theme in use, and of `barColors`. */
  colors?: Partial<BarColors>;
}

export function useColors({ editor, colors }: BarProps): BarColors {
  const own = useSyncExternalStore(editor.subscribe, editor.getBarColors, editor.getBarColors);
  return { ...(useEditorTheme(editor) === 'dark' ? DARK : LIGHT), ...own, ...colors };
}

export function Button({
  children, icon, caption, label, onPress, active, colors, disabled,
}: {
  children?: ReactNode;
  icon?: keyof typeof ICONS;
  /** Shown beside the icon. */
  caption?: string;
  label: string;
  onPress: () => void;
  active?: boolean;
  colors: BarColors;
  disabled?: boolean;
}) {
  const color = active ? colors.activeText : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      // Taking the focus would close the keyboard and drop the selection.
      focusable={false}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      style={({ pressed }) => [
        styles.button,
        active && { backgroundColor: colors.activeBackground },
        pressed && { opacity: 0.5 },
        disabled && { opacity: 0.35 },
      ]}
    >
      {icon ? (
        <>
          <Image source={IMAGES[icon]} style={[styles.icon, { tintColor: color }]} accessible={false} />
          {caption ? <Text style={[styles.caption, { color }]} maxFontSizeMultiplier={1.4}>{caption}</Text> : null}
        </>
      ) : typeof children === 'string' ? (
        <Text style={[textStyle, { color }]} maxFontSizeMultiplier={1.4}>{children}</Text>
      ) : (
        children
      )}
    </Pressable>
  );
}

export function Bar({ colors, children, onWidth }: { colors: BarColors; children: ReactNode; onWidth?: (width: number) => void }) {
  return <View onLayout={onWidth && (({ nativeEvent }) => onWidth(nativeEvent.layout.width))} style={[styles.bar, { backgroundColor: colors.background, borderTopColor: colors.border }]}>{children}</View>;
}

export const initials = (label: string) => {
  const words = label.split(/\s+/).filter(Boolean).map((word) => [...word][0].toUpperCase());
  return words.length > 1 ? words[0] + words[words.length - 1] : words[0] ?? '';
};

/** A picture, or the first letters of the name. */
export function Avatar({ name, image, colors }: { name: string; image?: string; colors: BarColors }) {
  return image ? (
    <Image source={{ uri: image }} style={styles.avatar} accessible={false} />
  ) : (
    <View style={[styles.avatar, { backgroundColor: colors.activeBackground }]}>
      <Text style={{ color: colors.activeText, fontWeight: '600' }} maxFontSizeMultiplier={1.2}>{initials(name)}</Text>
    </View>
  );
}

export const textStyle = { fontSize: 17 };

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 4, borderTopWidth: StyleSheet.hairlineWidth },
  button: { flexDirection: 'row', minWidth: 44, height: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  icon: { width: 22, height: 22 },
  caption: { fontSize: 15, marginStart: 6 },
  avatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});

/**
 * A text field that keeps its own text: with React Native writing `value` back into it, letters typed quickly can be
 * lost. `value` is what it starts with; later only emptying it reaches the field.
 */
export function Field({ editor, value = '', onChangeText, ...props }: ComponentProps<typeof TextInput> & { editor: EditorController }) {
  const keyboardAppearance = useEditorTheme(editor);
  const [start] = useState(value);
  const typed = useRef(value);
  const input = useRef<TextInput>(null);
  useEffect(() => {
    if (value || !typed.current) return;
    typed.current = '';
    input.current?.clear();
  }, [value]);
  return (
    <TextInput
      keyboardAppearance={keyboardAppearance}
      {...props}
      ref={input}
      defaultValue={start}
      onChangeText={(text) => {
        typed.current = text;
        onChangeText?.(text);
      }}
    />
  );
}
