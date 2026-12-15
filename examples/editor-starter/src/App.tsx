import { useEffect, useState } from 'react';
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

// Create the plugins once, outside the component, so the editor is not rebuilt on every render.
// More plugins: https://www.npmjs.com/package/@editora/plugins#plugin-catalog
const plugins = [
  HistoryPlugin(),
  HeadingPlugin(),
  BoldPlugin(),
  ItalicPlugin(),
  UnderlinePlugin(),
  StrikethroughPlugin(),
  LinkPlugin(),
  ListPlugin(),
  ChecklistPlugin(),
  BlockquotePlugin(),
  TablePlugin(),
  TextAlignmentPlugin(),
  ClearFormattingPlugin(),
  MarkdownShortcutsPlugin(),
];

const toolbar = {
  items: 'undo redo | heading | bold italic underline strikethrough | link | bullist numlist checklist | blockquote table | textalignment | clearformatting',
  sticky: true,
  showMoreOptions: true,
};

const STORAGE_KEY = 'editor-starter:document';

const firstDocument = `
  <h1>Welcome to your editor</h1>
  <p>This is an <strong>Editora</strong> rich text editor in a React app. Everything you write here is kept in this
  browser, so reload the page and it is still here.</p>
  <h2>Try it</h2>
  <ul>
    <li>Select some text and use the toolbar, or press <strong>Ctrl+B</strong> / <strong>Cmd+B</strong>.</li>
    <li>Type <code>## </code> at the start of a line for a heading, or <code>- </code> for a list.</li>
    <li>Add a table, a checklist or a quote from the toolbar.</li>
  </ul>
  <p>Then open <code>src/App.tsx</code> to change the plugins and the toolbar.</p>
`;

function wordCount(html: string): number {
  const text = new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
  return text.split(/\s+/).filter(Boolean).length;
}

export default function App() {
  const [html, setHtml] = useState(() => localStorage.getItem(STORAGE_KEY) ?? firstDocument);
  const [showHtml, setShowHtml] = useState(false);

  // Save a moment after the last change.
  useEffect(() => {
    const timer = setTimeout(() => localStorage.setItem(STORAGE_KEY, html), 400);
    return () => clearTimeout(timer);
  }, [html]);

  function startOver() {
    localStorage.removeItem(STORAGE_KEY);
    setHtml(firstDocument);
  }

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Document</h1>
          <p className="page-meta">
            {wordCount(html)} words · saved in this browser
          </p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => setShowHtml((on) => !on)} aria-pressed={showHtml}>
            {showHtml ? 'Hide HTML' : 'Show HTML'}
          </button>
          <button type="button" onClick={startOver}>
            Start over
          </button>
        </div>
      </header>

      <EditoraEditor
        value={html}
        onChange={setHtml}
        plugins={plugins}
        toolbar={toolbar}
        placeholder="Start writing..."
        content={{ minHeight: 360 }}
      />

      {showHtml && (
        <section className="output" aria-label="The editor's HTML">
          <pre>{html}</pre>
        </section>
      )}
    </main>
  );
}
