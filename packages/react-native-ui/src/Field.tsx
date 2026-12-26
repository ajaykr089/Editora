import { forwardRef, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, I18nManager, Platform, Pressable, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { useUI, type UILabels } from './context';
import { fieldColors, Frame, type FieldLook } from './frame';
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

export function Field({ label, description, error, required, disabled, style, floatingLabel, children }: FieldProps & Pick<FieldLook, 'floatingLabel'> & { children: ReactNode }) {
  const before = useRef(error);
  useEffect(() => {
    // Android reads the live region below by itself.
    if (error && error !== before.current && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(error);
    before.current = error;
  }, [error]);
  return (
    <View style={[{ gap: 6 }, disabled && { opacity: 0.5 }, style]}>
      {label && !floatingLabel ? (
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
  field: FieldProps & FieldLook;
  /** What is chosen. */
  text?: string;
  placeholder: string;
  open: boolean;
  onPress: () => void;
  testID?: string;
}

/** Looks like a field, and opens a list, a calendar or a clock. */
export function Trigger({ field, text, placeholder, open, onPress, testID }: TriggerProps) {
  const { theme, labels } = useUI();
  const { variant, shape, floatingLabel, label, required, error } = field;
  const resting = floatingLabel && label && !text && !open;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={field.disabled}
      {...spoken(field, labels)}
      accessibilityRole="combobox"
      accessibilityValue={{ text: text || placeholder }}
      accessibilityState={{ expanded: open, disabled: !!field.disabled }}
    >
      {({ pressed }: { pressed: boolean }) => {
        const tint = fieldColors(theme, variant, pressed);
        return (
          <Frame look={{ variant, shape, floatingLabel }} {...{ label, required, error, pressed }} active={!!floatingLabel && open} filled={!!text} padding={9} gap={12}>
            <Text style={{ flex: 1, ...(text ? {} : { color: tint.placeholder }) }}>{text || (resting ? '' : placeholder)}</Text>
            <Chevron color={tint.muted} direction="down" />
          </Frame>
        );
      }}
    </Pressable>
  );
}

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'editable'>, FieldProps, FieldLook {
  icon?: Icon;
  /** At the end of the field, such as a unit or a button. */
  trailing?: ReactNode;
}

export const TextField = forwardRef<TextInput, TextFieldProps>(function TextField({ label, description, error, required, disabled, style, variant, shape, floatingLabel, icon, trailing, multiline, secureTextEntry, onFocus, onBlur, onChangeText, placeholder, ...input }, ref) {
  const { theme, labels } = useUI();
  const { colors, tones } = theme;
  const tint = fieldColors(theme, variant);
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const [typed, setTyped] = useState(!!input.defaultValue);
  // An icon stands where the label would rest.
  const filled = !!icon || (input.value === undefined ? typed : !!input.value);
  return (
    <Field {...{ label, description, error, required, disabled, style, floatingLabel }}>
      <Frame look={{ variant, shape, floatingLabel }} {...{ label, required, error, filled, multiline }} active={focused} padding={2} gap={8}>
        {drawIcon(icon, tint.muted, 20)}
        <TextInput
          {...spoken({ label, description, error, required }, labels)}
          placeholder={floatingLabel && label && !focused && !filled ? undefined : placeholder}
          placeholderTextColor={tint.placeholder}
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
          onChangeText={(text: string) => {
            setTyped(!!text);
            onChangeText?.(text);
          }}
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
      </Frame>
    </Field>
  );
});
