# @editora/smart-paste

[![Version](https://img.shields.io/npm/v/@editora/smart-paste)](https://www.npmjs.com/package/@editora/smart-paste)
[![License](https://img.shields.io/npm/l/@editora/smart-paste)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/smart-paste)](https://bundlephobia.com/package/@editora/smart-paste)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


`@editora/smart-paste` cleans what is pasted from Microsoft Word, Google Docs and web pages, and lets the writer choose how much of its look to keep.

It applies cleanup profiles at paste-time, keeps instance state isolated per editor, and exposes native commands/shortcuts for quick operator control.

## Features

- Native framework-agnostic plugin (no framework dependency)
- Works in React (Vite/CRA) and Web Components without modification
- Word and Google Docs content is cleaned by [`@editora/paste-cleaner`](https://www.npmjs.com/package/@editora/paste-cleaner): lists become real lists, headings real headings, and pictures come along where the clipboard holds them (Word puts them in its RTF)
- Cleanup profiles: `fidelity`, `balanced`, `plain`
- Runtime profile switching and enable/disable toggle
- Accessible panel (`role="dialog"`, `aria-live`, keyboard support, focusable controls)
- Light/dark theme support
- Multi-instance safe command and panel state
- Keyboard shortcut for the panel

## Install

```bash
npm install @editora/smart-paste
```

## Basic Usage (React)

```tsx
import { EditoraEditor } from '@editora/react';
import { HistoryPlugin, SmartPastePlugin } from '@editora/plugins';

const plugins = [
  HistoryPlugin(),
  SmartPastePlugin({
    defaultProfile: 'balanced',
    maxHtmlLength: 250000,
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
    plugins: 'history smart-paste',
    toolbar: {
      items: 'undo redo | smartPaste smartPasteProfile smartPasteToggle',
    },
  });
</script>
```

Accepted aliases: `smartPaste`, `smart-paste`, `smartpaste`.

## Scenario: Legal Policy Update from Mixed Sources

Your compliance team is drafting a policy update. Content comes from:

- Word-based legal clauses
- Google Docs review notes
- Browser-copied HTML from internal wiki

You need to retain meaningful formatting but remove external editor artifacts before publishing.

### Step-by-step flow

1. Open Smart Paste panel: `Ctrl/Cmd + Alt + Shift + V`
2. Choose profile:
   - `Fidelity` for legal sections that need formatting retention
   - `Balanced` for normal editorial cleanup
   - `Plain Text` for strict no-format blocks
3. Paste sample content from Word/Google Docs/wiki
4. Review panel metrics (`source`, `removed`, `output chars`)
5. If incoming content quality degrades, choose another profile in the panel
6. Turn the plugin off in the panel if you need the browser's own paste
7. Re-enable and continue pasting once review is complete

### Why this helps

- Reduces invalid/dirty clipboard markup before it reaches persistence/export
- Gives editors explicit quality controls per paste stream
- Preserves operation speed in large documents with bounded HTML processing

## Toolbar Commands

- `toggleSmartPastePanel` -> open/close Smart Paste panel
- `cycleSmartPasteProfile` -> cycle `fidelity -> balanced -> plain`
- `setSmartPasteProfile` -> set profile directly
- `toggleSmartPasteEnabled` -> enable/disable smart paste
- `setSmartPasteOptions` -> update options at runtime
- `getSmartPasteState` -> emit `editora:smart-paste-state` and return snapshot

## Keyboard Shortcuts

- `Ctrl/Cmd + Alt + Shift + V` -> toggle Smart Paste panel
- `Esc` -> close panel

## Advanced Usage

### Profile-specific overrides

```ts
SmartPastePlugin({
  defaultProfile: 'fidelity',
  profileOptions: {
    fidelity: { keepStyles: true, keepClasses: false, preserveTables: true },
    balanced: { keepStyles: false, keepClasses: false, preserveTables: true },
    plain: { preserveTables: false },
  },
});
```

### Multi-instance React usage (isolated execution)

```tsx
import { useRef } from 'react';
import { EditoraEditor } from '@editora/react';
import { SmartPastePlugin } from '@editora/plugins';

export default function DualEditors() {
  const editorA = useRef<any>(null);
  const editorB = useRef<any>(null);

  return (
    <>
      <EditoraEditor
        plugins={[SmartPastePlugin({ defaultProfile: 'fidelity' })]}
        onInit={(api) => (editorA.current = api)}
      />
      <EditoraEditor
        plugins={[SmartPastePlugin({ defaultProfile: 'plain' })]}
        onInit={(api) => (editorB.current = api)}
      />

      <button onClick={() => editorA.current?.execCommand('setSmartPasteProfile', 'balanced')}>
        Set A Balanced
      </button>
      <button onClick={() => editorB.current?.execCommand('toggleSmartPasteEnabled')}>
        Toggle B Smart Paste
      </button>
    </>
  );
}
```

### Runtime option updates

```ts
(window as any).executeEditorCommand?.('setSmartPasteOptions', {
  maxHtmlLength: 180000,
  labels: {
    panelTitle: 'Paste Quality',
    fidelityText: 'Keep Formatting',
    balancedText: 'Clean Formatting',
    plainText: 'Text Only',
  },
});
```

## Profiles

| Profile | Keeps |
| --- | --- |
| `fidelity` | Structure, colours, alignment, fonts and sizes |
| `balanced` | Structure, links, tables, pictures and alignment, in the look of your document |
| `plain` | The text, with its paragraphs and line breaks |

A picture the browser cannot reach (some Word versions only name a file on the writer's computer) is left out, and a message says so.

## Edge Cases Covered

- Keyboard shortcuts only run when event target/selection is inside an editor
- Explicit command editor context is respected in multi-editor pages
- Read-only editor paste attempts are ignored safely
- Oversized HTML payloads fall back to plain text path
- Disconnected/unmounted editors are cleaned via mutation + lifecycle cleanup
- State getters return snapshots (not mutable internals)
