import { useState, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { EditorController } from './controller';
import { ICONS } from './icons.generated';
import type { EditorCommand, EditorState, TrackedChange } from './protocol';
import { useEditorState, useEditorTheme } from './useEditora';

// Made once: a new source object would load the picture again on every render.
const IMAGES = Object.fromEntries(
  Object.entries(ICONS).map(([name, png]) => [name, { uri: `data:image/png;base64,${png}` }]),
) as Record<keyof typeof ICONS, { uri: string }>;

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
  | 'indent'
  | 'outdent'
  | 'blockquote'
  | 'link'
  | 'image'
  | 'clearFormatting'
  | 'undo'
  | 'redo'
  | 'trackChanges'
  | 'hideKeyboard';

/** A button of your own among the others. */
export interface CustomToolbarItem {
  key: string;
  /** What a screen reader says, and what is shown when there is no `icon`. */
  label: string;
  icon?: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

interface ItemSpec {
  icon?: keyof typeof ICONS;
  command?: Exclude<EditorCommand, 'setLink' | 'insertImage'>;
  active?: (state: EditorState) => boolean;
  /** Out of place where the caret is. */
  disabled?: (state: EditorState) => boolean;
}

const outsideLists = (s: EditorState) => !s.bulletList && !s.orderedList;
const ITEMS: Record<ToolbarItem, ItemSpec> = {
  bold: { icon: 'bold', command: 'bold', active: (s) => s.bold },
  italic: { icon: 'italic', command: 'italic', active: (s) => s.italic },
  underline: { icon: 'underline', command: 'underline', active: (s) => s.underline },
  strikethrough: { icon: 'strikethrough', command: 'strikethrough', active: (s) => s.strikethrough },
  heading1: { icon: 'heading1', command: 'heading1', active: (s) => s.block === 'heading1' },
  heading2: { icon: 'heading2', command: 'heading2', active: (s) => s.block === 'heading2' },
  heading3: { icon: 'heading3', command: 'heading3', active: (s) => s.block === 'heading3' },
  bulletList: { icon: 'bulletList', command: 'bulletList', active: (s) => s.bulletList },
  orderedList: { icon: 'orderedList', command: 'orderedList', active: (s) => s.orderedList },
  indent: { icon: 'indent', command: 'indent', disabled: outsideLists },
  outdent: { icon: 'outdent', command: 'outdent', disabled: outsideLists },
  blockquote: { icon: 'blockquote', command: 'blockquote', active: (s) => s.blockquote },
  link: { icon: 'link', active: (s) => s.link !== null },
  image: { icon: 'image' },
  clearFormatting: { command: 'clearFormatting' },
  undo: { icon: 'undo', command: 'undo' },
  redo: { icon: 'redo', command: 'redo' },
  trackChanges: { icon: 'trackChanges', command: 'toggleTrackChanges', active: (s) => s.trackChanges },
  hideKeyboard: { icon: 'hideKeyboard' },
};

/** `image` shows when the toolbar has an `onImagePress`, `hideKeyboard` while the keyboard is open. */
export const DEFAULT_TOOLBAR: ToolbarItem[] = [
  'undo', 'redo', 'bold', 'italic', 'underline', 'strikethrough', 'heading1', 'heading2', 'bulletList', 'orderedList',
  'indent', 'outdent', 'blockquote', 'link', 'image', 'clearFormatting', 'hideKeyboard',
];

export interface ToolbarLabels extends Record<ToolbarItem, string> {
  linkAddress: string;
  linkPlaceholder: string;
  applyLink: string;
  cancel: string;
}

const TOOLBAR_LABELS: ToolbarLabels = {
  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strikethrough: 'Strikethrough',
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  heading3: 'Heading 3',
  bulletList: 'Bulleted list',
  orderedList: 'Numbered list',
  indent: 'Indent',
  outdent: 'Outdent',
  blockquote: 'Quote',
  link: 'Link',
  image: 'Picture',
  clearFormatting: 'Clear formatting',
  undo: 'Undo',
  redo: 'Redo',
  trackChanges: 'Track changes',
  hideKeyboard: 'Hide keyboard',
  linkAddress: 'Link address',
  linkPlaceholder: 'https://example.com',
  applyLink: 'Done',
  cancel: 'Cancel',
};

export interface BarColors {
  background: string;
  border: string;
  text: string;
  mutedText: string;
  activeBackground: string;
  activeText: string;
}

const LIGHT: BarColors = { background: '#f4f4f5', border: '#d4d4d8', text: '#18181b', mutedText: '#52525b', activeBackground: '#dbeafe', activeText: '#1d4ed8' };
const DARK: BarColors = { background: '#27272a', border: '#3f3f46', text: '#fafafa', mutedText: '#a1a1aa', activeBackground: '#1e3a8a', activeText: '#dbeafe' };

interface BarProps {
  editor: EditorController;
  /** Replaces some of the colours of the theme in use. */
  colors?: Partial<BarColors>;
}

function useColors({ editor, colors }: BarProps): BarColors {
  return { ...(useEditorTheme(editor) === 'dark' ? DARK : LIGHT), ...colors };
}

function Button({
  children, icon, label, onPress, active, colors, disabled,
}: {
  children?: ReactNode;
  icon?: keyof typeof ICONS;
  label: string;
  onPress: () => void;
  active?: boolean;
  colors: BarColors;
  disabled?: boolean;
}) {
  const color = active ? colors.activeText : colors.text;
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
        active && { backgroundColor: colors.activeBackground },
        pressed && { opacity: 0.5 },
        disabled && { opacity: 0.35 },
      ]}
    >
      {icon ? (
        <Image source={IMAGES[icon]} style={[styles.icon, { tintColor: color }]} accessible={false} />
      ) : typeof children === 'string' ? (
        <Text style={[styles.text, { color }]} maxFontSizeMultiplier={1.4}>{children}</Text>
      ) : (
        children
      )}
    </Pressable>
  );
}

