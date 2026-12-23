import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { EditorController } from './controller';
import type { EditorCommand, EditorState, TrackedChange } from './protocol';
import { useEditorState } from './useEditora';

export type ToolbarItem =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strikethrough'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bulletList'
  | 'orderedList'
  | 'blockquote'
  | 'link'
  | 'clearFormatting'
  | 'undo'
  | 'redo'
  | 'trackChanges';

interface ItemSpec {
  glyph: string;
  label: string;
  command?: EditorCommand;
  active?: (state: EditorState) => boolean;
  text?: Record<string, unknown>;
}

const ITEMS: Record<ToolbarItem, ItemSpec> = {
  bold: { glyph: 'B', label: 'Bold', command: 'bold', active: (s) => s.bold, text: { fontWeight: '700' } },
  italic: { glyph: 'I', label: 'Italic', command: 'italic', active: (s) => s.italic, text: { fontStyle: 'italic' } },
  underline: { glyph: 'U', label: 'Underline', command: 'underline', active: (s) => s.underline, text: { textDecorationLine: 'underline' } },
  strikethrough: { glyph: 'S', label: 'Strikethrough', command: 'strikethrough', active: (s) => s.strikethrough, text: { textDecorationLine: 'line-through' } },
  heading1: { glyph: 'H1', label: 'Heading 1', command: 'heading1', active: (s) => s.block === 'heading1' },
  heading2: { glyph: 'H2', label: 'Heading 2', command: 'heading2', active: (s) => s.block === 'heading2' },
  heading3: { glyph: 'H3', label: 'Heading 3', command: 'heading3', active: (s) => s.block === 'heading3' },
  bulletList: { glyph: '•—', label: 'Bulleted list', command: 'bulletList', active: (s) => s.bulletList },
  orderedList: { glyph: '1.', label: 'Numbered list', command: 'orderedList', active: (s) => s.orderedList },
  blockquote: { glyph: '”', label: 'Quote', command: 'blockquote', active: (s) => s.blockquote },
  link: { glyph: 'Link', label: 'Link', active: (s) => s.link !== null },
  clearFormatting: { glyph: 'Tx', label: 'Clear formatting', command: 'clearFormatting' },
  undo: { glyph: '↶', label: 'Undo', command: 'undo' },
  redo: { glyph: '↷', label: 'Redo', command: 'redo' },
  trackChanges: { glyph: 'Suggest', label: 'Track changes', command: 'toggleTrackChanges', active: (s) => s.trackChanges },
};

export const DEFAULT_TOOLBAR: ToolbarItem[] = [
  'undo', 'redo', 'bold', 'italic', 'underline', 'strikethrough', 'heading1', 'heading2', 'bulletList', 'orderedList',
  'blockquote', 'link', 'clearFormatting',
];

const LIGHT = { bar: '#f4f4f5', line: '#d4d4d8', text: '#18181b', muted: '#52525b', active: '#dbeafe', activeText: '#1d4ed8' };
const DARK = { bar: '#27272a', line: '#3f3f46', text: '#fafafa', muted: '#a1a1aa', active: '#1e3a8a', activeText: '#dbeafe' };
type Colors = typeof LIGHT;

interface BarProps {
  editor: EditorController;
  theme?: 'light' | 'dark';
}

function Button({
  children, label, onPress, active, colors, text, disabled,
}: {
  children: string;
  label: string;
  onPress: () => void;
  active?: boolean;
  colors: Colors;
  text?: Record<string, unknown>;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      // Taking the focus would close the keyboard and drop the selection.
      focusable={false}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      style={({ pressed }) => [
        styles.button,
        active && { backgroundColor: colors.active },
        (pressed || disabled) && { opacity: 0.5 },
      ]}
    >
      <Text style={[styles.glyph, { color: active ? colors.activeText : colors.text }, text]}>{children}</Text>
    </Pressable>
  );
}

function Bar({ colors, children }: { colors: Colors; children: ReactNode }) {
  return <View style={[styles.bar, { backgroundColor: colors.bar, borderTopColor: colors.line }]}>{children}</View>;
}

