import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, I18nManager, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { CheckBox } from './cells';
import type { DataGridLabels } from './labels';
import { Chevron, Cross, Tick } from './marks';
import type { Look } from './theme';

export function Button({ look: { colors, radius, bold }, label, onPress, strong, disabled, icon }: { look: Look; label: string; onPress: () => void; strong?: boolean; disabled?: boolean; icon?: ReactNode }) {
  const color = strong ? colors.onPrimary : colors.primaryText;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [sheet.button, { borderRadius: radius, backgroundColor: strong ? colors.primary : colors.fill, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 }]}
    >
      {icon}
      <Text style={[sheet.words, { color, ...bold, flexShrink: 1, textAlign: 'center' }]}>{label}</Text>
    </Pressable>
  );
}

/** One of several, or on and off. */
export function Choice({ look, label, on, onPress, role, icon }: { look: Look; label: string; on?: boolean; onPress: () => void; role: 'radio' | 'checkbox' | 'button'; icon?: ReactNode }) {
  const { colors } = look;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={role === 'button' ? undefined : { checked: !!on }}
      accessibilityLabel={label}
      style={({ pressed }) => [sheet.line, { backgroundColor: pressed ? colors.fill : undefined, borderRadius: look.radius }]}
    >
      {role === 'checkbox' && <CheckBox look={look} on={!!on} />}
      {icon}
      <Text style={[sheet.words, sheet.grow, { color: colors.text, ...look.font }]}>{label}</Text>
      {role === 'radio' && on && <Tick color={colors.primaryText} />}
    </Pressable>
  );
}

/** Fields begin where the language does, whatever is typed first. */
export const begin = () => ({ textAlign: I18nManager.isRTL ? 'right' : 'left' });

export function Input({ look: { dark, colors, radius, font }, wide, label, value, onChange, error, ...rest }: { look: Look; /** Shares its line with others. */ wide?: boolean; label: string; value: string; onChange: (text: string) => void; error?: string; placeholder?: string; keyboardType?: string; onSubmitEditing?: () => void }) {
  return (
    <View style={[sheet.input, wide && { flexBasis: 0 }]}>
      <Text style={{ color: colors.mutedText, fontSize: 13, ...font }}>{label}</Text>
      <TextInput
        {...rest}
        keyboardAppearance={dark ? 'dark' : 'light'}
        value={value}
        onChangeText={onChange}
        accessibilityLabel={error ? `${label}, ${error}` : label}
        placeholderTextColor={colors.mutedText}
        selectionColor={colors.primaryText}
        cursorColor={colors.primaryText}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="done"
        style={[sheet.field, begin(), { color: colors.text, borderColor: error ? colors.dangerText : colors.fieldBorder, borderRadius: radius, backgroundColor: colors.background, ...font }]}
      />
      {error && <Text accessibilityLiveRegion="polite" style={{ color: colors.dangerText, fontSize: 13, ...font }}>{error}</Text>}
    </View>
  );
}

interface SheetProps {
  look: Look;
  labels: DataGridLabels;
  /** `null`: closed. */
  page: { title: string; body: ReactNode; back?: () => void } | null;
  onClose: () => void;
  /** The window is gone, and the keyboard can open for something else. */
  onGone?: () => void;
  bottomInset: number;
  testID?: string;
}

/** A window from below. */
export function Sheet({ look, labels, page, onClose, onGone, bottomInset, testID }: SheetProps) {
  const { colors } = look;
  const { height } = useWindowDimensions();
  // The last page stays drawn while the window goes away.
  const kept = useRef(page);
  if (page) kept.current = page;
  const now = page ?? kept.current;
  const open = !!page;
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  // Not the window's own motion: on Android it can stop halfway.
  const progress = useRef(new Animated.Value(0)).current;
  const still = useRef(false);
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => void AccessibilityInfo.isReduceMotionEnabled?.().then((on) => (still.current = on), () => undefined), []);
  useEffect(() => {
    if (!shown) return undefined;
    const motion = Animated.timing(progress, { toValue: open ? 1 : 0, duration: still.current ? 0 : open ? 220 : 160, easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic), useNativeDriver: true });
    motion.start(({ finished }) => finished && !open && setShown(false));
    return () => motion.stop();
  }, [open, progress, shown]);
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !shown) gone.current?.();
    was.current = shown;
  }, [shown]);
  const back = now?.back;
  return (
    <Modal visible={shown} transparent animationType="none" statusBarTranslucent navigationBarTranslucent supportedOrientations={['portrait', 'landscape']} onRequestClose={back ?? onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay, opacity: progress }]} />
      <KeyboardAvoidingView behavior="padding" style={sheet.under}>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={labels.close} style={StyleSheet.absoluteFill} />
        <Animated.View
          testID={testID}
          accessibilityViewIsModal
          onAccessibilityEscape={back ?? onClose}
          pointerEvents={open ? 'auto' : 'none'}
          style={[sheet.sheet, { backgroundColor: colors.raised, maxHeight: height * 0.82, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [height * 0.4, 0] }) }], opacity: progress }]}
        >
          <View style={sheet.row}>
            {back && (
              <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={labels.back} style={sheet.icon}>
                <Chevron color={colors.text} left={!I18nManager.isRTL} />
              </Pressable>
            )}
            <Text accessibilityRole="header" numberOfLines={2} style={[sheet.name, { color: colors.text, ...look.bold }]}>{now?.title}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={labels.close} style={sheet.icon}>
              <Cross color={colors.mutedText} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[sheet.content, { paddingBottom: 12 + bottomInset }]}>{now?.body}</ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Shared by the windows and the toolbar. */
export const sheet = StyleSheet.create({
  under: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 520, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  content: { paddingHorizontal: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center' },
  name: { flex: 1, fontSize: 18, paddingHorizontal: 14, paddingVertical: 12, textAlign: 'auto' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: 8, paddingVertical: 8 },
  words: { fontSize: 16 },
  grow: { flex: 1 },
  pair: { flexDirection: 'row', gap: 10 },
  input: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 100, gap: 4 },
  field: { minHeight: 46, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16 },
  button: { minHeight: 46, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  icon: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