function Bar({ colors, children }: { colors: BarColors; children: ReactNode }) {
  return <View style={[styles.bar, { backgroundColor: colors.background, borderTopColor: colors.border }]}>{children}</View>;
}

export interface EditoraToolbarProps extends BarProps {
  items?: Array<ToolbarItem | CustomToolbarItem>;
  /** Let the user pick a picture here, then insert it: `editor.run('insertImage', { url, alt })`. */
  onImagePress?: () => void;
  /** Translations. Those left out are in English. */
  labels?: Partial<ToolbarLabels>;
}

/** A row of formatting buttons, to sit right above the keyboard. */
export function EditoraToolbar({ editor, items = DEFAULT_TOOLBAR, onImagePress, labels, colors: ownColors }: EditoraToolbarProps) {
  const state = useEditorState(editor);
  const colors = useColors({ editor, colors: ownColors });
  const text = { ...TOOLBAR_LABELS, ...labels };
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
          style={[styles.input, { color: colors.text, borderColor: colors.border }]}
          value={url}
          onChangeText={setUrl}
          onSubmitEditing={applyLink}
          placeholder={text.linkPlaceholder}
          placeholderTextColor={colors.mutedText}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          accessibilityLabel={text.linkAddress}
        />
        <Button label={text.cancel} colors={colors} onPress={closeLink}>{text.cancel}</Button>
        <Button label={text.applyLink} colors={colors} onPress={applyLink}>{text.applyLink}</Button>
      </Bar>
    );
  }

  const press = (name: ToolbarItem) => {
    const { command } = ITEMS[name];
    if (command) editor.run(command);
    else if (name === 'image') onImagePress?.();
    else if (name === 'hideKeyboard') editor.blur();
    else {
      setUrl(state.link ?? '');
      setLinking(true);
    }
  };
  const button = (name: ToolbarItem) => (
    <Button
      key={name}
      label={text[name]}
      icon={ITEMS[name].icon}
      colors={colors}
      active={ITEMS[name].active?.(state)}
      disabled={ITEMS[name].disabled?.(state)}
      onPress={() => press(name)}
    >
      {name === 'clearFormatting' ? 'Tx' : null}
    </Button>
  );
  const shown = items.filter((item) => item !== 'hideKeyboard' && (item !== 'image' || onImagePress));

  return (
    <Bar colors={colors}>
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} style={styles.items} contentContainerStyle={styles.row}>
        {shown.map((item) =>
          typeof item === 'string' ? (
            button(item)
          ) : (
            <Button key={item.key} label={item.label} colors={colors} active={item.active} disabled={item.disabled} onPress={item.onPress}>
              {item.icon ?? item.label}
            </Button>
          ),
        )}
      </ScrollView>
      {/* Always in reach: an iPhone has no other way to close the keyboard. */}
      {items.includes('hideKeyboard') && state.focused ? button('hideKeyboard') : null}
    </Bar>
  );
}

