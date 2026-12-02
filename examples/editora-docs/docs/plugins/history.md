---
title: "Undo and redo history for a rich text editor"
sidebar_label: History Plugin
description: "Add undo and redo to a JavaScript or React rich text editor: keyboard shortcuts, word-by-word undo steps, separate history per editor, and undo from your own buttons with the Editora History plugin."
keywords:
  [
    undo redo rich text editor,
    editor undo history,
    react editor undo,
    javascript wysiwyg undo redo,
    contenteditable undo,
    editora history plugin,
  ]
---

# Undo and redo history for a rich text editor

The History plugin gives an Editora editor undo and redo: the usual keyboard shortcuts, Undo and Redo toolbar buttons, and undo steps that feel natural, so one undo takes back a word you typed rather than a single letter. It works the same in React and in the `<editora-editor>` web component, and it is free and MIT licensed like the rest of Editora.

:::tip Looking for a history you can replay later?
Undo history lasts while the document is open. To record how a document was written, who typed or pasted each part, and play the writing back afterwards, see [Writing replay and authorship](../content-tools/authorship).
:::

## Add undo and redo

```bash
npm i @editora/react @editora/plugins
```

```tsx
import { EditoraEditor } from "@editora/react";
import { BoldPlugin, ItalicPlugin, HistoryPlugin } from "@editora/plugins";
// Or only this plugin: import { HistoryPlugin } from "@editora/plugins/history";

const plugins = [BoldPlugin(), ItalicPlugin(), HistoryPlugin()];

export function Editor() {
  return <EditoraEditor plugins={plugins} defaultValue="<p>Hello</p>" />;
}
```

`HistoryPlugin` is also exported from `@editora/plugins/lite`, the smaller entry point with the common plugins.

## Try it

Type a few words, make one bold, then press Ctrl+Z (⌘Z on a Mac) to step back and Ctrl+Shift+Z or Ctrl+Y (⌘⇧Z on a Mac) to step forward again.

```tsx live
function HistoryDemo() {
  const plugins = React.useMemo(
    () => [BoldPlugin(), ItalicPlugin(), HistoryPlugin()],
    [],
  );

  return (
    <EditoraEditor
      plugins={plugins}
      defaultValue="<p>Type a few words here, make one of them bold, then undo and redo.</p>"
    />
  );
}
```

## Keyboard shortcuts and toolbar

| Action | Windows and Linux | Mac | Toolbar | Command |
| --- | --- | --- | --- | --- |
| Undo | Ctrl+Z | ⌘Z | Undo | `undo` |
| Redo | Ctrl+Y or Ctrl+Shift+Z | ⌘Y or ⌘⇧Z | Redo | `redo` |

## How undo steps are grouped

An undo step is what one press of Undo takes back. The plugin groups changes the way people expect:

- **Typing is grouped by word.** Letters typed in a row join one step, and a space or a new line ends it, so Undo takes back the last word.
- **A pause starts a new step.** If you stop typing for a second, what you type next is a new step. A long run of typing is also split every few seconds, so one Undo never removes a whole paragraph.
- **Moving the caret starts a new step.** Clicking somewhere else, or moving with the arrow keys, Home, End, Page Up, Page Down or Tab, ends the current step.
- **Deleting is grouped the same way** as typing: a run of Backspace or Delete presses is one step.
- **Typing over a selection is its own step**, as is deleting a selection.
- **Formatting and structure are one step each:** making text bold, inserting a table, adding a list or a link.
- **After Undo or Redo the caret goes back** to where the change happened.

Each editor keeps up to 200 undo steps. In a very long document the oldest steps are dropped earlier, so the history stays within a fixed amount of memory; the newest step is always kept.

## Several editors on one page

Every editor has its own history. Undo in one editor never changes another, and the shortcuts act on the editor you are typing in.

## Undo and redo from your own buttons

Run the `undo` and `redo` commands from your own controls. In React, keep the editor from `onInit`:

```tsx live
function OwnButtons() {
  const editorRef = React.useRef(null);
  const plugins = React.useMemo(() => [BoldPlugin(), HistoryPlugin()], []);

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <button type="button" onClick={() => editorRef.current?.execCommand("undo")}>
          Undo
        </button>
        <button type="button" onClick={() => editorRef.current?.execCommand("redo")}>
          Redo
        </button>
      </div>
      <EditoraEditor
        plugins={plugins}
        onInit={(editor) => {
          editorRef.current = editor;
        }}
        defaultValue="<p>Type something, then use the buttons above.</p>"
      />
    </div>
  );
}
```

## Changes made by plugins

Typing, formatting and the built-in plugins (tables, lists, links, checklists, footnotes and the rest) record their changes, so each can be undone. If you write a [custom plugin](../guide/custom-plugins) that changes the document directly, check that Undo takes its change back.

## Related

- [Writing replay and authorship](../content-tools/authorship): record how a document was written and replay it later.
- [Keyboard shortcuts](../guide/keyboard-shortcuts): every shortcut in the editor.
- [Plugins](../packages/plugins): the full plugin catalogue and presets.
