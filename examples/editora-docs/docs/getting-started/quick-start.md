---
title: Quick Start
description: Add Editora, a free WYSIWYG rich text editor, to a React app or a plain HTML page with the web component, in a few minutes.
keywords: [quick start, wysiwyg editor, rich text editor, react, web component]
---

# Quick Start

Quick bootstrap for Editora in React and web component apps.

## Start a new project

```bash
npm create editora@latest
```

It asks for a folder and a starter (a page with the rich text editor, or a whole React, Vue, Angular, Svelte or
Express app), installs it, and prints the command that runs it. See [create-editora](../reference/create-editora.md).

To add Editora to a project you already have, use the [CLI](../reference/cli.md) (`npx @editora/cli add editor`) or the
snippets below.

## React quick start

```tsx
import { EditoraEditor } from "@editora/react";
import { BoldPlugin, ItalicPlugin } from "@editora/plugins";
import "@editora/plugins/styles.css";
import "@editora/themes/themes/default.css";

export function Editor() {
  return <EditoraEditor plugins={[BoldPlugin(), ItalicPlugin()]} placeholder="Start writing..." />;
}
```

Note: plugin UI surfaces (tables, dialogs, pickers) are styled by `@editora/plugins/styles.css`.

## Web component quick start

```html
<editora-editor
  plugins="bold italic"
  toolbar-items="bold italic"
  placeholder="Start writing..."
></editora-editor>
```

## Minimum production checks

- Confirm typing, enter, and undo/redo behavior.
- Confirm toolbar commands affect only focused editor.
- Confirm placeholder appears only when content is empty.
- Confirm theme CSS is loaded before first render.

## Switching from TinyMCE, CKEditor, Tiptap or Lexical

Editora reads and writes HTML, so content saved by TinyMCE, CKEditor or Quill loads as it is. Tiptap and Lexical JSON can be converted with [@editora/rich-text-convert](../content-tools/rich-text-convert.md). For how the editors differ, see [Compare editors](/docs/category/compare-editors) and [Editora vs alternatives](./alternatives.md).

## Next

- Add plugins from `Editor > Plugins`.
- Apply theme strategy from `Theming`.
- Validate multi-instance behavior before release.
