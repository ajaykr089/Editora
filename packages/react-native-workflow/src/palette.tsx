import { useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, useColorScheme, View } from 'react-native';
import { atStart, fieldAlign, Tile, type RenderWorkflowIcon } from './card';
import { LABELS, type WorkflowLabels } from './labels';
import { useSame } from './same';
import { Text } from './text';
import { themeOf, type WorkflowThemeProp } from './theme';
import type { WorkflowStepType } from './types';

export interface WorkflowPaletteProps {
  stepTypes: readonly WorkflowStepType[];
  onPick: (type: string) => void;
  /** Leaves out steps that cannot be here. Hidden ones are left out in any case. */
  filter?: (type: WorkflowStepType) => boolean;
  renderIcon?: RenderWorkflowIcon;
  theme?: WorkflowThemeProp;
  labels?: Partial<WorkflowLabels>;
}
/** So that "cafe" finds "Café". */
export const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** The steps that can be added, by group, with a search. */
export function WorkflowPalette({ stepTypes, onPick, filter, renderIcon, theme: look, labels }: WorkflowPaletteProps) {
  const theme = themeOf(look, useColorScheme());
  const words = useSame({ ...LABELS, ...labels });
  const [search, setSearch] = useState('');
  const all = useMemo(() => stepTypes.filter((type) => !type.hidden && filter?.(type) !== false), [stepTypes, filter]);
  const groups = useMemo(() => {
    const parts = plain(search).split(/\s+/).filter(Boolean);
    const found = new Map<string, WorkflowStepType[]>();
    for (const type of all) {
      const text = plain([type.label, type.description, type.group].join(' '));
      if (!parts.every((part) => text.includes(part))) continue;
      const group = type.group ?? '';
      const own = found.get(group);
      if (own) own.push(type);
      else found.set(group, [type]);
    }
    return [...found];
  }, [all, search]);
  return (
    <View style={{ flexShrink: 1 }}>
      {all.length > 6 ? (
        <TextInput
          disableFullscreenUI
          accessibilityLabel={words.search}
          placeholder={words.search}
          placeholderTextColor={theme.muted}
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
          textAlign={fieldAlign()}
          style={{ minHeight: 44, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: theme.border, fontSize: 16, color: theme.text, backgroundColor: theme.canvas }}
        />
      ) : null}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 16 }} style={{ flexShrink: 1 }}>
        {groups.length ? null : (
          <Text accessibilityLiveRegion="polite" style={{ ...atStart(), padding: 16, fontSize: 15, color: theme.muted }}>
            {words.noStepsMatch}
          </Text>
        )}
        {groups.map(([group, types]) => (
          <View key={group}>
            {group ? (
              <Text accessibilityRole="header" style={{ ...atStart(), paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, fontSize: 13, fontWeight: '700', color: theme.muted }}>
                {group}
              </Text>
            ) : null}
            {types.map(({ type, label, description, icon, tone = 'gray' }) => (
              <Pressable
                key={type}
                accessibilityRole="button"
                accessibilityLabel={[label, description].filter(Boolean).join(', ')}
                onPress={() => onPick(type)}
                style={({ pressed }: { pressed: boolean }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? theme.canvas : 'transparent' })}
              >
                <Tile icon={icon} tone={tone} title={label} theme={theme} renderIcon={renderIcon} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={{ ...atStart(), fontSize: 16, fontWeight: '600', color: theme.text }}>{label}</Text>
                  {description ? <Text style={{ ...atStart(), fontSize: 13, color: theme.muted }}>{description}</Text> : null}
                </View>
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
