# @editora/plugin-table

## 1.0.19

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1

## 1.0.18

### Patch Changes

- 617d5d4: TypeScript projects that install these packages compile again. Their typings pointed at source files that import code
  which is not in the package, so `tsc` failed with "Cannot find module '../../shared/…'".
- Updated dependencies [70c09a9]
- Updated dependencies [70c09a9]
- Updated dependencies [0d8960d]
- Updated dependencies [ac45762]
- Updated dependencies [cedf4da]
  - @editora/core@1.8.0

## 1.0.17

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 1.0.16

### Patch Changes

- c53e1b3: Inline code and table headers are readable on a dark page. Inline `code` was a fixed light-grey chip (light text on it was invisible); it is now mixed from the page's colours, and code blocks keep their own background. Table header cells and the row hover use `--rte-color-bg-secondary` instead of a fixed `#f8f9fa`, which left white header cells under light text. Light pages look the same.
- Updated dependencies [a657a45]
  - @editora/core@1.5.3

## 1.0.15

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

## 1.0.14

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/core@1.2.1

## 1.0.13

### Patch Changes

- 44438ee: `<editora-editor>` now runs the keyboard shortcuts in each loaded plugin's `keymap`. Before, it ran only a fixed list, so most plugins' shortcuts did nothing (Mod+Shift+X strikethrough, Mod+Enter page break, Mod+Shift+S source view, the enterprise plugins' keys and more), and the list ran its own command on keys a plugin had claimed (Mod+Shift+M opened emoji instead of math).

  A key now does something only when a loaded plugin handles it; otherwise it is left to the browser. The fixed list blocked its keys even with no plugin for them, so Cmd/Ctrl+P did not print, Cmd/Ctrl+D did not bookmark and Cmd+[ / Cmd+] did not go back or forward. Mod+B, Mod+I and Mod+U stay blocked without the bold, italic or underline plugin, so the browser does not format the text itself.

  The plugins that relied on the fixed list now declare their keys: headings 4–6 (Mod+Alt+4–6), text alignment (Mod+Shift+L / R / J, Mod+Shift+Alt+E), code block (Mod+Alt+E), insert table (Mod+Shift+Alt+T), preview, special characters, footnote (Mod+Alt+F) and full screen. Mod+Alt+7 no longer makes a paragraph: Mod+Alt+0 does, as in Google Docs. The indent plugin no longer binds Tab, which is how keyboard users leave the editor.

  New in the core: `KeyboardShortcutManager` takes `defaults: false`, `registerKeymap(keymap)` and a `canRun` check, and a keymap value can be `{ command, params }` (for example `{ command: 'setTextAlignment', params: 'left' }`). A keymap function that returns `false` leaves the key to the browser.

- Updated dependencies [e807319]
- Updated dependencies [44438ee]
  - @editora/core@1.2.0

## 1.0.12

### Patch Changes

- 58e80e3: Rows and columns added next to header cells are header cells. A column added to a table with a header row put a `<td>` into the header, and a row added above the header row was a row of `<td>`s inside `<thead>`. A new cell is now a `<th>` where it joins a header row or a header column; a row added below the header row is still a body row.
- 58e80e3: The table's row and column commands work on tables with merged cells. They counted cells instead of columns, so once a cell spanned two columns (which the toolbar's own Merge does) a new row came out a cell short, a new column went in at different places in different rows, and Delete Column deleted the merged cell with all its text. A merged cell now grows over a row or column added inside it, Delete Column makes it narrower instead of removing it, and deleting the first row of a cell that spans rows keeps its text in the next row.
- 78c2ce7: The table shortcuts are now Mod+Shift+Enter (add a row below) and Mod+Alt+Enter (add a column to the right). They were Mod+Shift+R and Mod+Shift+C, which belong to the browsers: hard reload in Chrome and Firefox, Reader in Safari, and the DevTools element picker. They also only worked once the table toolbar had been shown. The toolbar's tooltips name the new keys (Cmd on a Mac, Ctrl elsewhere); the "Add row above" button no longer claims the add-row-below shortcut. Tab in the last cell still adds a row.
- Updated dependencies [58e80e3]
- Updated dependencies [58e80e3]
- Updated dependencies [0c23c09]
- Updated dependencies [58e80e3]
  - @editora/core@1.1.2

## 1.0.11

### Patch Changes

- 9723e95: The table plugin's stylesheet (part of `@editora/plugins/styles.css`) only styles tables inside an Editora editor. Its bare `table`, `th` and `td` selectors restyled every table on the page: a data table next to the editor got a 16px margin, a second border, cell borders and an 80px minimum cell width, and in dark mode the editor's table background.
- Updated dependencies [e3468d8]
- Updated dependencies [63b4054]
  - @editora/core@1.0.29

## 1.0.10

### Patch Changes

- b8ce465: Add npm keywords, so the package can be found by searching for what it does (for example "media library", "latex" or "undo") and not only by its name.

## 1.0.9

### Patch Changes

