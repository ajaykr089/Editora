# @editora/spell-check

## 1.1.1

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1
  - @editora/toast@2.2.4

## 1.1.0

### Minor Changes

- cdbd90c: Spell check has a real dictionary, and no longer touches the document while it checks.

  - The built-in English dictionary has about 92,000 words instead of 10,000, in American and British spelling, so ordinary words such as "onboarding", "workflows" and "colour" are not flagged any more. It is loaded when spell check is first opened. It is derived from SCOWL; the notices are in `DICTIONARY-LICENSE`.
  - Suggestions no longer come from a list of common web search words, which had explicit terms in it.
  - Checking used to wrap each word in a `<span>` inside the document, which could be saved with it. Words are now underlined without changing the HTML.
  - Replacing a word is one undo step, keeps the formatting, and can be done for every occurrence at once.
  - Addresses, file names, merge tags, mentions and names are left alone; the parts of hyphenated words and a misspelled first word of a sentence are now checked.
  - New options: `words`, `dictionary` (another language or your own engine), `language`, `storageKey` and `onAddWord`.
  - The panel sits beside the text instead of over it, is a sheet on phones, and both it and the right-click menu work from the keyboard.

  Escape pressed in the text no longer closes spell check; press it in the panel, or use `F7`.

### Patch Changes

- 415d570: Every plugin panel and dialog shares one design.

  - One accent, taken from the theme's `--rte-color-primary`, one header, one close button and one set of icons, in light and dark.
  - Side panels sit beside the text, as comments does, and become a sheet at the bottom of a phone. They no longer cover the toolbar or the text.
  - Dialogs become a sheet on a phone too.
  - Internal names and shortcut lists are gone from the panels. Labels that nothing shows any more are marked `@deprecated`.
  - Emoji and special characters can be picked with the arrow keys, and Enter in the search inserts the first match.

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

## 1.0.9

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

## 1.0.8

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
  - @editora/toast@2.2.1

## 1.0.7

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/core@1.2.1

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

- cdd091a: Fix two spell-check bugs found via live testing. First, the dictionary used to decide whether a word is misspelled only had ~105 words (mostly function words), so ordinary prose came back as low as 54.5% "accuracy" with words like "rich", "framework", "native", and "runtime" flagged as misspelled. Replaced it with the 10,000 most common English words (MIT-licensed `most-common-words-by-language` package, Google word-frequency corpus), baked into a generated `englishDictionary.ts` with no new runtime dependency.

  Second, upgrading the dictionary exposed a pre-existing bug: `highlightMisspelledWords` wrapped each misspelled word in a `<span>` via `Range.surroundContents`, looping through issues in document order. Wrapping a range splits the text node it's in, which shifted the offsets of every other issue still pointing at that same original node - so only the first misspelled word in a given text node ever got visually highlighted, while the side panel's count (computed from a fresh scan) correctly showed all of them. With the old sparse dictionary this rarely triggered since sentences rarely had two flagged words in the same node; with the real dictionary it showed up on nearly every sentence with multiple errors. Fixed by applying highlights from the highest offset down per text node, so each split only affects the already-processed tail. Verified live: a 5-misspelling sentence now gets all 5 words highlighted with correct suggestions, "Ignore" and toggle on/off still work cleanly, and the original false-positive words no longer appear.

- Updated dependencies [202a5eb]
- Updated dependencies [a1640aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [c26b303]
- Updated dependencies [c913780]
- Updated dependencies [b9b30aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [e74d395]
  - @editora/core@1.0.16
