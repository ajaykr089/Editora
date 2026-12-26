import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { mix } from './color';
import { useUI } from './context';
import { drawIcon, type Icon } from './marks';
import { fontOf } from './Text';
import type { Theme, Tone } from './theme';

export type ButtonVariant = 'solid' | 'soft' | 'outline' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';
const SIZES = { sm: [36, 12, 14, 16], md: [44, 16, 16, 20], lg: [52, 20, 18, 22] } as const;

interface Common {
  onPress?: () => void;
  variant?: ButtonVariant;
  tone?: Tone;
  size?: ButtonSize;
  disabled?: boolean;
  /** Shows that something is going on, and ignores presses. */
  loading?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

function look({ tones, colors }: Theme, variant: ButtonVariant, tone: Tone, pressed: boolean) {
  const { solid, onSolid, soft, text } = tones[tone];
  if (variant === 'solid') return { color: onSolid, backgroundColor: pressed ? mix(solid, onSolid, 0.14) : solid, borderColor: 'transparent' };
  const under = variant === 'soft' ? (pressed ? mix(soft, solid, 0.12) : soft) : pressed ? colors.fill : 'transparent';
  return { color: text, backgroundColor: under, borderColor: variant === 'outline' ? colors.fieldBorder : 'transparent' };
}

function Base({ variant = 'solid', tone = 'primary', size = 'md', disabled, loading, style, label, square, children, ...rest }: Common & { label?: string; square?: boolean; children: (color: string, size: number) => ReactNode }) {
  const { theme, labels } = useUI();
  const [height, padding, , icon] = SIZES[size];
  const slop = Math.max(0, Math.ceil((48 - height) / 2));
  return (
    <Pressable
      {...rest}
      disabled={disabled || loading}
      hitSlop={square ? slop : { top: slop, bottom: slop }}
      accessibilityRole="button"
      // Not as the value: Android goes on reading a value aloud after it is taken away.
      accessibilityLabel={loading && label ? `${label}, ${labels.loading}` : label}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      style={({ pressed }: { pressed: boolean }) => {
        const { backgroundColor, borderColor } = look(theme, variant, tone, pressed);
        return [
          { minHeight: height, minWidth: height, paddingHorizontal: square ? 0 : padding, paddingVertical: square ? 0 : 6, borderRadius: theme.radius, borderWidth: 1, alignItems: 'center', justifyContent: 'center', backgroundColor, borderColor, opacity: disabled ? 0.45 : 1 },
          style,
        ];
      }}
    >
      {({ pressed }: { pressed: boolean }) => {
        const { color } = look(theme, variant, tone, pressed);
        // What is hidden keeps its place, so that the button does not change its width.
        return (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, opacity: loading ? 0 : 1 }}>{children(color, icon)}</View>
            {loading ? <ActivityIndicator size="small" color={color} style={{ position: 'absolute' }} /> : null}
          </>
        );
      }}
    </Pressable>
  );
}

export interface ButtonProps extends Common {
  children: string;
  /** Before the text. A function gets the fitting `color` and `size`. */
  icon?: Icon;
  /** After the text. */
  trailingIcon?: Icon;
  accessibilityLabel?: string;
}

export function Button({ children, icon, trailingIcon, accessibilityLabel, ...props }: ButtonProps) {
  const { theme } = useUI();
  return (
    <Base {...props} label={accessibilityLabel ?? children}>
      {(color, size) => (
        <>
          {drawIcon(icon, color, size)}
          <Text style={[fontOf(theme, 'medium'), { color, fontSize: SIZES[props.size ?? 'md'][2], textAlign: 'center', flexShrink: 1 }]}>{children}</Text>
          {drawIcon(trailingIcon, color, size)}
        </>
      )}
    </Base>
  );
}

export interface IconButtonProps extends Common {
  icon: Icon;
  /** What a screen reader says. */
  label: string;
}

export const IconButton = ({ icon, variant = 'ghost', tone = 'neutral', ...props }: IconButtonProps) => (
  <Base {...props} variant={variant} tone={tone} square>
    {(color, size) => drawIcon(icon, color, size)}
  </Base>
);
