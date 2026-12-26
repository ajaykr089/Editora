---
title: Table of Contents Plugin
description: A list of links to the headings of the document that keeps up with them while people write. Choose its title, depth and numbering.
keywords: [editora, plugins, table of contents, toc, headings, outline, rich text editor]
---

# Table of Contents Plugin

A toolbar button inserts a list of links to the document's headings. The list keeps up with the headings while people write: rename one, add one or change its level, and the entry follows.

## Installation and Import

```ts
import { TocPlugin } from "@editora/plugins";
// or: import { TocPlugin } from "@editora/plugins/toc";
// or: import { TocPlugin } from "@editora/toc";
```

## Usage

```tsx
import { EditoraEditor } from "@editora/react";
import { HeadingPlugin, HistoryPlugin, TocPlugin } from "@editora/plugins";

const plugins = [HistoryPlugin(), HeadingPlugin(), TocPlugin()];

export function Editor() {
  return <EditoraEditor plugins={plugins} />;
}
```

With the web component, add `toc` to the toolbar and the plugin loads with it:

```html
<editora-editor toolbar-items="undo redo | heading | toc"></editora-editor>
```

## Working with the list

| To | Do this |
| --- | --- |
| Go to a heading | Click its entry |
| Change the title, depth or numbering | Double-click the list, or select it and press `Enter` |
| Select the list | Click its title, or press `Backspace` right after it |
| Remove it | Select it and press `Backspace` or `Delete` |
| Add a line above or below | Select it and press `Up` or `Down` |
| Move it | Select it, cut it and paste it somewhere else |

The entries are not typed in: they are the headings' own words. A changed heading and its entry are one undo step.

## Command Matrix

| Action | Command | Toolbar |
| --- | --- | --- |
| Insert a list | `insertToc` | `Table of contents` |
| Change the list, or bring it up to date | `updateToc` | |
| Remove the list | `removeToc` | |

`insertToc` and `updateToc` take `{ title, depth, numbered }`.

## Config Options

| Option | Default | What it does |
| --- | --- | --- |
| `title` | `"Contents"` | The line above a new list; `""` for none. |
| `depth` | `3` | The deepest heading level to list, 1 to 6. |
| `numbered` | `false` | Number the entries. |
| `idPrefix` | `""` | Put before the ids given to headings, for a page where `features` may already be the id of something else. |
| `labels` | English | Text for other languages: `name`, `title`, `empty`, `titleField`, `levelsField`, `levels(depth)`, `numbered`, `remove`, `cancel`, `save`. |

```ts
TocPlugin({ title: "In this article", depth: 2, numbered: true });
```

## The saved HTML

```html
<div class="rte-toc" data-type="toc" data-toc-depth="3" role="navigation" aria-label="Contents" contenteditable="false">
  <p class="rte-toc-title"><strong>Contents</strong></p>
  <ul>
    <li><a href="#install">Install</a>
      <ul><li><a href="#on-a-server">On a server</a></li></ul>
    </li>
  </ul>
</div>
```

It is an ordinary list of links, so it works on the published page without JavaScript. Headings without an `id` get one from their words, and one that a heading already has is kept, so older links go on working. If you clean the HTML on your server, allow `id` on headings.

## Your own outline

`tableOfContents` returns the headings of any element, for a sidebar of your own. It gives headings without an id one.

```ts
import { tableOfContents } from "@editora/plugins/toc";

const entries = tableOfContents(content, { depth: 2 });
entries.forEach(({ id, text, level }) => console.log(level, text, `#${id}`));
```

## With other plugins

- **Track changes:** inserting the list is one suggestion. Its updates are not marked, since the changed heading already is.
- **Word and PDF:** the entries stay links to the headings in both files.

## Limits

- The list has no page numbers. In Word, it is a list of links, not a Word table of contents field.
- Headings inside a component's own shadow root are not listed.