export interface EditoraToolbarProps extends BarProps {
  items?: ToolbarItem[];
}

/** A row of formatting buttons, to sit right above the keyboard. */
export function EditoraToolbar({ editor, items = DEFAULT_TOOLBAR, theme = 'light' }: EditoraToolbarProps) {
  const state = useEditorState(editor);
  const colors = theme === 'dark' ? DARK : LIGHT;
  const [linking, setLinking] = useState(false);
  const [url, setUrl] = useState('');

  const closeLink = () => {
    setLinking(false);
    editor.focus();
  };
  const applyLink = () => {
    closeLink();
    if (url.trim()) editor.run('setLink', { url: url.trim() });
    else if (state.link !== null) editor.run('removeLink');
  };

  if (linking) {
    return (
      <Bar colors={colors}>
        <TextInput
          style={[styles.input, { color: colors.text, borderColor: colors.line }]}
          value={url}
          onChangeText={setUrl}
          onSubmitEditing={applyLink}
          placeholder="https://example.com"
          placeholderTextColor={colors.muted}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          accessibilityLabel="Link address"
        />
        <Button label="Cancel" colors={colors} onPress={closeLink}>Cancel</Button>
        <Button label="Apply link" colors={colors} onPress={applyLink}>Done</Button>
      </Bar>
    );
  }

  return (
    <Bar colors={colors}>
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {items.map((name) => {
          const item = ITEMS[name];
          return (
            <Button
              key={name}
              label={item.label}
              colors={colors}
              text={item.text}
              active={item.active?.(state)}
              onPress={() => {
                if (item.command) editor.run(item.command);
                else {
                  setUrl(state.link ?? '');
                  setLinking(true);
                }
              }}
            >
              {item.glyph}
            </Button>
          );
        })}
      </ScrollView>
    </Bar>
  );
}

const KINDS: Record<TrackedChange['kind'], string> = {
  insert: 'Added',
  delete: 'Deleted',
  split: 'Added a paragraph break',
  join: 'Removed a paragraph break',
  format: 'Formatting',
  block: 'Changed block',
  'block-delete': 'Deleted block',
};

export interface EditoraReviewBarProps extends BarProps {
  /** May this user accept changes and reject other people's? A reviewer may not. Defaults to true. */
  canResolve?: boolean;
}

/** Steps through the suggested changes and accepts or rejects them. Shows nothing while there are none. */
export function EditoraReviewBar({ editor, theme = 'light', canResolve = true }: EditoraReviewBarProps) {
  const { changeCount, change } = useEditorState(editor);
  const colors = theme === 'dark' ? DARK : LIGHT;
  if (!changeCount) return null;
  return (
    <Bar colors={colors}>
      <Button label="Previous change" colors={colors} onPress={() => editor.run('previousChange')}>‹</Button>
      <Button label="Next change" colors={colors} onPress={() => editor.run('nextChange')}>›</Button>
      <View style={styles.summary}>
        <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1}>
          {change ? change.author : `${changeCount} ${changeCount === 1 ? 'change' : 'changes'}`}
        </Text>
        {change ? (
          <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>
            {KINDS[change.kind]}
            {change.text ? `: ${change.text}` : ''}
          </Text>
        ) : null}
      </View>
      {canResolve && change ? (
        <>
          <Button label="Reject change" colors={colors} onPress={() => editor.run('rejectChange')}>Reject</Button>
          <Button label="Accept change" colors={colors} active onPress={() => editor.run('acceptChange')}>Accept</Button>
        </>
      ) : null}
    </Bar>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 4, borderTopWidth: StyleSheet.hairlineWidth },
  row: { alignItems: 'center' },
  button: { minWidth: 44, height: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  glyph: { fontSize: 17 },
  // Android adds vertical padding of its own, which cuts the text off.
  input: { flex: 1, height: 40, marginHorizontal: 8, paddingHorizontal: 10, paddingVertical: 0, borderWidth: 1, borderRadius: 8, fontSize: 16 },
  summary: { flex: 1, paddingHorizontal: 8 },
});
