import type { ReactElement, ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from 'react-native';
import type { Item } from './attachments';
import { fill, type ComposerLabels } from './labels';
import { Cross, Microphone, Square, Tick } from './marks';
import { clock, type Phase } from './recorder';
import type { Look } from './theme';

interface RoundProps {
  label: string;
  onPress: () => void;
  look: Look;
  children: ReactNode;
  color?: string;
  disabled?: boolean;
  busy?: boolean;
  expanded?: boolean;
  hint?: string;
  testID?: string;
}

/** A round button, 36 points to see and 44 to press. */
export const Round = ({ label, onPress, look, children, color, disabled, busy, expanded, hint, testID }: RoundProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityHint={hint}
    accessibilityState={{ disabled: !!disabled, busy: !!busy, ...(expanded === undefined ? {} : { expanded }) }}
    disabled={disabled}
    onPress={onPress}
    style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
  >
    {({ pressed }: { pressed: boolean }) => (
      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: color ?? (pressed || expanded ? look.colors.fill : undefined), opacity: pressed && color ? 0.8 : 1 }}>{children}</View>
    )}
  </Pressable>
);

export interface ReplyTo {
  title: string;
  text?: string;
  onCancel?: () => void;
}

export function Banner({ title, text, onCancel, look, labels }: ReplyTo & { look: Look; labels: ComposerLabels }): ReactElement {
  const { colors, fontSize } = look;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingStart: 14, borderBottomWidth: 1, borderColor: colors.border }}>
      <View style={{ width: 3, alignSelf: 'stretch', marginVertical: 8, borderRadius: 2, backgroundColor: colors.primaryText }} />
      <View style={{ flex: 1, paddingHorizontal: 10, paddingVertical: 8 }}>
        <Text numberOfLines={1} style={{ ...look.bold, color: colors.primaryText, fontSize: fontSize * 0.8125 }}>{title}</Text>
        {text ? <Text numberOfLines={1} style={{ ...look.font, color: colors.mutedText, fontSize: fontSize * 0.8125 }}>{text}</Text> : null}
      </View>
      {onCancel ? <Round label={labels.cancel} onPress={onCancel} look={look}><Cross color={colors.mutedText} size={16} /></Round> : null}
    </View>
  );
}

export function sizeOf(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const [value, unit] = bytes < 999_500 ? [bytes / 1000, 'KB'] : [bytes / 1_000_000, 'MB'];
  return `${value < 10 ? Math.round(value * 10) / 10 : Math.round(value)} ${unit}`;
}

interface TrayProps {
  items: Item[];
  look: Look;
  labels: ComposerLabels;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
}

export const Tray = ({ items, look, labels, onRemove, onRetry }: TrayProps): ReactElement => (
  <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 4 }}>
    {items.map((item) => <Tile key={item.id} item={item} look={look} labels={labels} onRemove={onRemove} onRetry={onRetry} />)}
  </ScrollView>
);

function Tile({ item, look, labels, onRemove, onRetry }: Omit<TrayProps, 'items'> & { item: Item }) {
  const { colors, fontSize } = look;
  const { id, name, status, progress, duration, size } = item;
  const picture = item.type?.startsWith('image/');
  const voice = item.type?.startsWith('audio/');
  const failed = status === 'failed';
  const Body = failed ? Pressable : View;
  const part = status === 'uploading' && progress ? ` ${Math.round(progress * 100)}%` : '';
  const detail = failed ? labels.uploadFailed : status === 'uploading' ? `${labels.uploading}${part}` : duration ? clock(duration) : size ? sizeOf(size) : '';
  const small = { ...look.font, fontSize: fontSize * 0.75, color: failed ? colors.dangerText : colors.mutedText };
  return (
    <View style={{ height: 64, width: picture && !failed ? 64 : undefined, maxWidth: 240, flexDirection: 'row', borderRadius: 12, borderWidth: 1, borderColor: failed ? colors.dangerText : colors.border, backgroundColor: colors.background, overflow: 'hidden' }}>
      {/* One thing for a screen reader. A file that failed can be pressed; the others are not buttons that are switched off. */}
      <Body
        accessible
        accessibilityRole={failed ? 'button' : picture ? 'image' : 'text'}
        accessibilityLabel={failed ? `${labels.uploadFailed}. ${fill(labels.retry, { name })}` : [name, detail].filter(Boolean).join(', ')}
        onPress={failed ? () => onRetry(id) : undefined}
        style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}
      >
        {picture ? <Image source={{ uri: item.uri }} style={{ width: 62, height: 62, opacity: status === 'ready' ? 1 : 0.5 }} /> : null}
        {picture && !failed ? null : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, paddingStart: 12, paddingEnd: 36 }}>
            {voice ? <Microphone color={colors.mutedText} /> : null}
            <View style={{ flexShrink: 1 }}>
              <Text numberOfLines={1} ellipsizeMode="middle" maxFontSizeMultiplier={1.4} style={{ ...look.font, color: colors.text, fontSize: fontSize * 0.875 }}>{name}</Text>
              {detail ? <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={small}>{failed ? `${detail} ↻` : detail}</Text> : null}
            </View>
          </View>
        )}
      </Body>
      {picture && status === 'uploading' ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.text} /></View>
      ) : null}
      {status === 'uploading' && progress ? <View pointerEvents="none" style={{ position: 'absolute', bottom: 0, start: 0, height: 3, width: `${progress * 100}%`, backgroundColor: colors.primaryText }} /> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={fill(labels.remove, { name })} onPress={() => onRemove(id)} hitSlop={6} style={{ position: 'absolute', top: 0, end: 0, width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.text }}><Cross color={colors.background} size={11} /></View>
      </Pressable>
    </View>
  );
}

interface RecordingProps {
  phase: Phase;
  seconds: number;
  transcribes: boolean;
  look: Look;
  labels: ComposerLabels;
  onCancel: () => void;
  onFinish: () => void;
}

export function Recording({ phase, seconds, transcribes, look, labels, onCancel, onFinish }: RecordingProps): ReactElement {
  const { colors, fontSize } = look;
  const on = phase === 'recording';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, padding: 2 }}>
      <Round label={labels.cancelRecording} onPress={onCancel} look={look} disabled={!on}><Cross color={on ? colors.text : colors.onOff} size={18} /></Round>
      <View accessible accessibilityLabel={`${on ? labels.recording : labels.transcribing} ${clock(seconds)}`} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger }} /> : <ActivityIndicator color={colors.mutedText} />}
        <Text style={{ ...look.font, color: colors.text, fontSize, fontVariant: ['tabular-nums'] }}>{on ? clock(seconds) : transcribes ? labels.transcribing : clock(seconds)}</Text>
      </View>
      <Round label={labels.finishRecording} onPress={onFinish} look={look} disabled={!on} color={on ? colors.primary : colors.off}>
        {transcribes ? <Tick color={on ? colors.onPrimary : colors.onOff} size={18} /> : <Square color={on ? colors.onPrimary : colors.onOff} size={18} />}
      </Round>
    </View>
  );
}