- 5a63464: The table plugin no longer acts on tables outside Editora editors. Its page-wide selection and keyboard handlers treated a table in any contenteditable on the page as its own, so another editor or comment box next to Editora got resize handles and a wrapper (which the browser's undo left behind), the table toolbar, and Tab moving between its cells.
- Updated dependencies [5a63464]
  - @editora/core@1.0.27

## 1.0.8

### Patch Changes

- 946108f: Fix: clicking into a table cell and typing put the text in the wrong place. The first time a table was touched the plugin wrapped it, and moving the table dropped the caret to just after it, so typing landed in the next paragraph (or the heading in Firefox) instead of the cell. The selection is now kept across the wrap, and the table cells no longer set `user-select: none`, which stopped Firefox placing a caret in a cell at all. Verified in Chromium, Firefox and WebKit, together with column resizing.

## 1.0.7

### Patch Changes

- f1326f5: Fix several editor behaviours found while testing the web component and the React wrapper.

  - Table resize handles no longer leak into saved HTML. While the caret was in a table the table plugin put its drag handles (and a `position: relative` anchor style on the header cells) inside the document, and they appeared in every `onChange`, `content-change`, `getContent()`/`getHTML()` and autosave value. They are now stripped from everything the editor emits (new `stripEditorUiArtifacts` / `getCleanEditorHTML` helpers in `@editora/core`), and the table plugin removes the anchor style when the handles go. React's controlled-value comparison uses the cleaned DOM so typing inside a table does not rewrite the content.
  - `@editora/react`: the editor no longer steals focus from other fields. It called `focus()` inside the effect that depends on `onChange` and the config props, so any parent re-render that produced a new `onChange` (an inline arrow function) pulled focus back into the editor: typing in a title field next to a controlled editor lost focus after one character, and a controlled editor could put later characters at the start of the paragraph. It now focuses only on mount and when it becomes editable.
  - `<editora-editor>` keeps its edited content when it is moved in the DOM or reconfigured with `setConfig()`; it used to reset to the original `data-initial-content`.
  - `createPluginManager()`, declared in the typings but never implemented, now exists.

- Updated dependencies [f1326f5]
  - @editora/core@1.0.19

## 1.0.6

### Patch Changes

- 84dc7ed: Re-release with the build output that was missing from the published packages. The CI publish workflow only built a handful of packages (`verify:release`), and `changeset publish` packs whatever is on disk, so these packages went to npm without their `dist/` folder: the latest published version of each installs but cannot be imported (`main` / `module` / `exports` point at files that are not in the tarball). `@editora/core`, `@editora/react`, `@editora/plugins`, `@editora/themes`, `@editora/ui-core`, `@editora/ui-react`, `@editora/light-code-editor` and `@editora/markdown-editor` were built and are unaffected.

  If you use one of the individual plugin packages, upgrade to this release; `@editora/plugins` (which bundles all of them) was never affected. The release workflow now builds every workspace and refuses to publish a package whose entry points are not in its tarball.

  Also: `@editora/code` and `@editora/plugins` import `@editora/light-code-editor` at runtime but did not declare it; it is now a dependency. `@editora/cli` writes its programmatic entry points (`dist/index.cjs`, `dist/index.mjs`) during `build` instead of relying on gitignored files that only existed on one machine.

## 1.0.5

### Patch Changes

- bb57fc7: Fix several ways of losing content. Table: Select All then Insert Table replaced the whole document. Checklist: converting loose root-level text deleted it. Link: a multi-block selection was flattened into a single plain-text `<a>`; it now links per block. code-sample: blocks decayed into a stray "Copy" text node with dead handlers after the first keystroke; they are now `<pre data-lang><code>` with delegated handlers. translation-workflow: unlocking made segments editable in read-only editors. light-code-editor: Backspace beside an emoji left a lone surrogate, Tab replaced a multi-line selection with spaces (it now indents/outdents lines), Replace All needed one Undo per match, and Alt/Cmd+Backspace deleted a single character. markdown-editor: the rich editor remounted on every keystroke and lost focus, and the toolbar inserted a literal `\n`.
- bb57fc7: Make edits that bypassed the undo stack undoable, and make them notify `onChange`. Lists, font size, font family, text and background colour and clear-formatting never reached the history plugin; link, emoji, table, code-sample and comment edits additionally never fired an `input` event, so controlled editors did not see them. Each now records exactly one undo step through a shared helper, and the history plugin ignores an identical consecutive snapshot. Emoji insertion refuses read-only editors. Comments keep the panel in step with the document on undo, redo and anchor click.
- 30bac04: Fix "Add row below" in the table toolbar silently doing nothing. It called `table.insertBefore(newRow, table.rows[rowIndex + 1])` - but `insertBefore` requires the reference node to be a _direct_ child of the node you call it on, and a table row's real parent is `<thead>`/`<tbody>`, never `<table>` itself. Every click threw an uncaught `NotFoundError` inside the button's `onclick` handler, which the browser silently swallows without disrupting the page, so the toolbar looked like it just wasn't responding. Found via live-browser testing (clicking the button produced no visible error, but instrumenting the handler directly surfaced the exception). Fixed by inserting relative to the target row's actual parent, matching the pattern the neighboring, already-correct "Add row above" command uses.
- a24ca1a: Fix inserted tables producing invalid HTML that silently corrupts on any reparse (undo/redo snapshots, copy-paste, or any sanitizer that round-trips through `innerHTML`). Two separate invalid-nesting issues, both constructed via direct DOM calls that the browser renders as-is without validating:

  - `insertTableCommand` inserted the `<table>` with `range.insertNode(table)` at the raw cursor position, nesting it inside whatever block element (usually a `<p>`) the cursor was in. A `<table>` isn't valid content inside a `<p>`, so reparsing the HTML auto-closed the paragraph at the table boundary, splitting it in two.
  - The table-level resize handle was appended as a direct child of `<table>` (`table.appendChild(tableResizeHandle)`), which is just as invalid - `<table>` can only contain `<thead>`/`<tbody>`/`<tfoot>`/`<tr>`/etc. Reparsing foster-parented the handle to just before the table, breaking its `position: absolute` anchor (which is relative to the table) and moving it to a visually wrong spot.

  Both bugs are latent until the first reparse, which `history`'s undo/redo already does on every snapshot restore (`editor.innerHTML = snapshot.innerHTML`) - so inserting a table and then undoing or redoing any edit would corrupt it.

  Fixed by inserting the table as a sibling of its containing block instead of at the raw cursor position (matching the pattern already used by the page-break plugin), and by wrapping the table in a `.rte-table-wrapper` div that holds the resize handle as the table's sibling instead of its child - self-healing, so tables inserted before this fix get wrapped the first time they're interacted with. `deleteTableCommand` now removes the whole wrapper instead of leaving it and the handle behind as orphaned elements. Verified live: insertion, add/delete row, table-level resize, and delete-table all produce markup that survives a reparse unchanged, and the resize handle's on-screen position is pixel-identical to before.

- b9b30aa: Fix the floating table toolbar rendering as unstyled default `<button>` elements (visible OS borders, no icon/hover/dark-mode styling) instead of the app's design system. Unlike every sibling plugin with custom UI (comments, citations, preview, track-changes - all of which self-inject a `<style>` tag at runtime), this plugin only shipped its CSS as a static `table.css` import, relying on the consuming app's bundler to pick it up. A consumer using the web component build - which doesn't process arbitrary plugin CSS imports through a bundler the way a React app's Vite/webpack config does - never got this CSS at all. Now self-injects the toolbar's styles at runtime, matching the established sibling-plugin pattern, so the toolbar is correctly styled regardless of how the plugin was loaded.
- c913780: Fix toolbar icons rendering as solid, unrecognizable blobs (found by the user, who diagnosed it precisely via devtools), and fix a second, related contrast bug found while auditing the rest of the codebase for the same pattern.

  **Root cause 1 - outline icons turned solid.** Several stylesheets forced `fill: currentColor` on every toolbar icon's `<svg>` (or every descendant, via a `svg *` selector on active/pressed buttons) - `.editora-toolbar-button svg`/`.editora-toolbar-icon svg` in the web component's own styles, and the `@editora/themes` package's `index.css`, `default.css` and `dark.css` (base rules, active-state rules, and dark-theme rules alike). Many icons are authored as outlines - root `<svg fill="none">`, with child shapes carrying their own `stroke="currentColor"` and no fill of their own - relying on that root `fill="none"` to stay hollow. Since `fill` is CSS-inherited and a presentation attribute loses to a matching CSS rule, the blanket rule overrode `fill="none"` to `currentColor` on the root (or directly on every descendant), which every fill-less child then inherited too, turning ~40 outline icons (confirmed by grepping every plugin's icon markup for `fill="none"` roots) solid. `@editora/themes`'s `dark.css` had also grown five narrow, per-`data-command` `fill: none !important` workarounds (direction, anchor, spell-check, fullscreen) patching this same root cause one icon at a time; these are now redundant and removed.

  **Root cause 2 - solid-glyph icons losing contrast.** The first-pass fix (scoped to elements with an _explicit_ `fill="#000"`/`"black"` attribute) missed icons like Bold/Italic that declare no `fill` attribute at all and rely on SVG's implicit black default. Left unconverted, these icons stayed literally black even against a dark theme's toolbar background (near-invisible) or a colored active/pressed background (poor contrast) - a real, live-browser-verified regression from the first-pass fix, not present in the original bug report. Fixed by also converting the `<svg>` root to `currentColor` whenever it does _not_ declare `fill="none"` (`svg:not([fill="none" i])`), so fill-less solid icons inherit the button's intended text color while outline icons remain untouched.

  Verified live across both the web component and React (`@editora/react`, via `@editora/themes`), in light and dark themes, in both default and active/pressed button states.

- Updated dependencies [202a5eb]
- Updated dependencies [a1640aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [c26b303]
- Updated dependencies [c913780]
- Updated dependencies [b9b30aa]
- Updated dependencies [bb57fc7]
- Updated dependencies [e74d395]
  - @editora/core@1.0.16
