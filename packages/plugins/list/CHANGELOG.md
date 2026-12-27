# @editora/plugin-list

## 1.0.14

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1

## 1.0.13

### Patch Changes

- 617d5d4: TypeScript projects that install these packages compile again. Their typings pointed at source files that import code
  which is not in the package, so `tsc` failed with "Cannot find module '../../shared/…'".
- Updated dependencies [70c09a9]
- Updated dependencies [70c09a9]
- Updated dependencies [0d8960d]
- Updated dependencies [ac45762]
- Updated dependencies [cedf4da]
  - @editora/core@1.8.0

## 1.0.12

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 1.0.11

### Patch Changes

- 88d89d9: Lists: making a heading (or preformatted text) a list now gives valid HTML that keeps the heading. Chromium put the list inside the heading (`<h2><ul><li>…</li></ul></h2>`), which is not valid: loaded again, it left an empty heading and the items lost the heading's look. The list now comes out of the heading and each item keeps a heading of its own (`<ul><li><h2>…</h2></li></ul>`); two headings made one list become two items. Switching the list off gives the headings back, and a heading's `id` stays on the first block made from it.
- Updated dependencies [a657a45]
  - @editora/core@1.5.3

## 1.0.10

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

## 1.0.9

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/core@1.2.1

## 1.0.8

### Patch Changes

- b10d11c: Lists get the keys of a word processor. Tab nests an item under the one before it and Shift+Tab moves a nested item back out (Tab used to take the focus out of the editor; Shift+Tab on a top-level item still does, so the focus can always leave). Enter in an empty item moves it out one level, or makes it a paragraph at the top level (Firefox made a `<div>`). Backspace at the start of an item does the same (at the start of the first item it did nothing). Each is one undo step.
- 58e80e3: Switching a list off gives back one paragraph per item. The browsers' own command joined the items into one paragraph with line breaks (`<p>a<br>b</p>`) in Chromium, Firefox and Safari, and Chromium wrapped each in a span with the editor's font. Items before and after the selection now stay in their list, an ordered list keeps its numbering after the gap, and the selection stays on the same text.
- 50bb566: Switching a list between bullets and numbers switches the whole list. The browsers' own command converted item by item, splitting the list where the selection ended, and Chromium wrapped each converted item in a span carrying the editor's font. The list keeps its items, its attributes (a bullet list drops the numbering ones) and the selection.
- Updated dependencies [58e80e3]
- Updated dependencies [58e80e3]
- Updated dependencies [0c23c09]
- Updated dependencies [58e80e3]
  - @editora/core@1.1.2

## 1.0.7

### Patch Changes

- b8ce465: Add npm keywords, so the package can be found by searching for what it does (for example "media library", "latex" or "undo") and not only by its name.

## 1.0.6

### Patch Changes

- 84dc7ed: Re-release with the build output that was missing from the published packages. The CI publish workflow only built a handful of packages (`verify:release`), and `changeset publish` packs whatever is on disk, so these packages went to npm without their `dist/` folder: the latest published version of each installs but cannot be imported (`main` / `module` / `exports` point at files that are not in the tarball). `@editora/core`, `@editora/react`, `@editora/plugins`, `@editora/themes`, `@editora/ui-core`, `@editora/ui-react`, `@editora/light-code-editor` and `@editora/markdown-editor` were built and are unaffected.

  If you use one of the individual plugin packages, upgrade to this release; `@editora/plugins` (which bundles all of them) was never affected. The release workflow now builds every workspace and refuses to publish a package whose entry points are not in its tarball.

  Also: `@editora/code` and `@editora/plugins` import `@editora/light-code-editor` at runtime but did not declare it; it is now a dependency. `@editora/cli` writes its programmatic entry points (`dist/index.cjs`, `dist/index.mjs`) during `build` instead of relying on gitignored files that only existed on one machine.

## 1.0.5

### Patch Changes

- bb57fc7: Make edits that bypassed the undo stack undoable, and make them notify `onChange`. Lists, font size, font family, text and background colour and clear-formatting never reached the history plugin; link, emoji, table, code-sample and comment edits additionally never fired an `input` event, so controlled editors did not see them. Each now records exactly one undo step through a shared helper, and the history plugin ignores an identical consecutive snapshot. Emoji insertion refuses read-only editors. Comments keep the panel in step with the document on undo, redo and anchor click.
- cff57ce: Fix toggling a bullet/numbered list back off leaving its text as bare inline content (a `<span>`/`<br>`) sitting directly under the editable root instead of inside a paragraph. The plugin relies on the browser's native `insertUnorderedList`/`insertOrderedList` for both directions, and the browser's own toggle-off unwraps the `<li>` without re-wrapping it in a block element - every other block-level toggle in this codebase (blockquote, checklist) restores a clean `<p>` on toggle-off, but list never did, since it did no post-processing beyond normalizing text nodes already inside a list.

  Found via live testing: creating a bullet list from a paragraph and then toggling it back off left the paragraph's text as unwrapped inline content with no block container - breaking anything that assumes block-level children (paragraph styling, further block commands, screen reader structure).

  Fixed by wrapping any inline content left directly under the editable root in a `<p>` after the native command runs. Verified live for both bullet and numbered lists: toggling off now always leaves the content inside a proper paragraph.

- Updated dependencies [202a5eb]
- Updated dependencies [a1640aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [c26b303]
- Updated dependencies [c913780]
- Updated dependencies [b9b30aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [e74d395]
  - @editora/core@1.0.16
