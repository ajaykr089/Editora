---
"@editora/find-replace": minor
"@editora/plugins": minor
"@editora/core": minor
"@editora/react": patch
---

New find and replace plugin. Cmd/Ctrl+F in the editor opens a search panel that highlights every match as you type (with the CSS Custom Highlight API, so the HTML and the undo history are untouched), with match case, whole words and regular expressions (`$1` and `$<name>` in the replacement). Replace one match or all of them, each as one undo step; matches can cross formatting but never touch mentions, math or embeds. Import `FindReplacePlugin` from `@editora/plugins` (also in `/lite`) or `@editora/plugins/find-replace`; the web component loads it for a `findReplace` toolbar item. `findInElement` and `replaceAllInElement` search and replace any element from your own code.
