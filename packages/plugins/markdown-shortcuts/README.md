# @editora/markdown-shortcuts

Markdown typing shortcuts for the [Editora](https://editora-ecosystem.netlify.app/) rich text editor.

Type `## ` for a heading, `- ` for a list, `**bold**` for bold text, and the editor formats it as you go. Undo, or Backspace straight after, takes back the formatting and leaves what you typed.

| Type | You get |
| --- | --- |
| `# ` … `###### ` | Heading 1 to 6 |
| `- ` `* ` `+ ` | Bulleted list |
| `1. ` `1) ` | Numbered list (`3. ` starts at 3) |
| `[ ] ` `[x] ` | Checklist item |
| `> ` | Quote |
| `---` then Enter | Horizontal rule |
| ` ``` ` | Code block dialog (with the code sample plugin) |
| `**bold**` `__bold__` | bold |
| `*italic*` `_italic_` | italic |
| `` `code` `` | inline code |
| `~~struck~~` | strikethrough |

`snake_case_name` and `2*3*4` stay as typed, and nothing happens inside code.

**Pasting Markdown** works too: plain text that clearly is Markdown (a chat assistant's Copy button, a README) comes in with its headings, lists, task lists, tables, code blocks, links and images. Undo gives back the text as pasted, and Cmd/Ctrl+Shift+V pastes plain text. Formatted HTML on the clipboard is left to the editor's usual paste.

## Install

```bash
npm install @editora/markdown-shortcuts
```

It is also in `@editora/plugins` (`import { MarkdownShortcutsPlugin } from '@editora/plugins'`).

## Use

```tsx
import { EditoraEditor } from '@editora/react';
import { HistoryPlugin, ListPlugin } from '@editora/plugins';
import { MarkdownShortcutsPlugin } from '@editora/markdown-shortcuts';

const plugins = [HistoryPlugin(), ListPlugin(), MarkdownShortcutsPlugin()];

export function Editor() {
  return <EditoraEditor plugins={plugins} />;
}
```

```html
<editora-editor plugins="bold italic heading list history markdownShortcuts"></editora-editor>
```

## Options

| Option | Default | |
| --- | --- | --- |
| `rules` | all on except `typography` | Turn single shortcuts off or on, e.g. `{ italic: false, paste: false, typography: true }` |
| `headingLevels` | `[1, 2, 3, 4, 5, 6]` | The heading levels `#` can make |
| `undoWithBackspace` | `true` | Backspace straight after a shortcut puts back what you typed |

`typography` turns `--` into —, `...` into …, `->` into →, and `(c)` into ©.

Full guide: [Markdown Shortcuts Plugin](https://editora-ecosystem.netlify.app/docs/plugins/markdown-shortcuts).

## License

MIT
