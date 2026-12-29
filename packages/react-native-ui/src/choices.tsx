import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, Switch as NativeSwitch, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from './context';
import { Field, type FieldProps } from './Field';
import { Tick } from './marks';
import { Text } from './Text';

export interface Option<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
}

export const Words = ({ label, description }: { label: string; description?: string }) => (
  <View style={{ flex: 1 }}>
    <Text>{label}</Text>
    {description ? <Text size="sm" tone="muted">{description}</Text> : null}
  </View>
);

interface RowProps {
  label: string;
  description?: string;
  disabled?: boolean;
  role: 'checkbox' | 'radio' | 'switch';
  checked: boolean | 'mixed';
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: (pressed: boolean) => ReactNode;
}

/** The whole row can be pressed, and a screen reader reads it as one control. */
export const ChoiceRow = ({ label, description, disabled, role, checked, onPress, style, testID, children }: RowProps) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    testID={testID}
    accessible
    accessibilityRole={role}
    accessibilityLabel={label}
    accessibilityHint={description}
    accessibilityState={{ checked, disabled: !!disabled }}
    style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 8, opacity: disabled ? 0.5 : 1 }, style]}
  >
    {({ pressed }: { pressed: boolean }) => children(pressed)}
  </Pressable>
);

interface ToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface CheckboxProps extends ToggleProps {
  /** Some of what it stands for is on, and some is off. */
  indeterminate?: boolean;
}

export function Box({ on, mixed, pressed }: { on: boolean; mixed?: boolean; pressed: boolean }) {
  const { colors, tones: { primary } } = useTheme();
  const filled = on || mixed;
  return (
    <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center', borderColor: filled ? primary.text : colors.fieldBorder, backgroundColor: filled ? primary.solid : pressed ? colors.fill : 'transparent' }}>
      {mixed ? <View style={{ width: 10, height: 2, backgroundColor: primary.onSolid }} /> : on ? <Tick color={primary.onSolid} size={20} /> : null}
    </View>
  );
}

export function Checkbox({ checked, indeterminate, onChange, ...row }: CheckboxProps) {
  return (
    <ChoiceRow {...row} role="checkbox" checked={indeterminate ? 'mixed' : checked} onPress={() => onChange(indeterminate ? true : !checked)}>
      {(pressed) => (
        <>
          <Box on={checked} mixed={indeterminate} pressed={pressed} />
          <Words {...row} />
        </>
      )}
    </ChoiceRow>
  );
}

/** The switch of the system, with a label beside it. */
export function Switch({ checked, onChange, ...row }: ToggleProps) {
  const { colors, tones: { primary } } = useTheme();
  // iOS 26 forgets a color that the knob gets before it is on the screen: a white one on a yellow switch could not be seen.
  const [isDrawn, setDrawn] = useState(Platform.OS !== 'ios');
  useEffect(() => {
    const later = setTimeout(() => setDrawn(true), 400);
    return () => clearTimeout(later);
  }, []);
  return (
    <ChoiceRow {...row} role="switch" checked={checked} onPress={() => onChange(!checked)}>
      {() => (
        <>
          <Words {...row} />
          <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <NativeSwitch value={checked} disabled={row.disabled} trackColor={{ false: colors.fieldBorder, true: primary.solid }} thumbColor={checked && isDrawn ? primary.onSolid : '#ffffff'} ios_backgroundColor={colors.fieldBorder} />
          </View>
        </>
      )}
    </ChoiceRow>
  );
}
export type SwitchProps = ToggleProps;

export interface RadioGroupProps<T extends string> extends FieldProps {
  options: ReadonlyArray<Option<T>>;
  value: T | null | undefined;
  onChange: (value: T) => void;
}

export const Dot = ({ on, pressed }: { on: boolean; pressed: boolean }) => {
  const { colors, tones: { primary } } = useTheme();
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center', borderColor: on ? primary.text : colors.fieldBorder, backgroundColor: pressed ? colors.fill : 'transparent' }}>
      {on ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: primary.text }} /> : null}
    </View>
  );
};

export function RadioGroup<T extends string>({ options, value, onChange, ...field }: RadioGroupProps<T>) {
  return (
    <Field {...field}>
      <View accessibilityRole="radiogroup" accessibilityLabel={field.label}>
        {options.map((option) => (
          <ChoiceRow key={option.value} label={option.label} description={option.description} disabled={field.disabled || option.disabled} role="radio" checked={option.value === value} onPress={() => onChange(option.value)}>
            {(pressed) => (
              <>
                <Dot on={option.value === value} pressed={pressed} />
                <Words {...option} />
              </>
            )}
          </ChoiceRow>
        ))}
      </View>
    </Field>
  );
}

export interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<Omit<Option<T>, 'description'>>;
  value: T;
  onChange: (value: T) => void;
  /** What the choice is about, for screen readers. */
  label?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function SegmentedControl<T extends string>({ options, value, onChange, label, disabled, style }: SegmentedControlProps<T>) {
  const { colors, mode, radius } = useTheme();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={[{ flexDirection: 'row', padding: 3, borderRadius: radius + 2, backgroundColor: colors.fill }, style]}>
      {/* Each gets the room its word needs, and an equal part of what is left. */}
      {options.map((option) => {
        const on = option.value === value;
        const off = disabled || option.disabled;
        return (
          <Pressable
            key={option.value}
            onPress={() => !on && onChange(option.value)}
            disabled={off}
            hitSlop={{ top: 5, bottom: 5 }}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: on, disabled: !!off }}
            style={{ flexGrow: 1, flexShrink: 1, minHeight: 38, paddingHorizontal: 8, paddingVertical: 6, alignItems: 'center', justifyContent: 'center', borderRadius: Math.max(0, radius - 1), opacity: off ? 0.5 : 1, backgroundColor: on ? (mode === 'dark' ? colors.background : colors.raised) : 'transparent' }}
          >
            <Text size="sm" weight={on ? 'bold' : 'medium'} style={{ textAlign: 'center' }}>{option.label}</Text>
            {/* As wide as in bold, so that nothing moves when another one is chosen. */}
            <Text size="sm" weight="bold" numberOfLines={1} style={{ opacity: 0, height: 0 }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
