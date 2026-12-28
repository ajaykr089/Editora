# @editora/citations

## 1.1.3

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

## 1.1.2

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1

## 1.1.1

### Patch Changes

- cedf4da: The editor toolbar is flat: buttons have no box of their own, a thin line separates the groups, and the button that is on
  has a tint of the theme's main colour. This is the default look of the React editor and of the web component, in the
  light, dark and acme themes. The comments icons are drawn as outlines like the others, and plugins no longer draw their
  own frame around their buttons.

  The status bar is as wide as the editor when a side panel is open, the React editor has its bottom border with the status
  bar on, and the web component shows its counts from the start, not only after the first click.

  If your CSS relied on the boxes around toolbar buttons, look at your editor before you ship.

- Updated dependencies [70c09a9]
- Updated dependencies [70c09a9]
- Updated dependencies [0d8960d]
- Updated dependencies [ac45762]
- Updated dependencies [cedf4da]
  - @editora/core@1.8.0

## 1.1.0

### Minor Changes

- 3f706b0: Citations follow APA, MLA and Chicago author-date.

  - Authors are read from `Family, Given; Family, Given`, with the right order, initials, `&` or `and`, and `et al.` for each style. Works without a date and two works of one author in one year are told apart, and the list is sorted.
  - Changes of style, inserting and deleting are undo steps and reach the app at once. The style is read back from a saved document.
  - A citation from the panel goes to where the caret was.
  - Nothing changes in a read-only editor.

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

- 8978921: Keyboard shortcuts no longer clash. With two plugins on one key, one silently won or both ran (Mod+Alt+Shift+C opened the citations panel and the conditional-content dialog together), and some keys belong to the browser or the system and never reach the page. `Mod` is Cmd on a Mac and Ctrl elsewhere.

  Moved:
  - Blockquote: Mod+Shift+9 → **Mod+Shift+.** (Mod+Shift+9 is the checklist's, as in Google Docs)
  - Emoji: Mod+Shift+J → **Mod+Shift+;** (Mod+Shift+J is Justify)
  - Insert image: Mod+Shift+I → **Mod+Shift+G** (Mod+Shift+I opens the developer tools on Windows and Linux)
  - Text direction: Mod+Shift+L / R → **Mod+Alt+Shift+← / →** (Mod+Shift+L / R are Align Left / Right)
  - Track changes: Mod+Shift+T → **Mod+Alt+Shift+X**, as Google Docs' suggesting mode (Mod+Shift+T reopens the last closed tab)
  - Preview: Mod+Shift+P → **Mod+Alt+P** (a private window in Firefox)
  - Full screen: F11 → **Mod+Alt+Shift+F** (the browser's own full screen on Windows and Linux, Show Desktop on a Mac); Escape still leaves it
  - Version diff: Mod+Alt+D → **Mod+Alt+Shift+H**, F8 still works (Mod+Alt+D shows and hides the Dock on a Mac)
  - Approval workflow panel: Mod+Alt+Shift+A → **Mod+Alt+Shift+W** (A is the accessibility checker's)
  - Conditional content dialog: Mod+Alt+Shift+C → **Mod+Alt+Shift+N**, F9 still works (C is the citations panel's)
  - Smart paste panel: Mod+Alt+Shift+S → **Mod+Alt+Shift+V** (S is Insert Special Character)

  No longer on a key, still on the toolbar or in the plugin's panel (their keys were another plugin's or the browser's): Lower Case and Title Case (capitalization), Request Review and Reopen Draft (approval), Conditional Preview's Mod+Alt+Shift+P (F10 still works), Refresh and Cycle Style (citations), Insert Last Block, Run Audit and Realtime (content rules), Data Binding Preview and its F7/F8, Cycle Profile and On/Off (smart paste), Validate (translation workflow), and the slash menu's second key Mod+Shift+7 (Mod+/ still opens it).

- Updated dependencies [e807319]
- Updated dependencies [44438ee]
  - @editora/core@1.2.0

## 1.0.4

### Patch Changes

- f1326f5: Ship TypeScript declarations. These packages declare `"types": "dist/index.d.ts"` in their `package.json`, but their build only produced JavaScript, so that file never existed in any published version and TypeScript users got no typings from them (TS7016, or an implicit `any`). Each package now includes a generated `dist/index.d.ts` (plus the declaration files it re-exports under `dist/_types/`), and the release workflow refuses to publish a package whose declared typings are missing.
- Updated dependencies [f1326f5]
  - @editora/core@1.0.19

## 1.0.3

### Patch Changes

- 84dc7ed: Re-release with the build output that was missing from the published packages. The CI publish workflow only built a handful of packages (`verify:release`), and `changeset publish` packs whatever is on disk, so these packages went to npm without their `dist/` folder: the latest published version of each installs but cannot be imported (`main` / `module` / `exports` point at files that are not in the tarball). `@editora/core`, `@editora/react`, `@editora/plugins`, `@editora/themes`, `@editora/ui-core`, `@editora/ui-react`, `@editora/light-code-editor` and `@editora/markdown-editor` were built and are unaffected.

  If you use one of the individual plugin packages, upgrade to this release; `@editora/plugins` (which bundles all of them) was never affected. The release workflow now builds every workspace and refuses to publish a package whose entry points are not in its tarball.

  Also: `@editora/code` and `@editora/plugins` import `@editora/light-code-editor` at runtime but did not declare it; it is now a dependency. `@editora/cli` writes its programmatic entry points (`dist/index.cjs`, `dist/index.mjs`) during `build` instead of relying on gitignored files that only existed on one machine.

## 1.0.2

### Patch Changes

- bb45a9d: Fix bibliography entries getting a doubled period whenever the author, title, or source field already ends in one. `formatBibliographyEntry` unconditionally appended a literal `.` after each of those fields in every style - but APA/Chicago author names are conventionally entered as `Last, F.` (already period-terminated for the initial), so a real citation like author "Smith, J." rendered as "Smith, J.. (2024)." in the generated bibliography, for every one of the three supported styles.

  Found via live testing: inserting a citation with a standard APA-style author name produced a visibly doubled period in the "References" section. Fixed with a small helper that only appends a period when the field doesn't already end in sentence-terminal punctuation; verified live that APA, MLA, and Chicago bibliography entries all render with correct single punctuation.

- 365ed30: Fix the Citations panel giving sighted users no feedback at all when "Insert Citation" fails validation (e.g. a missing Title) or succeeds. The panel already computed the right message ("Author and title are required.", "Citation inserted.", etc.) and wrote it into a `.rte-citations-live` region - but that element is the standard visually-hidden "sr-only" pattern, meant only for screen readers via `aria-live`. A sighted user who forgot to fill a required field and clicked Insert saw literally nothing happen, with no indication why. Found via live-browser testing. Fixed by also writing the same message into a new, visible status line (red for errors, green for success), while leaving the existing screen-reader announcement untouched.
- Updated dependencies [202a5eb]
- Updated dependencies [a1640aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [c26b303]
- Updated dependencies [c913780]
- Updated dependencies [b9b30aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [e74d395]
  - @editora/core@1.0.16
