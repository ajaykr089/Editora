# @editora/find-replace

Find and replace for the [Editora](https://editora-ecosystem.netlify.app/) rich text editor.

Cmd+F (Ctrl+F on Windows and Linux) opens a search panel at the top right of the editor. Every match is highlighted as you type, and you can replace one match or all of them; each is one undo step.

- Match case, whole words (letters outside English included) and regular expressions, with `$1` and `$<name>` in the replacement
- Preserve case: replacing "cat" with "dog" turns "Cat" into "Dog" and "CAT" into "DOG"
- Works with track changes: while changes are tracked, each replacement is a deletion and an insertion to accept or reject
- Matches can cross formatting (`he<b>llo</b>` finds "hello") but never touch mentions, math or embeds
- Highlights use the CSS Custom Highlight API, so searching never changes the HTML, the undo history or what collaborators see (browsers without it, such as Firefox before 140, get boxes drawn over the matches instead)
- Labelled controls and a live count for screen readers; labels for other languages
- `Ctrl+H` opens it at Replace on Windows and Linux; `Esc` closes it and selects the current match

## Install

```bash
npm install @editora/find-replace
```

It is also in `@editora/plugins` (`import { FindReplacePlugin } from '@editora/plugins'`).

## Use

```tsx
import { EditoraEditor } from '@editora/react';
import { HistoryPlugin } from '@editora/plugins';
import { FindReplacePlugin } from '@editora/find-replace';

const plugins = [HistoryPlugin(), FindReplacePlugin()];

export function Editor() {
  return <EditoraEditor plugins={plugins} />;
}
```

With the web component, a `findReplace` toolbar item loads it:

```html
<editora-editor toolbar-items="undo redo | bold italic | findReplace"></editora-editor>
```

## Options

| Option | Default | |
| --- | --- | --- |
| `labels` | English | The panel's text, for other languages |
| `maxMatches` | `5000` | Stop counting there, so a one-letter search in a long document stays fast |
| `captureBrowserFind` | `true` | Cmd/Ctrl+F in the editor opens this panel instead of the browser's find bar |

## Commands

`toggleFindReplace`, `openFindReplace({ find, replace, matchCase, wholeWord, regex, preserveCase })`, `closeFindReplace`, `findNext`, `findPrevious`, `replaceCurrentMatch`, and `replaceAllMatches({ find, replace })`, which replaces without the panel as one undo step.

## From your own code

```ts
import { findInElement, replaceAllInElement } from '@editora/find-replace';

const { matches } = findInElement(element, 'draft', { wholeWord: true });
const count = replaceAllInElement(element, 'draft', 'final');
```

Full guide: [Find and Replace Plugin](https://editora-ecosystem.netlify.app/docs/plugins/find-replace).

## License

MIT
