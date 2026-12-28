import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Alert, I18nManager, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { isStrayBack } from './back';
import { Icon } from './icons';
import { isEmpty, type Drawing } from './model';
import { Signature, type SignatureHandle } from './Signature';
import { SignaturePad, type SignatureControl } from './SignaturePad';
import { LABELS, useMode, useSignatureTheme, type SignatureLabels, type SignatureMode, type SignatureTheme } from './theme';

// From right to left, iOS puts a text in English at the left. `left` means the start there.
const atStart = () => (Platform.OS === 'ios' && I18nManager.isRTL ? ({ textAlign: 'left' } as const) : undefined);

export interface SignatureFieldProps {
  value?: Drawing | null;
  /** With "Done", and with `null` when the signature is removed. */
  onChange: (drawing: Drawing | null) => void;
  /** Above the field. */
  label?: string;
  /** Below the field, and read out when it appears. */
  error?: string;
  disabled?: boolean;
  /** On the pad. Default: `['type', 'undo', 'clear']`. */
  controls?: readonly SignatureControl[];
  colors?: readonly string[];
  penColor?: string;
  penWidth?: number | readonly [thin: number, thick: number];
  /** Of the field, not the pad. Default: 120. */
  height?: number;
  mode?: SignatureMode;
  theme?: Partial<SignatureTheme>;
  labels?: Partial<SignatureLabels>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const isIOS = Platform.OS === 'ios';
const CONTROLS: readonly SignatureControl[] = ['type', 'undo', 'clear'];
const TURNS = ['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right'];

/** A field for a form. It shows the signature, and opens a pad as large as the screen to sign on. */
export const SignatureField = forwardRef<SignatureHandle, SignatureFieldProps>(function SignatureField({ value, onChange, label, error, disabled = false, controls = CONTROLS, colors, penColor, penWidth, height = 120, mode, theme, labels, style, testID }, handle) {
  const shown = useRef<SignatureHandle>(null);
  useImperativeHandle(handle, () => ({ toPng: async (options) => (await shown.current?.toPng(options)) ?? null }), []);
  const look = useSignatureTheme(mode, theme);
  const userInterfaceStyle = useMode(mode);
  const words = { ...LABELS, ...labels };
  const screen = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Drawing | null>(null);
  const before = useRef<Drawing | null>(null);
  const signed = !isEmpty(value);
  const name = label ?? words.pad;

  const start = () => {
    before.current = value ?? null;
    setDraft(value ?? null);
    // Android would open it again for the field that had the focus, over what comes after the signature.
    Keyboard.dismiss();
    setOpen(true);
  };
  const close = () => setOpen(false);
  const cancel = () => {
    if (draft === before.current || isEmpty(draft)) return close();
    Alert.alert(words.discardTitle, undefined, [
      { text: words.keep, style: 'cancel' },
      { text: words.discard, style: 'destructive', onPress: close },
    ], { cancelable: true, userInterfaceStyle });
  };
  const { width, height: long } = screen;
  // Turned on a phone that is held upright. A tablet is wide enough as it is, and there the pad need not fill it.
  const upright = long > width && width < 600;
  const tablet = width >= 600 && long >= 600;
  // Room for the camera and the line at the bottom of an iPhone without a home button. On Android the sides are kept free,
  // where a swipe means "back".
  const notch = isIOS && !tablet && Math.max(width, long) / Math.min(width, long) > 2;
  const [top, bottom, sides] = !isIOS ? [12, 12, 28] : notch ? (upright ? [64, 34, 12] : [12, 24, 62]) : [28, 20, 12];

  return (
    <View testID={testID} style={[{ gap: 6 }, style]}>
      {label ? <Text style={[{ fontSize: 15, fontWeight: '600', fontFamily: look.fontFamily, color: look.text }, atStart()]}>{label}</Text> : null}
      <View>
        <Pressable
          testID={testID ? `${testID}-open` : undefined}
          onPress={start}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={name}
          accessibilityValue={{ text: value?.typed?.text.trim() ? words.typed.replace('{name}', () => value.typed!.text.trim()) : signed ? words.signed : words.empty }}
          accessibilityHint={error || words.tapToSign}
          accessibilityState={{ disabled }}
          style={({ pressed }: { pressed: boolean }) => ({
            height, alignItems: 'center', justifyContent: 'center', padding: 12, borderRadius: look.radius, backgroundColor: look.background,
            borderWidth: error ? 2 : 1, borderStyle: signed || error ? 'solid' : 'dashed', borderColor: error ? look.danger : look.border, opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
          })}
        >
          {signed ? (
            <Signature ref={shown} drawing={value} trim mode={mode} theme={theme} style={{ height: height - 26, maxWidth: '78%' }} />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="pen" color={look.accent} size={20} />
              <Text style={{ flexShrink: 1, fontSize: 16, fontWeight: '600', fontFamily: look.fontFamily, color: look.accent }}>{words.tapToSign}</Text>
            </View>
          )}
        </Pressable>
        {signed && !disabled ? (
          <Pressable
            testID={testID ? `${testID}-remove` : undefined}
            onPress={() => onChange(null)}
            accessibilityRole="button"
            accessibilityLabel={`${words.remove}: ${name}`}
            style={({ pressed }: { pressed: boolean }) => ({ position: 'absolute', top: 2, end: 2, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}
          >
            <Icon name="remove" color={look.mutedText} size={18} />
          </Pressable>
        ) : null}
      </View>
      {error ? <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[{ fontSize: 14, fontFamily: look.fontFamily, color: look.danger }, atStart()]}>{error}</Text> : null}
      {/* Not a sheet: that can be pulled down, and takes a quick line downwards for it. */}
      <Modal visible={open} onRequestClose={() => isStrayBack() || cancel()} animationType="slide" supportedOrientations={TURNS}>
        <KeyboardAvoidingView behavior={isIOS ? 'padding' : undefined} style={{ flex: 1, backgroundColor: look.background }}>
          <View style={{ flex: 1, justifyContent: 'center', paddingTop: top, paddingBottom: bottom, paddingHorizontal: sides }}>
            <SignaturePad
              testID={testID ? `${testID}-pad` : undefined}
              value={draft}
              onChange={setDraft}
              onCancel={cancel}
              onDone={(drawing) => {
                onChange(drawing);
                close();
              }}
              rotated={upright}
              height={80}
              {...{ controls, colors, penColor, penWidth, mode, theme, labels }}
              accessibilityLabel={name}
              style={[{ flex: 1 }, tablet && { maxHeight: 520, width: '100%', maxWidth: 900, alignSelf: 'center' }]}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
});
