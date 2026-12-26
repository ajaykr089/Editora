/** Who else has the document open, and whether there is a connection. */
import { StyleSheet, Text, View } from 'react-native';
import type { CollaborationProblem, CollaborationState } from './collaboration';
import { Button, initials, useColors, type BarProps } from './ui';
import { useCollaboration } from './useEditora';

export interface PresenceLabels {
  connecting: string;
  connected: string;
  /** What is written meanwhile is sent later. */
  offline: string;
  /** Nobody else has the document open. */
  alone: string;
  others: (names: string[]) => string;
  problems: Record<CollaborationProblem, string>;
  reconnect: string;
}

export interface EditoraPresenceProps extends BarProps {
  labels?: Partial<PresenceLabels>;
  /** How many people are shown by their initials, before `+3`. Defaults to 4. */
  max?: number;
}

const LABELS: PresenceLabels = {
  connecting: 'Connecting…',
  connected: 'Connected',
  offline: 'Offline. Your changes are sent later.',
  alone: 'Only you are here',
  others: (names) => (names.length > 2 ? `${names[0]}, ${names[1]} and ${names.length - 2} more` : names.join(' and ')),
  problems: {
    token: 'You have to sign in again to write here.',
    forbidden: 'You have no access to this document.',
    full: 'Too many people have this document open.',
    tooLarge: 'This document has become too large to share.',
    refused: 'The server does not accept your changes.',
  },
  reconnect: 'Try again',
};

const DOTS: Record<CollaborationState['status'], string> = { off: '#94a3b8', connecting: '#eab308', connected: '#22c55e', offline: '#f97316', stopped: '#ef4444' };

/** Shows nothing without `collaboration`. */
export function EditoraPresence({ editor, labels, max = 4, colors: ownColors }: EditoraPresenceProps) {
  const { status, people, problem } = useCollaboration(editor);
  const colors = useColors({ editor, colors: ownColors });
  if (status === 'off') return null;
  const text = { ...LABELS, ...labels };
  const names = people.map(({ name }) => name);
  const message =
    status === 'connected' ? (names.length ? text.others(names) : text.alone)
    : status === 'stopped' ? { ...LABELS.problems, ...labels?.problems }[problem ?? 'refused']
    : text[status];
  return (
    <View style={[styles.bar, { backgroundColor: colors.background, borderBottomColor: colors.border }]}>
      <View
        style={styles.words}
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={status === 'connected' ? `${text.connected}. ${message}` : message}
      >
        <View style={[styles.dot, { backgroundColor: DOTS[status] }]} />
        {people.slice(0, max).map(({ id, name, color }) => (
          <View key={id} style={[styles.person, { backgroundColor: color }]}>
            <Text style={styles.initials} maxFontSizeMultiplier={1.1}>{initials(name)}</Text>
          </View>
        ))}
        {people.length > max && <Text style={[styles.more, { color: colors.mutedText }]} maxFontSizeMultiplier={1.4}>{`+${people.length - max}`}</Text>}
        <Text style={[styles.message, { color: colors.mutedText }]} numberOfLines={status === 'stopped' ? 3 : 1} maxFontSizeMultiplier={1.4}>{message}</Text>
      </View>
      {status === 'stopped' && (
        <Button label={text.reconnect} colors={colors} active onPress={() => editor.collaboration.reconnect()}>{text.reconnect}</Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingHorizontal: 12, paddingVertical: 4, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  words: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  person: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  initials: { color: '#fff', fontSize: 11, fontWeight: '600' },
  more: { fontSize: 13 },
  message: { flex: 1, fontSize: 14 },
});
