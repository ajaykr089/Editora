// block: A document page: a title, the rich text editor with a full toolbar, a word count and autosave.
import * as React from 'react';
import { Badge, Box, Flex, Text } from '@editora/ui-react';
import { EditoraEditor } from '@editora/react';
import {
  BlockquotePlugin,
  BoldPlugin,
  ChecklistPlugin,
  ClearFormattingPlugin,
  HeadingPlugin,
  HistoryPlugin,
  ItalicPlugin,
  LinkPlugin,
  ListPlugin,
  MarkdownShortcutsPlugin,
  StrikethroughPlugin,
  TablePlugin,
  TextAlignmentPlugin,
  UnderlinePlugin,
} from '@editora/plugins/lite';
import '@editora/themes/themes/default.css';
import '@editora/themes/themes/dark.css';
import '@editora/plugins/styles.css';

// Made once, outside the component, so the editor is not rebuilt on every render.
const PLUGINS = [
  HistoryPlugin(),
  HeadingPlugin(),
  BoldPlugin(),
  ItalicPlugin(),
  UnderlinePlugin(),
  StrikethroughPlugin(),
  ListPlugin(),
  ChecklistPlugin(),
  BlockquotePlugin(),
  LinkPlugin(),
  TablePlugin(),
  TextAlignmentPlugin(),
  ClearFormattingPlugin(),
  MarkdownShortcutsPlugin(),
];
const TOOLBAR = {
  items: 'undo redo | heading | bold italic underline strikethrough | bullist numlist checklist blockquote | link table | textAlignment | clearFormatting',
  sticky: true,
};

export type DocumentValue = { title: string; html: string };

export type DocumentEditorBlockProps = {
  defaultValue?: DocumentValue;
  /** Called a moment after the writer stops typing, and on Ctrl/Cmd+S. Return a promise to show "Saving…" until it settles. */
  onSave?: (value: DocumentValue) => void | Promise<void>;
  /** How long after the last change to save, in milliseconds. */
  autosaveDelay?: number;
};

type SaveState = 'saved' | 'unsaved' | 'saving' | 'failed';

const STATE_LABEL: Record<SaveState, string> = { saved: 'Saved', unsaved: 'Unsaved changes', saving: 'Saving…', failed: 'Not saved' };
const STATE_TONE = { saved: 'success', unsaved: 'neutral', saving: 'neutral', failed: 'danger' } as const;

function countWords(html: string) {
  const text = html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&[a-z#0-9]+;/gi, 'x');
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
}

/** A writing page: a title, the editor, and a footer with the word count and save state. */
export function DocumentEditorBlock({
  defaultValue = { title: 'Untitled document', html: '<p>Start writing. Type <code>#</code> and a space for a heading, or <code>-</code> for a list.</p>' },
  onSave,
  autosaveDelay = 1000,
}: DocumentEditorBlockProps) {
  const [value, setValue] = React.useState(defaultValue);
  const [state, setState] = React.useState<SaveState>('saved');
  const latest = React.useRef(value);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The editor may keep the first change handler it was given: read the newest onSave through a ref.
  const saveTo = React.useRef(onSave);
  saveTo.current = onSave;

  const save = React.useCallback(async () => {
    clearTimeout(timer.current);
    if (!saveTo.current) return setState('saved');
    const saving = latest.current;
    setState('saving');
    try {
      await saveTo.current(saving);
      // Typing during the save leaves changes the save did not include.
      setState(latest.current === saving ? 'saved' : 'unsaved');
    } catch {
      setState('failed');
    }
  }, []);

  const change = (patch: Partial<DocumentValue>) => {
    latest.current = { ...latest.current, ...patch };
    setValue(latest.current);
    setState('unsaved');
    clearTimeout(timer.current);
    timer.current = setTimeout(save, autosaveDelay);
  };

  React.useEffect(() => () => clearTimeout(timer.current), []);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void save();
    }
  };

  const words = countWords(value.html);
  return (
    <Box onKeyDown={onKeyDown} style={{ display: 'grid', gap: 12, maxWidth: 860, margin: '0 auto', padding: 24 }}>
      <input
        aria-label="Document title"
        value={value.title}
        onChange={(event) => change({ title: event.target.value })}
        style={{ fontFamily: 'inherit', fontSize: '2rem', fontWeight: 600, lineHeight: 1.2, color: 'inherit', background: 'transparent', border: 0, padding: '4px 0', outlineOffset: 4, minWidth: 0 }}
      />
      <EditoraEditor
        defaultValue={defaultValue.html}
        onChange={(html) => change({ html })}
        plugins={PLUGINS}
        toolbar={TOOLBAR}
        ariaLabel="Document text"
        placeholder="Start writing…"
      />
      <Flex style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <Text variant="muted" size="sm">
          {words.toLocaleString()} {words === 1 ? 'word' : 'words'} · {Math.max(1, Math.round(words / 230))} min read
        </Text>
        <span role="status">
          <Badge tone={STATE_TONE[state]}>{STATE_LABEL[state]}</Badge>
        </span>
      </Flex>
    </Box>
  );
}

export default DocumentEditorBlock;
