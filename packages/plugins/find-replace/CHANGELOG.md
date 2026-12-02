# @editora/find-replace

## 0.1.2

### Patch Changes

- 4124420: The find and replace panel stayed pinned to the top (or bottom) of the window after its editor had scrolled out of view, floating over the rest of the page, such as a sticky site header. It still sticks to the window while any of the editor is visible, and now leaves with the editor, in both directions.

## 0.1.1

### Patch Changes

- bb028f7: `replaceAllInElement` replaced nothing in an element that is not on the page (built in code, or on a server with jsdom): it found the matches, then skipped each one as out of date. It now checks that a match is still inside the element instead. The find and replace panel was not affected.

## 0.1.0

### Minor Changes

- 18f5509: New find and replace plugin. Cmd/Ctrl+F in the editor opens a search panel that highlights every match as you type (with the CSS Custom Highlight API, so the HTML and the undo history are untouched), with match case, whole words and regular expressions (`$1` and `$<name>` in the replacement). Replace one match or all of them, each as one undo step; matches can cross formatting but never touch mentions, math or embeds. Import `FindReplacePlugin` from `@editora/plugins` (also in `/lite`) or `@editora/plugins/find-replace`; the web component loads it for a `findReplace` toolbar item. `findInElement` and `replaceAllInElement` search and replace any element from your own code.

### Patch Changes

- Updated dependencies [18f5509]
- Updated dependencies [35d03b8]
  - @editora/core@1.3.0
