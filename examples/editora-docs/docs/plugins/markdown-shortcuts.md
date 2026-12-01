---
title: Markdown Shortcuts Plugin
description: "Format as you type or paste with Markdown: ## for a heading, - for a list, **bold**, `code` and more, with Undo or Backspace to keep what you typed."
keywords: [editora, plugins, markdown, autoformat, shortcuts, rich text editor]
---

# Markdown Shortcuts Plugin

Type Markdown and the editor formats it as you go: `## ` at the start of a line makes a heading, `- ` a bulleted list, `**bold**` bold text. Undo (or Backspace straight after) takes back the formatting and leaves what you typed, so you can still write a literal `# `.

## Installation and Import

```ts
import { MarkdownShortcutsPlugin } from "@editora/plugins";
// or: import { MarkdownShortcutsPlugin } from "@editora/plugins/markdown-shortcuts";
// or: import { MarkdownShortcutsPlugin } from "@editora/markdown-shortcuts";
```

## Usage

```tsx
import { EditoraEditor } from "@editora/react";
import { HistoryPlugin, ListPlugin, MarkdownShortcutsPlugin } from "@editora/plugins";

const plugins = [HistoryPlugin(), ListPlugin(), MarkdownShortcutsPlugin()];

export function Editor() {
  return <EditoraEditor plugins={plugins} />;
}
```

With the web component, name it in `plugins`:

```html
<editora-editor plugins="bold italic heading list blockquote history markdownShortcuts"></editora-editor>
```

## Try it

Type `## ` for a heading, `- ` for a list, or `**bold**`, then press Backspace straight after a shortcut to get the Markdown back.

```tsx live
function MarkdownShortcutsDemo() {
  const plugins = React.useMemo(
    () => [
      HeadingPlugin(),
      BoldPlugin(),
      ItalicPlugin(),
      ListPlugin(),
      ChecklistPlugin(),
      BlockquotePlugin(),
      HistoryPlugin(),
      MarkdownShortcutsPlugin(),
    ],
    [],
  );

  return <EditoraEditor plugins={plugins} defaultValue="<p>Start typing Markdown here.</p>" />;
}
```

## Shortcuts

At the start of a paragraph, followed by a space:

| Type | You get |
| --- | --- |
| `# ` to `###### ` | Heading 1 to 6 (also changes the level of a heading) |
| `- `, `* ` or `+ ` | Bulleted list |
| `1. ` or `1) ` | Numbered list; another number starts the list there (`3. ` starts at 3) |
| `[ ] ` or `[x] ` | Checklist item, unchecked or checked |
| `> ` | Quote |
| ` ``` ` then space or Enter | Code block dialog (needs the code sample plugin) |

On a line of its own, followed by Enter:

| Type | You get |
| --- | --- |
| `---`, `***` or `___` | Horizontal rule |

Around text, as you type the closing characters:

| Type | You get |
| --- | --- |
| `**bold**` or `__bold__` | **bold** |
| `*italic*` or `_italic_` | *italic* |
| `` `code` `` | `code` |
| `~~struck~~` | ~~struck~~ |

A bullet or number typed under a list of the same kind adds to that list. The text after the caret moves into the new block, so `## ` typed before "Title" makes "Title" a heading.

Shortcuts are left alone where they would be wrong: inside code, in list items (no lists inside a list item), and where the opening character follows a letter. That keeps `snake_case_name`, `2*3*4` and `a * b *` as typed.

## Pasting Markdown

Plain text that is clearly Markdown comes in formatted: what a chat assistant's Copy button gives you, a README, notes from a code editor. Headings, bold and italic, links and images, bulleted, numbered and nested lists, task lists (as checklist items), quotes, code blocks and tables all convert.

- **Only clear Markdown.** A paste needs real Markdown structure, such as a heading or two list lines, so a sentence with a dash or `2*3` stays as it is.
- **Only plain text.** When the clipboard carries formatted HTML (copied from a web page or a document), the editor's usual paste keeps that formatting. HTML with no formatting in it, as VS Code puts on the clipboard, does not count.
- **Undo leaves the text.** The paste is two undo steps, the text as pasted and then the formatting, so Cmd/Ctrl+Z gives you the Markdown as it was.
- **Plain text on request.** Cmd/Ctrl+Shift+V pastes the text as it is. Nothing is converted inside code blocks.
- **Safe.** Links and images keep only `http`, `https`, `mailto` and `tel` links, and `http(s)` or `data:image` pictures, and the editor's sanitizer still runs.

Turn it off with `rules: { paste: false }`.

## Undo

Each shortcut is two undo steps: the characters you typed, then the formatting. Cmd/Ctrl+Z (or Backspace straight after the shortcut) takes back the formatting and leaves `## ` or `**bold**` as typed. Load `HistoryPlugin` for Cmd/Ctrl+Z; Backspace works without it.

## Config Options

| Option | Default | What it does |
| --- | --- | --- |
| `rules` | all on, except `typography` | Turn single shortcuts off or on: `heading`, `bulletList`, `orderedList`, `checklist`, `blockquote`, `horizontalRule`, `codeBlock`, `bold`, `italic`, `inlineCode`, `strikethrough`, `paste` (pasting Markdown), `typography`. |
| `headingLevels` | `[1, 2, 3, 4, 5, 6]` | The heading levels `#` can make. `[2, 3]` leaves `# ` as typed. |
| `undoWithBackspace` | `true` | Backspace straight after a shortcut puts back what you typed. |

```ts
MarkdownShortcutsPlugin({
  rules: { italic: false, typography: true },
  headingLevels: [2, 3],
});
```

`typography` turns `--` between words into an em dash (—), `...` into an ellipsis (…), `->` and `<-` into arrows, and `(c)`, `(r)`, `(tm)` into ©, ® and ™. It is off by default because it changes text some people want as typed, such as command-line options.

## Behavior

- Shortcuts run on the browser's `beforeinput` event, so they also work with on-screen keyboards. Text being composed (Chinese, Japanese, Korean input) is left alone.
- With `<editora-editor>`, only editors that load the plugin get the shortcuts. With React, every Editora editor on the page gets them once one loads the plugin.
- The output is the same markup the toolbar makes: `h1`–`h6`, `ul`/`ol`/`li`, the checklist plugin's `ul[data-type="checklist"]`, `blockquote`, `hr`, `strong`, `em`, `code` and `s`. Lists and checklists look right only when their plugins are loaded.
- After inline formatting, an invisible character keeps the caret outside the formatted text, so what you type next is not bold. It is removed as soon as you type or move the caret.

## Validation Checklist

- `## ` then text makes a heading; Backspace straight after puts back `## `.
- `**bold**` then a space: the space and following text are not bold.
- Pasting a Markdown README gives headings and lists; Cmd/Ctrl+Z after it gives the text back.
- `- ` under a list adds an item to it.
- Undo after a shortcut leaves the typed Markdown.
