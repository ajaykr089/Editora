# @editora/code

## 1.1.1

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1
  - @editora/light-code-editor@1.2.6

## 1.1.0

### Minor Changes

- 415d570: Every plugin panel and dialog shares one design.

  - One accent, taken from the theme's `--rte-color-primary`, one header, one close button and one set of icons, in light and dark.
  - Side panels sit beside the text, as comments does, and become a sheet at the bottom of a phone. They no longer cover the toolbar or the text.
  - Dialogs become a sheet on a phone too.
  - Internal names and shortcut lists are gone from the panels. Labels that nothing shows any more are marked `@deprecated`.
  - Emoji and special characters can be picked with the arrow keys, and Enter in the search inserts the first match.

### Patch Changes

- 3f706b0: Page breaks, footnotes, code samples and indents go where they should.

  - **Backspace at the end of a word after a page break, a footnote or a citation deleted the page break, the note or the citation instead of the last letter.** Fixed, and Backspace right after one now deletes it.
  - In Chrome and Safari, a triple click on a paragraph followed by a heading, quote, checklist, alignment, indent, line height, direction or Clear Formatting changed the next paragraph too. Fixed.
  - A page break or code sample goes after the whole list or quote with the caret, not between its items.
  - Deleting text that holds a footnote reference deletes its note too, in the same undo step.
  - Footnotes are saved without `contenteditable`, so readers of a published page cannot type in them. They can be edited again when the document is loaded.
  - `insertFootnote` takes the text of the note.
  - Indent, line height and alignment change each paragraph once (a paragraph in a quote moved twice), indent works from the right in right-to-left text, and taking an indent back leaves clean markup.
  - How a formula, embed or footnote looks while it is selected is no longer saved.
  - The source view no longer opens the first editor on the page when it cannot tell which one is meant.

- 415d570: - The source view opens in the editor's light or dark theme, and puts blocks on lines of their own also when there is text or an image beside them.
  - Embed: a width in percent no longer changes the height to a few pixels.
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
  - @editora/light-code-editor@1.2.4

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
  - @editora/light-code-editor@1.2.2

## 1.0.8

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/core@1.2.1
  - @editora/light-code-editor@1.2.1

## 1.0.7

### Patch Changes

- 58e80e3: Source view (`code` plugin) fixes:

  - **Saving without an edit no longer changes the document.** The formatter put every tag on its own line and trimmed the text between tags, so opening the source view and pressing Save turned `foo<b>bar</b>baz` into "foo bar baz" and `<i>x</i>.` into "x .", and a `<pre>` lost its leading spaces. Line breaks now go only between block elements, inline content and `<pre>` are shown exactly as they are, and Save leaves the document alone when the source was not edited.
  - **Undo takes back a source edit.** Save replaced the content without telling the history, so Undo could not reverse it; it is now one undo step.
  - **Edits are not thrown away without asking.** Escape, the close button and the backdrop closed the dialog at once (only Cancel asked about unsaved changes), and Escape in the find box closed the whole dialog. They now ask first, and an Escape the find box uses only closes the find box.
  - **The dialog can be saved from the keyboard.** Escape in the code also closed the dialog, but in the code editor Escape is the way out of the Tab key (Tab indents; Escape then Tab moves on), so a keyboard user could never reach Save. Escape in the code is now left to the code editor.

- Updated dependencies [58e80e3]
- Updated dependencies [58e80e3]
- Updated dependencies [0c23c09]
- Updated dependencies [58e80e3]
  - @editora/core@1.1.2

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

- bb57fc7: Dialog polish. Dragging out of a dialog input to select text no longer closes the dialog when the mouse is released over the backdrop (shared guard across the plugin dialogs). Dialogs use the editor's typeface instead of mixing serif and sans. Emoji and special-character category tabs are no longer clipped on phone-width viewports. The embed dialog has labelled fields and inline errors. Anchor IDs accept uppercase letters, and a11y-checker suggestions no longer swallow `<label>`/`<th>` elements.
- dbb020d: Fix two more toggle-command bugs found during continued systematic QA:

  - `@editora/code`'s `toggleSourceView` created a brand-new full-viewport source-editor overlay on every click with no check for one already open - repeated clicks (e.g. a double-click, or the `Mod-Shift-S` shortcut pressed twice) stacked duplicate dialogs, same bug class as the prior dialog-overlay-stacking patches. Fixed by removing any existing instance before creating a new one.
  - `@editora/preview`'s `togglePreview` command, despite its name, only ever opened the preview dialog - it had a guard against opening a second one, but nothing wired the button to _close_ an already-open dialog, so once opened it could only be dismissed via the dialog's own close button or Escape, not by clicking the toolbar button again. Fixed by tracking the active dialog's close function and calling it when the command runs while the dialog is already open, making it a genuine toggle.

- Updated dependencies [202a5eb]
- Updated dependencies [a1640aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [c26b303]
- Updated dependencies [c913780]
- Updated dependencies [b9b30aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [e74d395]
  - @editora/core@1.0.16
