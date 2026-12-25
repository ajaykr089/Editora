import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Image, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion, useTheme, useUI } from './context';
import { Chevron, Cross, drawIcon, type Icon } from './marks';
import { Text } from './Text';
import type { Tone } from './theme';

interface Styled {
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface BadgeProps extends Styled {
  children: string | number;
  tone?: Tone;
  variant?: 'soft' | 'solid' | 'outline';
}

export function Badge({ children, tone = 'neutral', variant = 'soft', style, testID }: BadgeProps) {
  const { colors, tones } = useTheme();
  const { solid, onSolid, soft, text } = tones[tone];
  return (
    <View testID={testID} style={[{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1, borderColor: variant === 'outline' ? colors.fieldBorder : 'transparent', backgroundColor: variant === 'solid' ? solid : variant === 'soft' ? soft : 'transparent' }, style]}>
      <Text size="xs" weight="medium" style={{ color: variant === 'solid' ? onSolid : text }}>{children}</Text>
    </View>
  );
}

export interface AvatarProps extends Styled {
  /** The person's name: read aloud, and shown as initials when there is no picture. */
  name: string;
  /** Address of the picture. */
  src?: string | null;
  size?: number;
  tone?: Tone;
}

/** The first letters of the first and last word. Whole characters, so that an emoji or accent is not cut. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = (word?: string) => (word ? Array.from(word)[0] : '');
  return (first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : '')).toUpperCase();
}

export function Avatar({ name, src, size = 40, tone = 'primary', style, testID }: AvatarProps) {
  const { tones } = useTheme();
  const [failed, setFailed] = useState<string>();
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={name} style={[{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: tones[tone].soft }, style]}>
      {src && src !== failed ? (
        <Image source={{ uri: src }} onError={() => setFailed(src)} style={{ width: size, height: size }} />
      ) : (
        <Text weight="medium" allowFontScaling={false} style={{ color: tones[tone].text, fontSize: size * 0.4, lineHeight: size * 0.52 }}>{initialsOf(name)}</Text>
      )}
    </View>
  );
}

export interface CardProps extends Styled {
  children?: ReactNode;
  /** Makes the whole card a button. Give it a `label` then. */
  onPress?: () => void;
  label?: string;
}

export function Card({ children, onPress, label, style, testID }: CardProps) {
  const { colors, radius } = useTheme();
  const look = { padding: 16, gap: 12, borderRadius: radius + 4, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface };
  if (!onPress) return <View testID={testID} style={[look, style]}>{children}</View>;
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }: { pressed: boolean }) => [look, pressed && { backgroundColor: colors.fill }, style]}>
      {children}
    </Pressable>
  );
}

export const Separator = ({ style, testID }: Styled) => <View testID={testID} style={[{ height: StyleSheet.hairlineWidth, backgroundColor: useTheme().colors.border }, style]} />;

export interface ListItemProps extends Styled {
  title: string;
  description?: string;
  /** Before the text, such as an icon or an avatar. */
  leading?: Icon;
  /** After the text: a value as text, or a component. */
  trailing?: ReactNode;
  onPress?: () => void;
  tone?: Tone;
  disabled?: boolean;
}

export function ListItem({ title, description, leading, trailing, onPress, tone = 'neutral', disabled, style, testID }: ListItemProps) {
  const { colors, tones } = useTheme();
  const content = (
    <>
      {drawIcon(leading, tones[tone].text, 22)}
      <View style={{ flex: 1 }}>
        <Text tone={tone}>{title}</Text>
        {description ? <Text size="sm" tone="muted">{description}</Text> : null}
      </View>
      {typeof trailing === 'string' || typeof trailing === 'number' ? <Text tone="muted">{trailing}</Text> : trailing ? <View>{trailing}</View> : null}
      {onPress && trailing === undefined ? <Chevron color={colors.mutedText} direction="forward" /> : null}
    </>
  );
  const row = { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16, paddingVertical: 10, opacity: disabled ? 0.5 : 1 };
  if (!onPress) return <View testID={testID} style={[row, style]}>{content}</View>;
  return (
    <Pressable testID={testID} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} style={({ pressed }: { pressed: boolean }) => [row, pressed && { backgroundColor: colors.fill }, style]}>
      {content}
    </Pressable>
  );
}

export interface AlertProps extends Styled {
  title?: string;
  children?: ReactNode;
  tone?: Tone;
  icon?: Icon;
  /** Buttons under the text. */
  actions?: ReactNode;
  /** Shows a button that closes it. */
  onClose?: () => void;
}

/** A message in the page. For a question that stops everything, use `Dialog`. */
export function Alert({ title, children, tone = 'info', icon, actions, onClose, style, testID }: AlertProps) {
  const { theme: { tones, radius }, labels } = useUI();
  const { soft, text } = tones[tone];
  return (
    <View testID={testID} accessibilityRole="alert" accessibilityLiveRegion="polite" style={[{ flexDirection: 'row', gap: 12, padding: 14, borderRadius: radius + 2, borderWidth: 1, borderColor: text, backgroundColor: soft }, style]}>
      {drawIcon(icon, text, 20)}
      <View style={{ flex: 1, gap: 4 }}>
        {title ? <Text weight="bold" style={{ color: text }}>{title}</Text> : null}
        {typeof children === 'string' ? <Text size="sm">{children}</Text> : children}
        {actions ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>{actions}</View> : null}
      </View>
      {onClose ? (
        <Pressable onPress={onClose} hitSlop={14} accessibilityRole="button" accessibilityLabel={labels.close} style={{ alignSelf: 'flex-start' }}>
          <Cross color={text} size={20} />
        </Pressable>
      ) : null}
    </View>
  );
}

export interface ProgressProps extends Styled {
  /** From 0 to 1. */
  value: number;
  /** What is going on, for screen readers. */
  label: string;
  tone?: Tone;
}

export function Progress({ value, label, tone = 'primary', style, testID }: ProgressProps) {
  const { colors, tones } = useTheme();
  const percent = Math.round(Math.min(1, Math.max(0, value || 0)) * 100);
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: percent }} style={[{ height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.fill }, style]}>
      <View style={{ width: `${percent}%`, height: '100%', borderRadius: 4, backgroundColor: tones[tone].text }} />
    </View>
  );
}

export interface SkeletonProps extends Styled {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
}

/** Stands where something is being loaded. Screen readers pass over it. */
export function Skeleton({ width = '100%', height = 16, radius = 6, style, testID }: SkeletonProps) {
  const { colors } = useTheme();
  const still = useReducedMotion();
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (still) return opacity.setValue(1);
    const to = (toValue: number) => Animated.timing(opacity, { toValue, duration: 800, useNativeDriver: true });
    const pulse = Animated.loop(Animated.sequence([to(0.45), to(1)]));
    pulse.start();
    return () => pulse.stop();
  }, [opacity, still]);
  return <Animated.View testID={testID} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width, height, borderRadius: radius, backgroundColor: colors.fill, opacity }, style]} />;
}
