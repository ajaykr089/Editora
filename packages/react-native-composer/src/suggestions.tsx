import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { AccessibilityInfo, Image, Pressable, ScrollView, Text, View } from 'react-native';
import type { ComposerLabels } from './labels';
import { fill } from './labels';
import type { Query } from './text';
import type { Look } from './theme';

export interface Suggestion<Data = unknown> {
  id: string;
  label: string;
  description?: string;
  /** The address of a small round picture. */
  image?: string;
  icon?: ReactNode;
  /** Written in place of a mention, such as a ready-made question. */
  insert?: string;
  /** Runs in place of writing anything, such as for `/clear`. */
  onPick?: () => void;
  /** Comes back in the mention. */
  data?: Data;
}

export interface SuggestionSource {
  /** What opens the list, such as `@`, `#` or `/`. */
  trigger: string;
  /** Only as the first thing in the message. Right for commands. */
  onlyAtStart?: boolean;
  /** An empty list closes it. */
  search(query: string, options: { signal: AbortSignal }): Suggestion[] | Promise<Suggestion[]>;
}

/** Typing fast asks once, not for each letter. */
const PAUSE = 120;

export function useSuggestions(query: Query | undefined, sources: SuggestionSource[], labels: ComposerLabels) {
  const [found, setFound] = useState<{ key: string; trigger: string; items: Suggestion[] }>();
  const [closed, setClosed] = useState('');
  const latest = useRef(sources);
  latest.current = sources;
  const key = query ? `${query.start} ${query.trigger}${query.text}` : '';
  const place = query ? `${query.start} ${query.trigger}` : '';
  const trigger = query?.trigger;
  const text = query?.text ?? '';

  useEffect(() => {
    if (!key || closed === place) {
      setFound(undefined);
      return undefined;
    }
    const source = latest.current.find((one) => one.trigger === trigger);
    if (!source) return undefined;
    const control = new AbortController();
    const show = (items: Suggestion[]) => {
      if (!control.signal.aborted) setFound(items.length ? { key, trigger: source.trigger, items } : undefined);
    };
    const ask = async () => {
      try {
        const answer = source.search(text, { signal: control.signal });
        // A list that is there already shows without waiting.
        show(Array.isArray(answer) ? answer : await answer);
      } catch {
        show([]);
      }
    };
    const timer = text ? setTimeout(() => void ask(), PAUSE) : undefined;
    if (!text) void ask();
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [key, place, closed, trigger, text]);

  const shown = found && query && found.trigger === query.trigger ? found.items : undefined;
  const amount = shown?.length ?? 0;
  useEffect(() => {
    if (amount) AccessibilityInfo.announceForAccessibility(fill(labels.suggestions, { count: amount }));
  }, [amount, labels.suggestions]);
  return { items: shown, close: () => setClosed(place) };
}

interface ListProps {
  items: Suggestion[];
  look: Look;
  scale: number;
  onPick: (item: Suggestion) => void;
}

export function SuggestionList({ items, look, scale, onPick }: ListProps): ReactElement {
  const { colors, fontSize } = look;
  return (
    <ScrollView
      // Without this, the first press only closes the keyboard.
      keyboardShouldPersistTaps="always"
      style={{ maxHeight: 232 * Math.min(scale, 1.5), flexGrow: 0, marginBottom: 8, borderRadius: Math.min(look.radius, 16), borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background }}
    >
      {items.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={item.description ? `${item.label}, ${item.description}` : item.label}
          onPress={() => onPick(item)}
          style={({ pressed }: { pressed: boolean }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: pressed ? colors.fill : undefined })}
        >
          {item.image ? <Image source={{ uri: item.image }} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.fill }} /> : item.icon}
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ ...look.bold, color: colors.text, fontSize }}>{item.label}</Text>
            {item.description ? <Text numberOfLines={1} style={{ ...look.font, color: colors.mutedText, fontSize: fontSize * 0.8125 }}>{item.description}</Text> : null}
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}
