// block: A notes app: a searchable list of notes beside the editor, kept in the browser's storage.
import * as React from 'react';
import { Box, Button, Flex, Heading, Input, Text } from '@editora/ui-react';
import { EditoraEditor } from '@editora/react';
import {
  BoldPlugin,
  ChecklistPlugin,
  HeadingPlugin,
  HistoryPlugin,
  ItalicPlugin,
  LinkPlugin,
  ListPlugin,
  MarkdownShortcutsPlugin,
} from '@editora/plugins/lite';
import '@editora/themes/themes/default.css';
import '@editora/themes/themes/dark.css';
import '@editora/plugins/styles.css';

const PLUGINS = [HistoryPlugin(), HeadingPlugin(), BoldPlugin(), ItalicPlugin(), ListPlugin(), ChecklistPlugin(), LinkPlugin(), MarkdownShortcutsPlugin()];
const TOOLBAR = { items: 'heading | bold italic | bullist numlist checklist | link' };

export type Note = { id: string; html: string; updatedAt: number };

export type NotesBlockProps = {
  /** Where the notes are kept in localStorage. Pass null to keep them in memory only (use onChange to store them yourself). */
  storageKey?: string | null;
  defaultNotes?: Note[];
  onChange?: (notes: Note[]) => void;
};

const WELCOME: Note[] = [
  { id: 'welcome', html: '<h2>Welcome</h2><p>Notes save as you type. Start a line with <code>[ ]</code> for a checklist.</p>', updatedAt: Date.now() },
];

// The first line is the title; the rest is the preview.
function summary(html: string) {
  const lines = html
    .replace(/<\/(p|h[1-6]|li|blockquote|div)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return { title: lines[0] || 'New note', preview: lines.slice(1).join(' ') };
}

function load(storageKey: string | null, fallback: Note[]): Note[] {
  if (!storageKey || typeof localStorage === 'undefined') return fallback;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    return Array.isArray(saved) && saved.length ? saved : fallback;
  } catch {
    return fallback;
  }
}

const when = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Notes in a list (newest first, searchable) with the selected one open in the editor. */
export function NotesBlock({ storageKey = 'editora-notes', defaultNotes = WELCOME, onChange }: NotesBlockProps) {
  const [notes, setNotes] = React.useState<Note[]>(() => load(storageKey, defaultNotes));
  const [selected, setSelected] = React.useState(notes[0]?.id);
  const [query, setQuery] = React.useState('');

  const latest = React.useRef(notes);
  const list = React.useRef<HTMLElement>(null);

  // Through a ref, so the editor's change handler never works on an older list.
  const update = (change: Note[] | ((notes: Note[]) => Note[])) => {
    const next = typeof change === 'function' ? change(latest.current) : change;
    latest.current = next;
    setNotes(next);
    if (storageKey && typeof localStorage !== 'undefined') localStorage.setItem(storageKey, JSON.stringify(next));
    onChange?.(next);
  };

  const add = () => {
    const note = { id: Math.random().toString(36).slice(2, 10), html: '', updatedAt: Date.now() };
    update((all) => [note, ...all]);
    setSelected(note.id);
    setQuery('');
  };

  const remove = (id: string) => {
    const all = latest.current;
    const index = all.findIndex((note) => note.id === id);
    const next = all.filter((note) => note.id !== id);
    update(next);
    setSelected(next[Math.min(index, next.length - 1)]?.id);
    // The Delete button now belongs to the next note: move focus to that note in the list, so a second press
    // does not delete it too.
    requestAnimationFrame(() => {
      const target = list.current?.querySelector<HTMLElement>('[aria-current="true"]') || list.current?.querySelector<HTMLElement>('button');
      target?.focus();
    });
  };

  const sorted = [...notes].sort((a, b) => b.updatedAt - a.updatedAt);
  const needle = query.trim().toLowerCase();
  const shown = needle ? sorted.filter((note) => note.html.replace(/<[^>]+>/g, ' ').toLowerCase().includes(needle)) : sorted;
  const current = notes.find((note) => note.id === selected);

  return (
    <Box style={{ display: 'flex', flexWrap: 'wrap', gap: 16, padding: 16, alignItems: 'flex-start' }}>
      <Box style={{ flex: '1 1 240px', display: 'grid', gap: 12, alignContent: 'start' }}>
        <Flex style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <Heading level={2} size="lg">Notes</Heading>
          <Button size="sm" onClick={add}>New note</Button>
        </Flex>
        <Input type="search" placeholder="Search notes" aria-label="Search notes" value={query} onInput={setQuery} />
        <nav aria-label="Notes" ref={list}>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
            {shown.map((note) => {
              const { title, preview } = summary(note.html);
              const active = note.id === selected;
              return (
                <li key={note.id}>
                  <button
                    type="button"
                    aria-current={active ? 'true' : undefined}
                    onClick={() => setSelected(note.id)}
                    style={{
                      display: 'grid', gap: 2, width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: 8, border: 0,
                      font: 'inherit', color: 'inherit', cursor: 'pointer',
                      background: active ? 'var(--ui-color-accent-surface, var(--accent-3, #f1f1f1))' : 'transparent',
                    }}
                  >
                    <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</strong>
                    <Text variant="muted" size="sm" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {preview || when(note.updatedAt)}
                    </Text>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        {shown.length === 0 && <Text variant="muted">{needle ? `No notes contain "${query.trim()}".` : 'No notes yet.'}</Text>}
      </Box>

      <Box style={{ flex: '3 1 420px', display: 'grid', gap: 8, minWidth: 0 }}>
        {current ? (
          <>
            <Flex style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <Text variant="muted" size="sm">Edited {when(current.updatedAt)}</Text>
              <Button size="sm" variant="ghost" onClick={() => remove(current.id)}>Delete note</Button>
            </Flex>
            {/* A key per note: switching notes gives the editor that note's content and its own undo history. */}
            <EditoraEditor
              key={current.id}
              defaultValue={current.html}
              onChange={(html) => update((all) => all.map((note) => (note.id === current.id ? { ...note, html, updatedAt: Date.now() } : note)))}
              plugins={PLUGINS}
              toolbar={TOOLBAR}
              ariaLabel="Note"
              placeholder="Write a note…"
              autofocus={!current.html}
            />
          </>
        ) : (
          <Text variant="muted">Pick a note, or start a new one.</Text>
        )}
      </Box>
    </Box>
  );
}

export default NotesBlock;
