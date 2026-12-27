# @editora/text-color

## 1.1.1

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1

## 1.1.0

### Minor Changes

- 1b5c12c: The text colour and highlight pickers offer 32 named colours in four tones instead of 12 plain ones, the colours used
  last, and a field for any hex colour. "Automatic" and "No highlight" take a colour off again, also from part of a coloured
  run. The grid works with the arrow keys and says which colour the text has.

### Patch Changes

- Updated dependencies [70c09a9]
- Updated dependencies [70c09a9]
- Updated dependencies [0d8960d]
- Updated dependencies [ac45762]
- Updated dependencies [cedf4da]
  - @editora/core@1.8.0

## 1.0.11

### Patch Changes

- 3f706b0: Fonts, sizes, colours and formatting change the selected words, the same in every browser.

  - Changing the font, size or colour of part of some words that had one before no longer changes the words around them.
  - Font size works in Firefox, where it did nothing.
  - Strikethrough can be turned on before typing in Safari.
  - Clear Formatting clears only the selected words, not everything in the tag around them.
  - The words stay selected after a quote, checklist or colour, so the next command works on them.
  - The spans from earlier changes no longer pile up inside each other.

- Updated dependencies [00b2fb1]
- Updated dependencies [3686e0b]
- Updated dependencies [9132f80]
- Updated dependencies [3f706b0]
- Updated dependencies [3f706b0]
- Updated dependencies [a58e878]
- Updated dependencies [cdbd90c]
- Updated dependencies [5125421]
- Updated dependencies [4443a5c]
- Updated dependencies [20e54fd]
  - @editora/core@1.7.0

## 1.0.10

### Patch Changes

- 775c564: Every button in the plugins' panels and dialogs now has a `type`. The accessibility checker, anchor, source code, code sample, embed, emoji, math, merge tag, preview, special characters, spell check, template and text colour plugins drew some buttons without one, and a button without a `type` submits the `<form>` it sits in. These dialogs open on the page body and the spell check panel's close button already stopped its own click, so no form was submitted in practice; the change keeps it that way wherever a panel is drawn.
- Updated dependencies [fdbf047]
- Updated dependencies [763bebe]
- Updated dependencies [e26aff5]
- Updated dependencies [54c6de4]
- Updated dependencies [8f12f31]
- Updated dependencies [ea114fc]
- Updated dependencies [db9e51e]
- Updated dependencies [abb4ee5]
- Updated dependencies [aeec84b]
- Updated dependencies [7657fd5]
- Updated dependencies [2e88000]
- Updated dependencies [516df24]
- Updated dependencies [2948914]
- Updated dependencies [5e75585]
- Updated dependencies [2ff683f]
  - @editora/core@1.6.0

## 1.0.9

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

## 1.0.8

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/core@1.2.1

## 1.0.7

### Patch Changes

- 24c6fe4: Make `@editora/core`, `@editora/plugins` and `@editora/react` importable on the server, and `<EditoraEditor />` renderable there.

  Before, importing any of them in Node threw (`HTMLElement is not defined`, then `document is not defined`), so a Next.js page whose `'use client'` file imported `@editora/react` returned HTTP 500: client components are rendered on the server first, and the only way to use the editor was `next/dynamic(..., { ssr: false })`. Now:

  - `@editora/core`: `RichTextEditorElement extends HTMLElement` was evaluated when the module loaded. It extends a stand-in class when there is no `HTMLElement`; the custom element is still only ever defined in a browser.
  - `@editora/plugins` and `@editora/text-color`: the text-color plugin read `document.readyState` at module scope, which broke `@editora/plugins`, `@editora/plugins/lite` and `@editora/plugins/text-color`. It now checks that a document exists first.
  - `@editora/react`: while rendering, the editor ran every plugin's `init` hook, also on the server. They build DOM and add listeners (`collaboration` queued an editor claim on every render, which nothing on the server ever takes), and 15 of the 17 in the enterprise set threw and logged `document is not defined` per render. On the server the plugins are now only listed, which is all the toolbar needs. The same goes for the client render that hydrates server HTML: `init` runs right after hydration instead (a client-only render is unchanged), because `collaboration`'s init takes hold of the editor already in the page and inserted its presence bar into the unhydrated HTML, which made React report a hydration mismatch. The inline menu's raw `useLayoutEffect`, which React 18 warns about on every server render, uses the same server-safe wrapper as the toolbar.

  The server renders the editor shell (toolbar and an empty content area) and the content appears on hydration. Checked with Next.js 15 and React 19, `next dev` and a production build: HTTP 200, no hydration messages, typing and the toolbar work.

- Updated dependencies [24c6fe4]
  - @editora/core@1.0.31

## 1.0.6

### Patch Changes

- f1326f5: Ship TypeScript declarations. These packages declare `"types": "dist/index.d.ts"` in their `package.json`, but their build only produced JavaScript, so that file never existed in any published version and TypeScript users got no typings from them (TS7016, or an implicit `any`). Each package now includes a generated `dist/index.d.ts` (plus the declaration files it re-exports under `dist/_types/`), and the release workflow refuses to publish a package whose declared typings are missing.
- Updated dependencies [f1326f5]
  - @editora/core@1.0.19

## 1.0.5

### Patch Changes

- 84dc7ed: Re-release with the build output that was missing from the published packages. The CI publish workflow only built a handful of packages (`verify:release`), and `changeset publish` packs whatever is on disk, so these packages went to npm without their `dist/` folder: the latest published version of each installs but cannot be imported (`main` / `module` / `exports` point at files that are not in the tarball). `@editora/core`, `@editora/react`, `@editora/plugins`, `@editora/themes`, `@editora/ui-core`, `@editora/ui-react`, `@editora/light-code-editor` and `@editora/markdown-editor` were built and are unaffected.

  If you use one of the individual plugin packages, upgrade to this release; `@editora/plugins` (which bundles all of them) was never affected. The release workflow now builds every workspace and refuses to publish a package whose entry points are not in its tarball.

  Also: `@editora/code` and `@editora/plugins` import `@editora/light-code-editor` at runtime but did not declare it; it is now a dependency. `@editora/cli` writes its programmatic entry points (`dist/index.cjs`, `dist/index.mjs`) during `build` instead of relying on gitignored files that only existed on one machine.

## 1.0.4

### Patch Changes

- bb57fc7: Make edits that bypassed the undo stack undoable, and make them notify `onChange`. Lists, font size, font family, text and background colour and clear-formatting never reached the history plugin; link, emoji, table, code-sample and comment edits additionally never fired an `input` event, so controlled editors did not see them. Each now records exactly one undo step through a shared helper, and the history plugin ignores an identical consecutive snapshot. Emoji insertion refuses read-only editors. Comments keep the panel in step with the document on undo, redo and anchor click.
- Updated dependencies [202a5eb]
- Updated dependencies [a1640aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [c26b303]
- Updated dependencies [c913780]
- Updated dependencies [b9b30aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [e74d395]
  - @editora/core@1.0.16
