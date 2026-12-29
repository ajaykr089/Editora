# @editora/document-manager

## 1.1.5

### Patch Changes

- Updated dependencies [cb1f050]
- Updated dependencies [16d4850]
  - @editora/pdf@0.6.0
  - @editora/core@1.10.0

## 1.1.4

### Patch Changes

- Updated dependencies [0877c0a]
- Updated dependencies [5bf05ff]
- Updated dependencies [3e41188]
- Updated dependencies [c36ae5d]
  - @editora/docx@0.5.0
  - @editora/rich-text-convert@0.4.0
  - @editora/pdf@0.5.0
  - @editora/core@1.10.0

## 1.1.3

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1
  - @editora/docx@0.4.1
  - @editora/pdf@0.4.1
  - @editora/rich-text-convert@0.3.2

## 1.1.2

### Patch Changes

- 5fe2678: PDFs hold Arabic, Hebrew, Hindi, Thai and other scripts as they should be read. Right-to-left text runs from the right, with lists, quotes and tables mirrored; the new `dir` option sets the direction when the first letter of a paragraph does not tell it. With the `harfbuzzjs` package passed as `fonts.shaper`, letters join and combine by the rules of the font. Thai, Lao, Burmese and Khmer lines break between words. Letters the code font lacks are written in the body font instead of "?".
- Updated dependencies [b202bfd]
- Updated dependencies [727fdec]
- Updated dependencies [ae9c9fc]
- Updated dependencies [f91df28]
- Updated dependencies [d44d573]
- Updated dependencies [5fe2678]
- Updated dependencies [f59805a]
- Updated dependencies [2900b6a]
- Updated dependencies [81689d0]
- Updated dependencies [d91d5cf]
- Updated dependencies [1a809ce]
- Updated dependencies [2eeb4e1]
  - @editora/core@1.9.0
  - @editora/pdf@0.4.0
  - @editora/rich-text-convert@0.3.1
  - @editora/docx@0.4.0

## 1.1.1

### Patch Changes

- Updated dependencies [70c09a9]
- Updated dependencies [70c09a9]
- Updated dependencies [0d8960d]
- Updated dependencies [34be2be]
- Updated dependencies [00f039f]
- Updated dependencies [ac45762]
- Updated dependencies [cedf4da]
  - @editora/core@1.8.0
  - @editora/pdf@0.3.0

## 1.1.0

### Minor Changes

- 9132f80: The document manager reads and writes real Word and PDF files.

  - **PDF export** writes text that can be selected, searched and read aloud, with headings, links and bookmarks. It used to be a picture of the page.
  - **Word import and export** keep links, pictures, merged cells, colours, sizes, fonts, alignment and comments. Many of these were lost before.
  - An import is one step that Undo takes back, and the button works on its own editor when there are several on the page. The import used to skip the undo history.
  - A card says what could not be kept, and gives the reason when a file cannot be read or made. A server that fails is no longer hidden.
  - A PDF with text its fonts cannot show is not saved without asking: the browser's print dialog is offered instead.
  - Files are named after the first heading instead of always `document`. New options: `fileName`, `word`, `pdf`, `wordImport`, `onImport`, `onExport` and `labels`, for one editor or for all.
  - mammoth, docx, jsPDF and html2canvas are no longer installed.

### Patch Changes

- Updated dependencies [00b2fb1]
- Updated dependencies [3686e0b]
- Updated dependencies [9132f80]
- Updated dependencies [0d797a4]
- Updated dependencies [3f706b0]
- Updated dependencies [3f706b0]
- Updated dependencies [af5fc91]
- Updated dependencies [a58e878]
- Updated dependencies [cdbd90c]
- Updated dependencies [5125421]
- Updated dependencies [4443a5c]
- Updated dependencies [20e54fd]
  - @editora/core@1.7.0
  - @editora/docx@0.3.1
  - @editora/pdf@0.2.0

## 1.0.10

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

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

- b8ce465: Add npm keywords, so the package can be found by searching for what it does (for example "media library", "latex" or "undo") and not only by its name.

## 1.0.6

### Patch Changes

- f1326f5: Ship TypeScript declarations. These packages declare `"types": "dist/index.d.ts"` in their `package.json`, but their build only produced JavaScript, so that file never existed in any published version and TypeScript users got no typings from them (TS7016, or an implicit `any`). Each package now includes a generated `dist/index.d.ts` (plus the declaration files it re-exports under `dist/_types/`), and the release workflow refuses to publish a package whose declared typings are missing.
- f1326f5: Sanitise HTML in three plugins that handled it with hand-rolled code. The preview dialog and the source-view "Save" used a blacklist on a live detached `<div>` (so `<img onerror>` ran during the cleanup, and `javascript:` links with leading whitespace, mixed case or an embedded newline kept their `href`); importing a `.docx` assigned Mammoth's unsanitised output straight into the editor, and the Word/PDF export parsed the document into a live `<div>`. They now use a shared DOMPurify-based helper (formatting, tables, links and images are kept; scripts, event handlers, `javascript:`/non-image `data:` URLs, `srcdoc`, `<style>`, forms, `<base>` and `<meta>` are removed) and an inert `DOMParser` for read-only traversal.
- Updated dependencies [f1326f5]
  - @editora/core@1.0.19

## 1.0.5

### Patch Changes

- 84dc7ed: Re-release with the build output that was missing from the published packages. The CI publish workflow only built a handful of packages (`verify:release`), and `changeset publish` packs whatever is on disk, so these packages went to npm without their `dist/` folder: the latest published version of each installs but cannot be imported (`main` / `module` / `exports` point at files that are not in the tarball). `@editora/core`, `@editora/react`, `@editora/plugins`, `@editora/themes`, `@editora/ui-core`, `@editora/ui-react`, `@editora/light-code-editor` and `@editora/markdown-editor` were built and are unaffected.

  If you use one of the individual plugin packages, upgrade to this release; `@editora/plugins` (which bundles all of them) was never affected. The release workflow now builds every workspace and refuses to publish a package whose entry points are not in its tarball.

  Also: `@editora/code` and `@editora/plugins` import `@editora/light-code-editor` at runtime but did not declare it; it is now a dependency. `@editora/cli` writes its programmatic entry points (`dist/index.cjs`, `dist/index.mjs`) during `build` instead of relying on gitignored files that only existed on one machine.

## 1.0.4

### Patch Changes

- ba12102: Fix "Export PDF" (and "Export Word") giving zero feedback while working, making a slow-but-working export look completely broken. `exportPdf` renders the editor content via html2canvas before building the PDF, and html2canvas's document-clone step alone can take 20-30+ seconds (it clones the whole host document, not just the target element, so cost scales with total page complexity) - during which the button did nothing: no spinner, no disabled state, not even a cursor change. A user has no way to tell a 25-second wait from a hung/broken button, especially since the command was already silent on genuine failure paths too. Found via live testing: clicking Export PDF produced no visible change for 20+ seconds before a PDF actually downloaded. Fixed by disabling the clicked toolbar button and showing an inline spinner (via the existing `__editoraLastCommandButton` toolbar-trigger tracking, so no framework-specific wiring is needed) for the duration of `exportPdf`/`exportWord`, clearing it again on completion or error.
- Updated dependencies [202a5eb]
- Updated dependencies [a1640aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [c26b303]
- Updated dependencies [c913780]
- Updated dependencies [b9b30aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [e74d395]
  - @editora/core@1.0.16
