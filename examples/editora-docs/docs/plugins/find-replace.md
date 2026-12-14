---
title: Find and Replace Plugin
description: Search the document with Cmd/Ctrl+F, see every match highlighted, and replace one match or all of them, with match case, whole words and regular expressions.
keywords: [editora, plugins, find, replace, search, regex, rich text editor]
---

# Find and Replace Plugin

Cmd+F (Ctrl+F on Windows and Linux) opens a search panel at the top right of the editor. Every match is highlighted as you type, the current one stands out, and the panel says where you are ("3 of 12"). Replace one match at a time or all of them at once; each is a single undo step.

## Installation and Import

```ts
import { FindReplacePlugin } from "@editora/plugins";
// or: import { FindReplacePlugin } from "@editora/plugins/find-replace";
// or: import { FindReplacePlugin } from "@editora/find-replace";
```

## Usage

```tsx
import { EditoraEditor } from "@editora/react";
import { BoldPlugin, FindReplacePlugin, HistoryPlugin } from "@editora/plugins";

const plugins = [BoldPlugin(), HistoryPlugin(), FindReplacePlugin()];

export function Editor() {
  return <EditoraEditor plugins={plugins} />;
}
```

With the web component, add `findReplace` to the toolbar and the plugin loads with it:

```html
<editora-editor toolbar-items="undo redo | bold italic | findReplace"></editora-editor>
```

Load `HistoryPlugin` too, so a replacement can be undone.

## Try it

Click into the editor and press Cmd+F (Ctrl+F on Windows and Linux), or use the magnifier button.

```tsx live
function FindReplaceDemo() {
  const plugins = React.useMemo(
    () => [BoldPlugin(), ItalicPlugin(), HistoryPlugin(), FindReplacePlugin()],
    [],
  );

  return (
    <EditoraEditor
      plugins={plugins}
      defaultValue="<h2>Release notes</h2><p>The <b>editor</b> now ships find and replace. Every editor on the page gets its own panel.</p><p>Editors can search with match case, whole words, or a regular expression like 2026-11-30.</p>"
    />
  );
}
```

## Keys

| Keys | Where | Action |
| --- | --- | --- |
| `Mod+F` | In the editor | Open the panel, with the selected text as the search |
| `Ctrl+H` | In the editor (Windows and Linux) | Open the panel at the Replace field |
| `Enter` / `Shift+Enter` | Find field | Next / previous match |
| `F3` / `Shift+F3`, `Mod+G` / `Mod+Shift+G` | Panel (F3 also in the editor while the panel is open) | Next / previous match |
| `Enter` | Replace field | Replace the current match and go to the next |
| `Mod+Enter` | Replace field | Replace all |
| `Esc` | Panel or editor | Close the panel and select the current match |

Cmd+F takes over the browser's find bar only while the editor has focus. Pass `captureBrowserFind: false` to leave it to the browser; the toolbar button still opens the panel.

## Search options

- **Match case** (`Aa`): "Editor" does not match "editor".
- **Whole words** (`ab`): "cat" does not match inside "concatenate". Letters outside English count as word letters.
- **Regular expression** (`.*`): the search is a JavaScript regular expression, and the replacement can use `$1`, `$<name>` and `$&`. With `(\d{4})-(\d{2})-(\d{2})` and `$3/$2/$1`, 2026-11-30 becomes 30/11/2026. An invalid expression is marked in the field, not thrown.
- **Preserve case** (`AB`, in the Replace field): the replacement takes the case of each match, so replacing "cat" with "dog" turns "Cat" into "Dog" and "CAT" into "DOG". It changes what is written, not what is found; a match in mixed case (`cAt`) gets the replacement as typed.

A match can cross formatting (`he<b>llo</b>` matches "hello") but not paragraphs, list items or table cells. Non-breaking spaces match a typed space. Content that is not editable, such as mentions, math and embeds, is not searched, so a replacement never breaks it. The replacement takes the formatting of the match's first character.

## With track changes

While the Track Changes plugin is tracking, Replace and Replace all are tracked too: each match is kept as a deletion and the new text is added as an insertion, by the tracking author, so a reviewer can accept or reject every replacement like a typed edit. Replace all is still one undo step. Text that a tracked change inserted is searched (it is part of the document as it will read) and is edited in place; text a tracked change deleted is not searched.

## Command Matrix

| Action | Command | Shortcut | Toolbar |
| --- | --- | --- | --- |
| Open or close the panel | `toggleFindReplace` | | `Find and Replace` |
| Open the panel | `openFindReplace` | `Mod-f`, `Ctrl-h` | |
| Close the panel | `closeFindReplace` | `Esc` | |
| Next / previous match | `findNext` / `findPrevious` | `F3` / `Shift-F3` | |
| Replace the current match | `replaceCurrentMatch` | | |
| Replace all | `replaceAllMatches` | | |

`openFindReplace` takes the search to start with: `{ find: 'draft', replace: 'final', matchCase: true, preserveCase: true }`. `replaceAllMatches` with `{ find, replace }` replaces without the panel, as one undo step, and returns true when it replaced something.

## Config Options

| Option | Default | What it does |
| --- | --- | --- |
| `labels` | English | The panel's text, for other languages: `find`, `replace`, `previous`, `next`, `close`, `matchCase`, `wholeWord`, `regex`, `preserveCase`, `replaceOne`, `replaceAll`, `noResults`, `invalidRegex`, and the functions `count(current, total, truncated)` and `replaced(count)`. |
| `maxMatches` | `5000` | Stop counting there ("5,000+"), so a one-letter search in a long document stays fast. |
| `captureBrowserFind` | `true` | Cmd/Ctrl+F in the editor opens this panel instead of the browser's find bar. |

```ts
FindReplacePlugin({
  labels: { find: "Suchen", replace: "Ersetzen durch", noResults: "Keine Treffer" },
});
```

## Searching from your own code

`findInElement` and `replaceAllInElement` work on any element, without the panel:

```ts
import { findInElement, replaceAllInElement } from "@editora/plugins/find-replace";

const { matches, error } = findInElement(content, "draft", { wholeWord: true });
matches.forEach((match) => console.log(match.text, match.range));

const count = replaceAllInElement(content, "draft", "final", { preserveCase: true });
```

`replaceAllInElement` changes the DOM directly (as tracked changes when the element has `data-track-changes="true"`); record the change in the editor's history yourself, or use the `replaceAllMatches` command, which does.

## Behavior

- Matches are painted with the CSS Custom Highlight API, so searching never changes the HTML, the undo history or what collaborators see. Browsers without it (Firefox before 140) get the matches drawn as boxes in a layer over the editor, which does not touch the content either.
- The panel follows edits made while it is open, including a collaborator's.
- When the current match is under the panel and the editor cannot scroll it free, the panel moves to the bottom of the editor.
- Screen readers hear the count and the result of Replace all; the inputs and buttons are labelled, and the options are toggle buttons.
- In a read-only editor the panel only finds; the Replace row is hidden.
- Each editor on the page has its own panel.

## Validation Checklist

- Cmd/Ctrl+F in the editor opens the panel; outside the editor it opens the browser's find bar.
- Replace and Replace all each undo in one step, and `onChange` fires.
- Matches that cross bold or italic text are found and replaced.
- Mentions, math and embeds are left alone.
- With track changes on, Replace all leaves a deletion and an insertion per match, and Accept all / Reject all give the new or the old text.
