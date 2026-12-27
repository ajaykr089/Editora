# @editora/plugin-italic

## 1.0.11

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1

## 1.0.10

### Patch Changes

- 617d5d4: TypeScript projects that install these packages compile again. Their typings pointed at source files that import code
  which is not in the package, so `tsc` failed with "Cannot find module '../../shared/…'".
- Updated dependencies [70c09a9]
- Updated dependencies [70c09a9]
- Updated dependencies [0d8960d]
- Updated dependencies [ac45762]
- Updated dependencies [cedf4da]
  - @editora/core@1.8.0

## 1.0.9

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

## 1.0.8

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 1.0.7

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

## 1.0.6

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/core@1.2.1

## 1.0.5

### Patch Changes

- b8ce465: Add npm keywords, so the package can be found by searching for what it does (for example "media library", "latex" or "undo") and not only by its name.
