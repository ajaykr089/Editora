---
title: Slash Commands Plugin
description: A "/" command menu for the Editora editor, like Notion's. Type / to turn a line into a heading or list, insert a table, or run commands of your own.
keywords: [editora, plugins, slash commands, slash menu, command menu, notion, block menu, rich text editor]
---

# Slash Commands Plugin

Type `/` at the start of a line or after a space, and a menu of commands opens under the caret. Keep typing to filter it, for example `/head` or `/table`. Pick a command with the mouse, or with the arrow keys and Enter. The `/` and what you typed are removed, and the command runs.

## Installation and Import

```ts
import { SlashCommandsPlugin } from "@editora/plugins/enterprise";
// or: import { SlashCommandsPlugin } from "@editora/plugins/slash-commands";
// or: import { SlashCommandsPlugin } from "@editora/plugins";
```

## Usage

```tsx
import { EditoraEditor } from "@editora/react";
import { HeadingPlugin, HistoryPlugin, ListPlugin } from "@editora/plugins/lite";
import { SlashCommandsPlugin } from "@editora/plugins/enterprise";

const plugins = [HeadingPlugin(), ListPlugin(), HistoryPlugin(), SlashCommandsPlugin()];

export function Editor() {
  return <EditoraEditor plugins={plugins} />;
}
```

With the web component: `<editora-editor plugins="heading list history slashCommands">`.

The `slashcommands` toolbar item adds a button that opens the menu at the caret.

## Built-in commands

These are in the menu unless you set `includeDefaultItems: false`:

| Group | Commands |
| --- | --- |
| Text | Paragraph, Heading 1, Heading 2, Heading 3 |
| Lists and blocks | Bulleted List, Numbered List, Blockquote, Divider |
| Insert | Table 3x3 |
| Formatting | Bold, Italic, Underline, Strikethrough, Clear Formatting |

They use the editor's plugins when they're loaded, such as `HeadingPlugin` for headings. Otherwise they use the browser's own editing commands, so the menu works in a bare editor too.

## Your own commands

Your items come first in the menu, before the built-in ones:

```ts
SlashCommandsPlugin({
  items: [
    {
      id: "callout",
      label: "Callout",
      description: "A highlighted note",
      keywords: ["note", "tip", "info"], // also matched when filtering
      insertHTML: '<div class="callout"><p>Note</p></div>',
    },
    {
      id: "today",
      label: "Today's date",
      action: ({ insertHTML }) => insertHTML(new Date().toLocaleDateString()),
    },
    {
      id: "math",
      label: "Formula",
      command: "insertMath", // any editor command, from any loaded plugin
    },
  ],
});
```

An item does one of three things, in this order of precedence:

- **`action(context)`:** runs your function. `context` gives you:
  - `editor` and `editorRoot`
  - the typed `query` and the `trigger`
  - `executeCommand(name, value)`
  - `insertHTML(html)`

  It can be async.
- **`insertHTML`:** inserts the HTML at the caret.
- **`command`** (with an optional `commandValue`): runs that editor command.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `triggerChar` | `'/'` | The character that opens the menu. |
| `requireBoundary` | `true` | Open only at the start of a line, or after a space or an opening bracket or quote, so `and/or` and URLs don't open it. |
| `includeDefaultItems` | `true` | Include the built-in commands after yours. |
| `items` | | Your commands (see above). |
| `minChars` | `0` | Letters to type after `/` before the menu opens. |
| `maxQueryLength` | `48` | Stop looking for a command after this many characters. |
| `maxSuggestions` | `10` | Most commands shown at once. |
| `itemRenderer(item, query)` | | HTML for one row of the menu, instead of the label. Escape what you put in it. |
| `emptyStateText` | `'No commands found'` | Shown when nothing matches. |
| `panelLabel` | `'Slash commands'` | The menu's accessible name. |

## Keys

| Keys | Where | Action |
| --- | --- | --- |
| `↑` / `↓` | Menu open | Move through the commands |
| `Enter` or `Tab` | Menu open | Run the highlighted command |
| `Esc` | Menu open | Close the menu. It stays closed for that `/`. |
