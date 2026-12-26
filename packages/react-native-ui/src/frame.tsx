import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, I18nManager, View, type ViewStyle } from 'react-native';
import { mix, readable } from './color';
import { useReducedMotion, useTheme } from './context';
import { Text } from './Text';
import type { Theme } from './theme';

/** How a field is drawn. The names and looks are the ones of the web kit. */
export interface FieldLook {
  /** `outlined` (the default) has a border, `filled` a grey background, `underlined` only a line below, `soft` a tint of the primary color. */
  variant?: 'outlined' | 'filled' | 'underlined' | 'soft';
  /** `pill` has round ends, like a search bar. An underlined field has no corners to round. */
  shape?: 'default' | 'pill';
  /** The label rests in the field, and moves out of the way on focus or with a value: into the border of an outlined field, to the top of the others. */
  floatingLabel?: boolean;
}

/** The fill of a field, and colors that can be read on it. */
export function fieldColors({ colors, tones }: Theme, variant: FieldLook['variant'], pressed = false) {
  const plain = { outlined: colors.background, underlined: 'transparent', filled: colors.fill, soft: tones.primary.soft }[variant ?? 'outlined'];
  const fill = !pressed ? plain : plain === 'transparent' || plain === colors.background ? colors.fill : mix(plain, colors.text, 0.08);
  const on = (color: string) => (fill === 'transparent' ? color : readable(color, colors.text, [fill]));
  return { fill, placeholder: on(colors.placeholder), muted: on(colors.mutedText), primary: on(tones.primary.text), danger: on(tones.danger.text) };
}

interface FrameProps {
  look: FieldLook;
  label?: string;
  required?: boolean;
  error?: string;
  /** Has the focus, or its list is open. */
  active: boolean;
  /** Something is where the label would rest. */
  filled: boolean;
  pressed?: boolean;
  multiline?: boolean;
  /** From the edge to the content, border included. */
  padding: number;
  gap: number;
  children: ReactNode;
}

/** The border, background and floating label around the content of a field. */
export function Frame({ look, label, required, error, active, filled, pressed, multiline, padding, gap, children }: FrameProps) {
  const theme = useTheme();
  const { colors, tones } = theme;
  const { variant = 'outlined' } = look;
  const floats = !!look.floatingLabel && !!label;
  const up = active || filled;
  const inside = floats && variant !== 'outlined';
  const notched = floats && !inside;
  const tint = fieldColors(theme, variant, pressed);
  // Material's filled field and the underlined one have a line below instead of a border.
  const line = variant === 'underlined' || (variant === 'filled' && inside);
  const idle = line || variant === 'outlined' ? colors.fieldBorder : variant === 'soft' ? mix(tones.primary.soft, tones.primary.solid, 0.28) : 'transparent';
  const edge = error ? tones.danger.text : active ? tones.primary.text : idle;
  const thick = error || active ? 2 : 1;
  const round = look.shape === 'pill' ? 24 : theme.radius;
  // The gap for the label starts where the corner ends.
  const corner = Math.max(8, round);
  const side = variant === 'underlined' ? 0 : notched ? corner + 4 : look.shape === 'pill' ? 16 : 12;
  const least = inside ? 56 : 48;

  const border: ViewStyle = line
    ? { borderBottomWidth: thick, borderBottomColor: edge, borderTopStartRadius: variant === 'filled' ? Math.min(round, 16) : 0, borderTopEndRadius: variant === 'filled' ? Math.min(round, 16) : 0, paddingHorizontal: side, paddingTop: padding, paddingBottom: padding - thick }
    : { borderWidth: thick, borderColor: notched ? 'transparent' : edge, borderRadius: round, paddingHorizontal: side - thick, paddingVertical: padding - thick };
  if (inside) border.paddingTop = (border.paddingTop ?? border.paddingVertical) + 16;

  return (
    <View style={{ flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center', gap, minHeight: least, backgroundColor: tint.fill, ...border }}>
      {notched ? <Notch {...{ edge, thick, round, corner }} label={up ? caption(label, required) : undefined} /> : null}
      {floats ? (
        <FloatingLabel
          text={caption(label, required)}
          up={up}
          color={error ? tint.danger : active ? tint.primary : up ? tint.muted : tint.placeholder}
          start={side - (line ? 0 : thick)}
          // The line of the border runs through the middle of a label that sits in it.
          top={inside ? 16 - (line ? 0 : thick) : -thick / 2}
          rest={multiline ? (inside ? 14 : 24) : inside ? least / 2 - 16 : least / 2}
        />
      ) : null}
      {children}
    </View>
  );
}

const caption = (label: string, required?: boolean) => (required ? `${label} *` : label);

/** The control carries the label already. */
const SILENT = { accessible: false, importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true, pointerEvents: 'none' } as const;

/** A border in three parts, so the gap is a real one: whatever is behind the field shows through, not a patch of one color. The parts stay when the label leaves: Android lost some of them when they were swapped for a single box. */
function Notch({ edge, thick, round, corner, label }: { edge: string; thick: number; round: number; corner: number; label?: string }) {
  const sides = { borderColor: edge, borderBottomWidth: thick };
  return (
    <View {...SILENT} style={{ position: 'absolute', top: -thick, bottom: -thick, start: -thick, end: -thick, flexDirection: 'row' }}>
      <View style={{ ...sides, width: corner, borderTopWidth: thick, borderStartWidth: thick, borderTopStartRadius: round, borderBottomStartRadius: round }} />
      <View style={{ ...sides, flexShrink: 1, paddingHorizontal: label ? 4 : 0 }}>
        <Text size="xs" numberOfLines={1} style={{ opacity: 0, height: 0 }}>{label}</Text>
      </View>
      <View style={{ ...sides, flexGrow: 1, minWidth: corner, borderTopWidth: thick, borderEndWidth: thick, borderTopEndRadius: round, borderBottomEndRadius: round }} />
    </View>
  );
}

/** Drawn small where it goes, and moved back to where it rests: 12 and 16 are the sizes of the label and of the text. */
function FloatingLabel({ text, up, color, start, top, rest }: { text: string; up: boolean; color: string; start: number; top: number; rest: number }) {
  const still = useReducedMotion();
  const place = useRef(new Animated.Value(up ? 1 : 0)).current;
  const first = useRef(true);
  const [height, setHeight] = useState(16);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const motion = Animated.timing(place, { toValue: up ? 1 : 0, duration: still ? 0 : 150, useNativeDriver: true });
    motion.start();
    return () => motion.stop();
  }, [up, still, place]);
  const between = (from: number, to: number) => place.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return (
    <Animated.View
      {...SILENT}
      onLayout={(event: { nativeEvent: { layout: { height: number } } }) => setHeight(event.nativeEvent.layout.height)}
      // At rest it is drawn a third larger, so it gets less room.
      style={{ position: 'absolute', zIndex: 1, start, top: top - height / 2, maxWidth: up ? '100%' : '75%', transformOrigin: I18nManager.isRTL ? 'right center' : 'left center', transform: [{ translateY: between(rest, 0) }, { scale: between(16 / 12, 1) }] }}
    >
      <Text size="xs" numberOfLines={1} style={{ color }}>{text}</Text>
    </Animated.View>
  );
}
