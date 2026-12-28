# @editora/find-replace

## 0.2.3

### Patch Changes

- 8257055: A plugin's `destroy` hook now runs, once for every `init`.

  - `destroy` runs when an editor is removed, before `<editora-editor>` is built again (`setConfig()`, or a move in the page), when the React editor unmounts, and when a plugin leaves its list. It used to be never called.
  - `destroy` gets `{ editorElement }`, the editor that is going away. The same plugin object can serve several editors, so undo only what was done for that one. The object can be started again afterwards.
  - `<editora-editor>` runs `init` once per build, with `{ editorElement }`. It used to run a second time without it.
  - The React editor runs `init` when the editor is on the page instead of while rendering. A plugin object that stays in the list is no longer started again when other props change.
  - The built-in plugins clean up only the editor that goes away. The others on the page keep their open panels, menus, tracking, approval lock and live connection.
  - With two editors on a page, slash commands work only in the editors that have the plugin, each with its own commands.
  - AI review, agent, authorship and paste cleaner listen from `init` on instead of from the moment they are created. A page that uses these plugins without an Editora editor has to call `init()` itself.

- Updated dependencies [8257055]
  - @editora/core@1.10.0

## 0.2.2

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1

## 0.2.1

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 0.2.0

### Minor Changes

- ed28e3b: Find and replace works with track changes, and can preserve case.

  - While track changes is on, Replace and Replace all used to rewrite the text with no trace, so a reviewer could neither see nor reject them. Each replacement is now recorded as a deletion of the match and an insertion of the new text, by the tracking author, and Accept all / Reject all give the new or the old text. Replace all is still one undo step.
  - Text inserted by a pending tracked change is now searched and edited in place; text a tracked change deleted is not searched.
  - New **Preserve case** toggle in the Replace field (`preserveCase` option on the commands and on `replaceAllInElement`): replacing "cat" with "dog" turns "Cat" into "Dog" and "CAT" into "DOG". New label `preserveCase`.
  - The track-changes plugin now writes `data-track-author` (and `data-track-timestamps="false"` when timestamps are off) on the content while tracking, so other plugins can record changes by the same author.

### Patch Changes

- d88608c: Find and replace: pressing Enter in the Replace field right after typing in the Find field (within the 60 ms before the search runs) replaced a match of the previous search, so it could change the wrong text. It now runs the typed search first and replaces a match of that, as Enter in the Find field already did.
- aba2913: Find & replace in browsers without the CSS Custom Highlight API (Firefox before 140): pressing Enter in Find could replace the match. The current match was shown by selecting it, and Firefox moves the focus into the text when its selection is set, so the Enter meant for "next match" went into the document and replaced the selected word. The matches are now drawn as boxes in a layer over the editor (the current one stronger, outlines in forced-colors mode), which follows scrolling and edits, leaves the focus in Find and the document untouched. Closing the panel still selects the current match.
- Updated dependencies [a657a45]
  - @editora/core@1.5.3

## 0.1.3

### Patch Changes

- f292fdb: Plain Node can now import every package, on any Node version from 16 to the newest release. Until now the ES build
  was published only as `.js` in packages that also ship CommonJS, so Node read it as CommonJS: `import` failed on
  Node 16, 18 and 20.0-20.18, and newer Nodes only managed by guessing from the syntax. Each ES file now also ships as
  an `.mjs` copy, and the `import` condition points Node at it.

  Nothing changes for apps that use a bundler: a new `module` condition, ahead of `import`, keeps webpack (4 and 5),
  Vite, esbuild, Rollup and Next.js on exactly the `.js` files they used before. The `module` and `main` fields,
  `require`, and every existing file path (CDN links and import maps included) are unchanged.

- Updated dependencies [17f7c54]
- Updated dependencies [f292fdb]
  - @editora/core@1.5.2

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
