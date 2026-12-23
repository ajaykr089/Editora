# @editora/citations

[![Version](https://img.shields.io/npm/v/@editora/citations)](https://www.npmjs.com/package/@editora/citations)
[![License](https://img.shields.io/npm/l/@editora/citations)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/citations)](https://bundlephobia.com/package/@editora/citations)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


`@editora/citations` adds native citation authoring to Editora with inline references, bibliography generation, and optional citation-note (footnote) sync.

## Features

- Native framework-agnostic plugin (no framework dependency)
- Works in React (Vite/CRA) and Web Component without code changes
- Inline citations in APA, MLA or Chicago author-date style. The style is saved with the document
- Auto-generated bibliography section (`References`)
- Optional citation-note sync (`Citation Notes` section)
- Multi-instance safe (state, panel, and debounce timers isolated per editor)
- Panel beside the text (a labelled `complementary` region), with labelled controls, usable from the keyboard; it announces what changed
- Light/dark theme support
- Debounced content refresh for performance

## Install

```bash
npm install @editora/citations
```

## Basic Usage (React)

```tsx
import { EditoraEditor } from '@editora/react';
import { BoldPlugin, HistoryPlugin, CitationsPlugin } from '@editora/plugins';

const plugins = [
  BoldPlugin(),
  HistoryPlugin(),
  CitationsPlugin({
    defaultStyle: 'apa',
    enableFootnoteSync: true,
  }),
];

export default function App() {
  return <EditoraEditor plugins={plugins} />;
}
```

## Basic Usage (Web Component)

```html
<editora-editor id="editor"></editora-editor>
<script>
  const editor = document.getElementById('editor');
  editor.setConfig({
    plugins: 'bold history citations',
    toolbar: {
      items: 'bold undo redo | citations citationsRefresh citationsStyle',
    },
  });
</script>
```

Accepted aliases: `citations`, `citation`.

## Toolbar Commands

- `toggleCitationsPanel` -> open/close citations panel
- `insertCitation` -> insert citation at current caret
- `refreshCitations` -> rebuild citation references + bibliography + notes
- `setCitationStyle` -> set `apa | mla | chicago`
- `cycleCitationStyle` -> rotate style in toolbar/dialog
- `getCitationRecords` -> emit `editora:citations-data`, cache on `editor.__citationRecords`, optional callback
- `setCitationsOptions` -> update plugin options at runtime
- `locateCitation` -> focus citation reference by id
- `deleteCitation` -> remove selected/adjacent citation or remove all occurrences by citation id
- `insertRecentCitation` -> reinsert most recent citation (or by citation id) without reopening/reloading

## Keyboard Shortcuts

- `Ctrl/Cmd + Alt + Shift + C` -> open/close citations panel
- `Esc` -> close panel

## Advanced Usage

### Insert citation programmatically

```ts
(window as any).executeEditorCommand?.('insertCitation', {
  author: 'Nielsen',
  year: '2024',
  title: 'Designing Content Workflows',
  source: 'Editorial Systems Journal',
  url: 'https://example.org/editorial-systems',
  note: 'Used in policy baseline section',
});
```

### Switch style + refresh

```ts
const exec = (window as any).executeEditorCommand;

exec?.('setCitationStyle', 'chicago');
exec?.('refreshCitations');
```

### Read citation records

```ts
const exec = (window as any).executeEditorCommand;

exec?.('getCitationRecords', (records) => {
  console.log('records', records);
});

document.addEventListener('editora:citations-data', (event) => {
  const records = (event as CustomEvent).detail?.records || [];
  console.log('records via event', records);
});
```

## Authors and styles

Write people as `Family, Given` and separate them with semicolons: `Smith, Jane Ann; Doe, Alex`. A name without a comma, such as `World Health Organization`, is used as it is. A DOI in `url` is written as `https://doi.org/...`.

The styles follow the author-date rules for a work with authors, year, title, source and address: several authors, no date (`n.d.`), and two works by one author in one year (`2020a`, `2020b`). They do not know the special forms for book chapters, editors, editions, newspapers, court cases and the like, and there are no page numbers in the text. For those, correct the reference by hand after the final refresh, or use a reference manager.

## Edge Cases Covered

- Duplicate citation ids are deduped in bibliography while preserving inline occurrences.
- Invalid custom ids are normalized before use in DOM anchors/backrefs.
- Backspace/Delete on selected or adjacent citation references removes the citation cleanly.
- Deleted citations remain available in the recent list for quick reinsertion in the same session.
- Panel includes direct per-recent-item `Delete` actions to avoid manual id workflows.
- Deleting references and typing updates bibliography/notes via debounced refresh.
- Managed sections are excluded from insertion targets to avoid nested references.
- Repeated refreshes with unchanged references skip expensive DOM rebuilds.
- Runtime option/style changes are scoped to the targeted editor instance.

## Tests

`npm run verify:citations` (repo root) runs the type check, this plugin's tests and the build.
