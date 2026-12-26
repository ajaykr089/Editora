import { forwardRef, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, I18nManager, Platform, Pressable, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { useUI, type UILabels } from './context';
import { Chevron, drawIcon, type Icon } from './marks';
import { fontOf, Text } from './Text';

export interface FieldProps {
  label?: string;
  description?: string;
  /** Shown in place of the description, and read aloud when it appears. */
  error?: string;
  required?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** What a screen reader says about a field, besides its value. */
export const spoken = ({ label, description, error, required }: FieldProps, labels: UILabels) => ({
  accessibilityLabel: label && (required ? `${label}, ${labels.required}` : label),
  accessibilityHint: error || description,
});

export function Field({ label, description, error, required, disabled, style, children }: FieldProps & { children: ReactNode }) {
  const before = useRef(error);
  useEffect(() => {
    // Android reads the live region below by itself.
    if (error && error !== before.current && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(error);
    before.current = error;
  }, [error]);
  return (
    <View style={[{ gap: 6 }, disabled && { opacity: 0.5 }, style]}>
      {label ? (
        // The control carries the label already.
        <Text size="sm" weight="medium" accessible={false} importantForAccessibility="no" accessibilityElementsHidden>
          {label}
          {required ? <Text size="sm" tone="danger"> *</Text> : null}
        </Text>
      ) : null}
      {children}
      {error || description ? <Text size="sm" tone={error ? 'danger' : 'muted'} accessibilityLiveRegion={error ? 'polite' : 'none'}>{error || description}</Text> : null}
    </View>
  );
}

interface TriggerProps {
  field: FieldProps;
  /** What is chosen. */
  text?: string;
  placeholder: string;
  open: boolean;
  onPress: () => void;
  testID?: string;
}

/** Looks like a field, and opens a list, a calendar or a clock. */
export function Trigger({ field, text, placeholder, open, onPress, testID }: TriggerProps) {
  const { theme: { colors, radius, tones }, labels } = useUI();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={field.disabled}
      {...spoken(field, labels)}
      accessibilityRole="combobox"
      accessibilityValue={{ text: text || placeholder }}
      accessibilityState={{ expanded: open, disabled: !!field.disabled }}
      style={({ pressed }: { pressed: boolean }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: field.error ? 11 : 12, paddingVertical: field.error ? 7 : 8, borderRadius: radius, borderWidth: field.error ? 2 : 1, borderColor: field.error ? tones.danger.text : colors.fieldBorder, backgroundColor: pressed ? colors.fill : colors.background })}
    >
      <Text style={{ flex: 1, ...(text ? {} : { color: colors.placeholder }) }}>{text || placeholder}</Text>
      <Chevron color={colors.mutedText} direction="down" />
    </Pressable>
  );
}

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'editable'>, FieldProps {
  icon?: Icon;
  /** At the end of the field, such as a unit or a button. */
  trailing?: ReactNode;
}

export const TextField = forwardRef<TextInput, TextFieldProps>(function TextField({ label, description, error, required, disabled, style, icon, trailing, multiline, secureTextEntry, onFocus, onBlur, ...input }, ref) {
  const { theme, labels } = useUI();
  const { colors, tones, radius } = theme;
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const edge = error ? tones.danger.text : focused ? tones.primary.text : colors.fieldBorder;
  return (
    <Field {...{ label, description, error, required, disabled, style }}>
      <View style={{ flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center', gap: 8, minHeight: 48, paddingHorizontal: 11, paddingVertical: 1, borderRadius: radius, borderWidth: 1, borderColor: edge, backgroundColor: colors.background, ...(focused || error ? { borderWidth: 2, paddingHorizontal: 10, paddingVertical: 0 } : {}) }}>
        {drawIcon(icon, colors.mutedText, 20)}
        <TextInput
          {...spoken({ label, description, error, required }, labels)}
          placeholderTextColor={colors.placeholder}
          selectionColor={tones.primary.text}
          cursorColor={tones.primary.text}
          keyboardAppearance={theme.mode}
          textAlign={I18nManager.isRTL ? 'right' : undefined}
          {...input}
          ref={ref}
          editable={!disabled}
          accessibilityState={{ disabled: !!disabled }}
          multiline={multiline}
          secureTextEntry={secureTextEntry && !shown}
          onFocus={(event: unknown) => {
            setFocused(true);
            onFocus?.(event as never);
          }}
          onBlur={(event: unknown) => {
            setFocused(false);
            onBlur?.(event as never);
          }}
          style={[fontOf(theme), { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 10, paddingHorizontal: 0 }, multiline && { minHeight: 96, textAlignVertical: 'top' }]}
        />
        {secureTextEntry ? (
          <Pressable onPress={() => setShown(!shown)} hitSlop={12} accessibilityRole="button" disabled={disabled}>
            <Text size="sm" weight="medium" tone="primary">{shown ? labels.hide : labels.show}</Text>
          </Pressable>
        ) : null}
        {trailing}
      </View>
    </Field>
  );
});
