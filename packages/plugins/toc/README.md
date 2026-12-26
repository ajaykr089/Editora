# @editora/toc

Table of contents for the [Editora](https://docs.editorakit.dev/) rich text editor.

A toolbar button inserts a list of links to the headings of the document. It keeps up with them while people write, so nobody has to update it.

- A changed heading and its entry are one undo step
- Choose the title, how deep it goes (heading 1 to 6) and whether entries are numbered
- Plain HTML: a nested list of links that works on the published page, in an email and without JavaScript
- Headings get readable ids (`whats-new`); an id a heading already has is kept
- With track changes, adding the list is one suggestion, and its updates are none
- Labels for other languages

## Install

```bash
npm install @editora/toc
```

It is also in `@editora/plugins` (`import { TocPlugin } from '@editora/plugins'`).

## Use

```tsx
import { EditoraEditor } from '@editora/react';
import { HeadingPlugin, HistoryPlugin } from '@editora/plugins';
import { TocPlugin } from '@editora/toc';

const plugins = [HistoryPlugin(), HeadingPlugin(), TocPlugin()];

export function Editor() {
  return <EditoraEditor plugins={plugins} />;
}
```

With the web component, a `toc` toolbar item loads it:

```html
<editora-editor toolbar-items="undo redo | heading | toc"></editora-editor>
```

## Options

| Option | Default | |
| --- | --- | --- |
| `title` | `'Contents'` | The line above a new list; `''` for none |
| `depth` | `3` | The deepest heading level to list, 1 to 6 |
| `numbered` | `false` | Number the entries |
| `idPrefix` | `''` | Put before the ids given to headings, when the page has other ids they could clash with |
| `labels` | English | Text for other languages |

A writer can change the first three for a list by double-clicking it.

## Commands

`insertToc({ title, depth, numbered })`, `updateToc({ title, depth, numbered })` and `removeToc`.

## From your own code

```ts
import { tableOfContents } from '@editora/toc';

const entries = tableOfContents(element, { depth: 2 }); // [{ id, text, level, element }]
```

This gives headings without an id one, so your own sidebar can link to them.

Full guide: [Table of Contents Plugin](https://docs.editorakit.dev/docs/plugins/table-of-contents).

## License

MIT