export interface ReviewLabels extends Record<TrackedChange['kind'], string> {
  previous: string;
  next: string;
  accept: string;
  reject: string;
  /** For example "3 changes". */
  count: (changes: number) => string;
}

const REVIEW_LABELS: ReviewLabels = {
  insert: 'Added',
  delete: 'Deleted',
  split: 'Added a paragraph break',
  join: 'Removed a paragraph break',
  format: 'Formatting',
  block: 'Changed block',
  'block-delete': 'Deleted block',
  previous: 'Previous change',
  next: 'Next change',
  accept: 'Accept',
  reject: 'Reject',
  count: (changes) => `${changes} ${changes === 1 ? 'change' : 'changes'}`,
};

export interface EditoraReviewBarProps extends BarProps {
  /** May this user accept changes and reject other people's? A reviewer may not. Defaults to true. */
  canResolve?: boolean;
  /** Translations. Those left out are in English. */
  labels?: Partial<ReviewLabels>;
}

/** Steps through the suggested changes and accepts or rejects them. Shows nothing while there are none. */
export function EditoraReviewBar({ editor, canResolve = true, labels, colors: ownColors }: EditoraReviewBarProps) {
  const { changeCount, change } = useEditorState(editor);
  const colors = useColors({ editor, colors: ownColors });
  const text = { ...REVIEW_LABELS, ...labels };
  if (!changeCount) return null;
  return (
    <Bar colors={colors}>
      <Button label={text.previous} icon="previous" colors={colors} onPress={() => editor.run('previousChange')} />
      <Button label={text.next} icon="next" colors={colors} onPress={() => editor.run('nextChange')} />
      <View style={styles.summary} accessible accessibilityLiveRegion="polite">
        <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1} maxFontSizeMultiplier={1.4}>
          {change ? change.author : text.count(changeCount)}
        </Text>
        {change ? (
          <Text style={{ color: colors.mutedText, fontSize: 12 }} numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {text[change.kind]}
            {change.text ? `: ${change.text}` : ''}
          </Text>
        ) : null}
      </View>
      {canResolve && change ? (
        <>
          <Button label={text.reject} colors={colors} onPress={() => editor.run('rejectChange')}>{text.reject}</Button>
          <Button label={text.accept} colors={colors} active onPress={() => editor.run('acceptChange')}>{text.accept}</Button>
        </>
      ) : null}
    </Bar>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 4, borderTopWidth: StyleSheet.hairlineWidth },
  items: { flex: 1 },
  row: { alignItems: 'center' },
  button: { minWidth: 44, height: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  icon: { width: 22, height: 22 },
  text: { fontSize: 17 },
  // Android adds vertical padding of its own, which cuts the text off.
  input: { flex: 1, height: 40, marginHorizontal: 8, paddingHorizontal: 10, paddingVertical: 0, borderWidth: 1, borderRadius: 8, fontSize: 16 },
  summary: { flex: 1, paddingHorizontal: 8 },
});
