# Change Log

## 1.6.2

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 1.6.1

### Patch Changes

- 51f3773: The examples in the READMEs work as written again. The CDN import map lacked `@editora/icons/renderer`, so a page made
  from it registered no component at all: add that line if you copied the map. Links in the `@editora/ui-react` README
  pointed at a placeholder.

## 1.6.0

### Minor Changes

- a49c35a: The MCP server (`editora mcp`, and the hosted one at mcp.editorakit.dev) now covers the rich-text editor as well as the UI components:

  - Three tools: `list_editor_plugins` lists the plugins with their toolbar items and imports. `get_editor_plugin` shows one plugin's import, toolbar items, web-component name, options as TypeScript and docs page. `get_editor_setup` returns a working React component or `<editora-editor>` markup with the plugins you name, a toolbar for them, and the install command.
  - Three prompts: `add-rich-text-editor`, `build-ui-with-editora` and `editora-theming`.
  - Resources for the plugin catalog, each plugin, and the editor's props.

  The copy index (`dist/copy-index.json`) now holds this editor data. It comes from the plugins README catalog, each plugin's options type, and the React editor's props.

## 1.5.2

### Patch Changes

- f077122: `editora mcp` now runs on a shared core (`lib/mcp-core.js`) that the hosted MCP server at mcp.editorakit.dev also uses, so both servers answer from the same tool code. `copy_components` and `install_command` accept an optional `packageManager`, and the server answers `initialize` with a protocol version it supports instead of echoing whatever the client sent. Copying with `editora add --copy` is unchanged.

  The MCP Registry entry (`npm run mcp:server-json`) now lists the hosted server as a `streamable-http` remote, and the README points clients that cannot run `npx` to it.

  Names such as `constructor` or `__proto__` no longer match Object.prototype when looking up components to copy (`editora add constructor --copy` reported a copy of 0 files), and the MCP tools check their arguments (types, lengths, at most 30 names per call) before doing any work.

  The MCP tools now have titles and behaviour annotations (all read-only except `copy_components`), return their answers as `structuredContent` described by an `outputSchema`, and the server offers resources: `editora://components` (the catalog) and `editora://components/{name}/api`. A component name for an API page may only hold letters, digits, spaces, `-` and `_`: a name with `/` and `..` could read other Markdown files.

## 1.5.1

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 1.5.0

### Minor Changes

- 0461297: `editora doctor` checks a project's Editora setup and prints the command that fixes each problem: @editora packages in
  package.json but not installed, installed versions that miss package.json or a package's peers (@editora/react and
  @editora/core, for example), a package that defines custom elements loaded in two versions (following what the app
  really loads, through nested node_modules and pnpm's store), react and react-dom of different versions, stylesheets no
  source file imports (fixed with `editora add <name> --write`), and Next.js app/ files that import the editor without
  'use client'. It only reads, exits with status 1 when a check fails, and `--json` prints the report.
- a310db2: `editora theme --brand <color>` makes an Editora UI theme from a brand colour: the 12-step accent scale (and its alpha
  scale, contrast, surface and indicator colours) for light and dark, built in OKLCH with the brand as step 9 and the
  other steps following ui-core's own palettes at the brand's hue. It checks the contrast the brand decides (text on the
  brand colour, accent text on the page, the brand against the page for focus rings), picks white or a dark tint for text
  on the brand, moves focus rings to the accent text colour when the brand is too light, and suggests a nearby brand
  colour when no text colour reads on it. The tokens come from the project's own @editora/ui-core (createThemeTokens):
  a module for ThemeProvider with @editora/ui-react, or a stylesheet (--format css) with light on :root and dark under
  [data-theme="dark"]. --dry-run, --json, --check (exit 1 on contrast failures) and --out are supported.
- 6752d68: `editora update` brings copied components (from `add --copy`) up to date with the source the CLI copies from now and
  keeps your edits: files only upstream changed are replaced, files only you changed are left alone, new upstream files
  are added, and files you both changed are merged line by line. The merge base is the file as it was first copied,
  rebuilt from the commit editora.json records and checked against the recorded hash; lines both sides changed get
  git-style conflict markers and the run exits with status 1. Copies made with --source now record the checkout's
  commit when its sources are committed, so they can be updated the same way.
- 83af574: `editora upgrade` moves every @editora package in package.json to its latest release in one install, so packages that
  are released together (core, plugins, react, themes...) stay in step. It asks the registry npm is configured with,
  keeps each range's style (^, ~ or an exact version, with --save-exact or --exact for the package manager), leaves
  workspace:, file: and git ranges alone, and flags moves to a new major or a new 0.x minor as breaking. `upgrade core
react` limits it to some packages; --dry-run prints the plan and --json the report.
- 3b3cea3: `editora add --write` (and `editora init --write`) adds the stylesheet imports to the app's entry file after the
  install: src/main.tsx for Vite, app/layout.tsx or pages/_app.tsx for Next.js, app/root.tsx for Remix and React Router,
  the frontmatter of src/layouts/Layout.astro for Astro. It shows each line it adds, only adds lines that are missing
  (before the app's own stylesheet, so that still comes last), and changes nothing on a second run, a dry run or a failed
  install. Without --write nothing changes, and the printed next steps now mention it.
- 8bee901: Five blocks for writing apps, copied with `npx @editora/cli add <name>` like the other blocks: `block-document-editor`
  (a title, the editor with a full toolbar and Markdown shortcuts, word count and autosave), `block-notes` (a searchable
  notes list beside the editor, kept in localStorage), `block-post-editor` (a CMS post: title, an address that follows
  it, excerpt, body, status, publish time and tags, checked before saving), `block-email-composer` (recipients, subject
  and preview text, a sandboxed preview of the email-safe HTML from @editora/email-html with its warnings, and the HTML
  and text parts handed to onSend) and `block-docx` (open or drop a Word file onto the editor and download it as .docx,
  with @editora/docx). They import the editor's stylesheets themselves, and the CLI installs the packages each needs.

### Patch Changes

- 6e2cb6a: `editora add block-controls` works again. Every name starting with `block-` was taken for a page block, so the BlockControls component said "Unknown name: block-controls. Did you mean block-controls?" with `--copy`, and was copied instead of installed without it.
- eb44fb0: The help text groups its options by what they apply to (copying source, theme, registry build), with `--json`,
  `--package-manager`, `--help` and `--version` under Options instead of under the block list, and says which commands
  take `--json` (list, doctor, diff, upgrade, update, theme). The package now ships TypeScript declarations for its
  programmatic API (`run`, `resolveTarget`, `listTargets`, `findPackageManager`, `installCommand` and the rest), for
  `require` and `import` under NodeNext as well as bundler resolution.
- fff2fb4: `package.json` now has `mcpName: "io.github.ajaykr089/editora"`, which the official MCP Registry checks before it lists `editora mcp`, and `npm run mcp:server-json` writes the registry entry for the current version.
- afb5dc7: `editora add <name> --copy`: the copied sources compile in an app made from Vite's React TypeScript template (React 19 types, `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`, `erasableSyntaxOnly`). Copying every component used to give 137 type errors in such an app. Dialog and AlertDialog can now be copied too: they imported their types from the `@editora/ui-core` root, so the CLI refused them.

  ui-react's typings use `React.JSX.IntrinsicElements` for the `as` prop instead of the global `JSX` namespace, which React 19's types no longer have. Nothing changes at runtime.

- d98b663: New package `create-editora`: `npm create editora@latest` starts a new project with Editora set up. It asks for a folder and a starter (a page with the rich text editor, or the React, Vue, Angular, Svelte or Express app starter), copies it in, installs it with the package manager that started it, and makes a git repository with a first commit. `npm create editora@latest my-app react` skips the questions.

  `@editora/cli`: with no project to add to, `add` and `init` now suggest `npm create editora@latest`.

## 1.4.6

### Patch Changes

- 21b2691: `editora add workflow` installs `@editora/workflow`, the workflow builder.

## 1.4.5

### Patch Changes

- 4125871: New `ui-row` and `ui-col` layout elements, and `Row` and `Col` in React: a 12-column grid (any count with `columns`) in the style of Bootstrap's rows and columns.

  - `span` takes a column count, `fill` (share the row equally, the default), `auto` (content width) or `full`. `sm`, `md`, `lg` and `xl` set the span from 640, 768, 1024 and 1280px up. A column with only those stacks full width on smaller screens.
  - `offset`, `order` and `align` place a single column. On the row, `cols` sizes every child that has no span (card grids), `gap`, `rowgap` and `columngap` set the gutter, and `align`, `justify` and `nowrap` control alignment and wrapping.
  - Every attribute also takes a per-breakpoint JSON object, such as `span='{"initial":12,"md":6}'` (a plain object in React).
  - Values that are not plain CSS are ignored, so attribute text can never reach the element's stylesheet as markup.

  Importing `@editora/ui-core/row` also registers `ui-col`. `Row` and `Col` are hook-free and also exported from `@editora/ui-react/server`.

  `npx @editora/cli add row` and `add col` install them.

## 1.4.4

### Patch Changes

- 2a81eb8: Fixes to the blocks that `editora add block-…` copies, found while building the starters:

  - They no longer break `npm run build` in a new Vite React app: the dashboard, empty state, FAQ, 404 and pricing blocks had unused imports, which the template's TypeScript settings reject. `npm run check:blocks` now checks for them.
  - The sign-in and sign-up blocks take the addresses of their links: `signUpHref`, `resetHref`, `signInHref`, `termsHref` and `privacyHref`. They used to be `#signup`-style placeholders. Both blocks also take `errors` to show a server's message under its field.
  - In the sign-in block, `providers` chooses which sign-in buttons appear (`[]` for none), and `defaultEmail` fills in the email field.
  - The sign-up block passes `terms` to `onSubmit`, and its strength hint no longer calls a short password such as `Ab1!` strong. Messages in both blocks are announced when they appear.
  - The 404 block is a section, so it no longer adds a second `<main>` to your page, and it shows its search box only when it has `onSearch`.
  - The app shell block has an `actions` slot for header controls. Its drawer closes when you pick a page or press Escape, which puts focus back on the Menu button.
  - The settings block's avatar shows the initials of the first and last name.

## 1.4.3

### Patch Changes

- b0cf8e7: The checkout block (`editora add block-checkout`) put its order summary in an `<aside>`. On a page that wraps the block in `<main>`, as most do, axe reports `landmark-complementary-is-top-level`: a complementary landmark belongs at the top level, not inside the main content. The summary is now a `<section aria-labelledby="summary-title">`, still a named region screen readers can jump to.

## 1.4.2

### Patch Changes

- fe383f5: New package: `@editora/pdf` writes PDFs with real text from rich-text content, with no dependencies. It takes the same document tree as `@editora/docx`, so with `@editora/rich-text-convert` it works from Tiptap, ProseMirror, Lexical, Slate, Plate, Portable Text, Editor.js, HTML and Markdown.

  - Text can be selected, searched and copied; links work, including `#anchor` links to headings; headings become bookmarks.
  - Headings, marks, nested and task lists, quotes, code blocks, rules and page breaks; images (JPEG with EXIF orientation, PNG with transparency, other formats through a canvas in browsers); tables with content-based widths, merged cells, repeated header rows and rows split across pages.
  - Built-in fonts, or your own `.ttf`/`.otf`/`.ttc` files with fallbacks for other scripts, cut down to the glyphs used.
  - Tagged for screen readers. With every font embedded, a title and alt text on every image, the file declares and passes PDF/UA-1 (checked with veraPDF).
  - Headers, footers and page numbers.
  - `@editora/pdf/ui` adds `downloadPdf` and `openPdf` with a report card, and `npx @editora/pdf notes.md -o notes.pdf` converts files from the command line.

  Anything that cannot go into the PDF is listed in `warnings`. Arabic, the Indic scripts and Thai are written without shaping for now, and right-to-left text left to right; both are warned about.

  `editora list` now includes `pdf`.

## 1.4.1

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.

## 1.4.0

### Minor Changes

- 2420ba2: `editora diff` shows what changed in copied components, compared with what was copied and with what copying again would write: up to date, upstream updates, your edits, conflicts, missing and new files, with a unified diff (`--check` for CI, `--json`). `editora registry build <dir>` makes a copy index of your own components to serve with them, for `editora add <name> --copy --registry <url>`. Also fixes `--registry` copies of files outside Editora's own folder layout, which were written without their file name.
- 3080530: Eight more copyable blocks: `block-signup`, `block-pricing`, `block-orders`, `block-checkout`, `block-team`, `block-faq`, `block-empty-state` and `block-not-found` (`npx @editora/cli add block-pricing`). Links in `block-login` now keep their contrast on dark surfaces.

## 1.3.0

### Minor Changes

- 797d36a: `editora add block-login` (and `block-settings-profile`, `block-dashboard`, `block-app-shell`, `block-chat`) copies a ready-made page section built from `@editora/ui-react` into your project. `--copy --js` writes JavaScript instead of TypeScript, compiled with the project's own TypeScript, and is remembered. `--copy --registry <url|file>` copies from another registry's index in the same format, with every file checked against its hash. `editora.json` no longer records version numbers, which were those of the release before the copied sources; it keeps the commit.
- aa590a1: `editora mcp` runs a Model Context Protocol server over stdio for AI coding tools (Claude Code, Cursor, VS Code, Windsurf): `list_components`, `get_component_docs` (the API reference of a component), `get_component_source` (the files a copy would write), `copy_components` (as `add --copy`) and `install_command`. Add it with `{ "command": "npx", "args": ["-y", "@editora/cli", "mcp"] }`.

### Patch Changes

- b7ecc22: New `DataList` (and `ui-data-list`): label and value pairs (record details, order summaries, metadata) as a native description list, which screen readers announce as terms and their descriptions. Horizontal or vertical, sizes, a fixed label column (`labelWidth`), `divided` rows, label alignment, and an `items` shortcut for plain text; a horizontal list stacks when its container is narrower than 30rem. `editora add data-list` knows the new name.

## 1.2.0

### Minor Changes

- 871a8cf: `editora add <name> --copy` copies a component's source into your project, to own and edit it (as shadcn/ui does), instead of installing the package. It copies the component and exactly the files it imports, renames the copied custom elements to your prefix (`app-button`; `--prefix`) so they never collide with an installed `@editora/ui-core`, checks every downloaded file against its SHA-256, and remembers the folder, prefix and file hashes in `editora.json`, so a later copy updates the files you did not change and keeps the ones you did. Options: `--dir`, `--prefix`, `--elements`, `--overwrite`, `--source <checkout>`, `--no-install`. Also lists the new UI components.

## 1.1.0

### Minor Changes

- a7bcac9: The CLI now uses your project's package manager, shows how to use what it installed, and has `init` and `list`.

  - **The package manager comes from your project.** The `packageManager` field or the lock file (`pnpm-lock.yaml`, `yarn.lock`, `bun.lock`, `package-lock.json`) of the nearest folder decides, so `npx @editora/cli add button` in a pnpm project runs `pnpm add` instead of `npm install` (which made a second lock file). `--package-manager` still wins.
  - **Next steps after installing**: the stylesheets to import once, in the entry file of your framework (`src/main.tsx`, `app/layout.tsx`...), and a few lines that use each name. Components share one import line.
  - **`editora init`** names the project, framework and package manager, asks what to set up (or takes names), and installs it.
  - **`editora list [search]`** shows every name by group, and `--json` prints them for scripts.
  - **More names**: `web-editor`, `markdown-editor`, `ui-core`, `ui-sortable`, `ui-editor`, `icons`, `plugins`, `themes`, `collaboration`, `ai-review`, `agent`, `authorship`, `paste-cleaner`, `content-a11y`, `rich-text-convert`, `email-html`, `docx` and `ui-testing` (installed as a development dependency), and any package name such as `@editora/docx`. A misspelt name gets suggestions.
  - **Checks**: with no `package.json` nothing is installed; a React package in a project without React gets a note with the command that adds it; a failed install says so and keeps the package manager's exit status.
  - `editor` (and `all`) also install `@editora/core`, and `markdown-editor` installs `@editora/themes`, which package managers that skip peer dependencies left out.
  - `ui-sortable` now installs `@editora/ui-sortable` (it was the Sortable of `@editora/ui-react`, which `sortable` still is), and `ui-editor` installs `@editora/ui-editor` (it was the React editor).

### Patch Changes

- 3ce76a9: `editora add` now knows `icon-cloud`, `navigation-provider` and `editora-preload-style`, the components that `@editora/ui-react` gained since the last CLI release. Before, `npx @editora/cli add icon-cloud` stopped with "Unknown feature(s)".
- 8be001c: `add toast` no longer tells you to import `@editora/toast/toast.css`. Since `@editora/toast` 2.2 the main entry puts its own styles on the page with the first toast, so the import was an extra step that also bundled about 5 KB of CSS that was never used. The `all` bundle still lists `toast.css`, because the toast API in `@editora/ui-react` uses `@editora/toast/lite`, which has no built-in styles.

## 1.0.7

### Patch Changes

- 59c675b: `editora add` accepts every component that `@editora/ui-react` exports. The list it checked names against was out of date and refused 65 of them (`carousel`, `sortable`, `tree`, `rating`, `file-upload`, `multi-select`...) with "Unknown feature(s)", although the README says any of them works; a test now compares the list with the exports of `@editora/ui-react`.

  When the package manager could not be started (it is not installed, or it is a `.cmd` file on Windows), the CLI printed "Installing with ..." and exited with status 1 without saying why. It now reports the error, and on Windows runs the install through the shell so that npm, pnpm and yarn can start at all (the Windows part has not been tried on Windows).

- 59c675b: Rewrite the READMEs of `@editora/cli`, `@editora/icons`, `@editora/react-icons` and `@editora/performance`, and add one to `@editora/ui-editor`, which had none. They are the npm pages of these packages, with screenshots and examples.

  The CLI README shows real terminal output (every command and the JavaScript example in it are run against the CLI and compared with the text, `npm run check:readme-examples`). The other READMEs have examples that are type-checked and run in Chromium, and their screenshots are taken from the same examples (`npm run readme:screenshots`).

  Things the READMEs now get right that they did not: only 21 of the 504 icons have a solid variant and 2 a duotone one; importing anything from `@editora/icons` or `@editora/react-icons` brings the whole catalog (about 48 KB and 57 KB gzipped), so named imports are not smaller; `registerWithEditoraUI(registerIcon)` must not be used with `@editora/ui-core`, because its registry then wins over the built-in icons and every `<ui-icon>` draws the plain outline; `@editora/react-icons` has no `'use client'` directive, so in the Next.js App Router its icons belong in Client Components; `editora add` does not read lock files, so in a pnpm, yarn or bun project it needs `--package-manager` or the matching `dlx`. `@editora/performance` documents that its memory manager cancels every registered timer when the heap is high, that the heap size exists only in Chromium, that the monitor times one operation at a time, and that most of it needs `window`; `@editora/ui-editor` says that its six elements are provided by `@editora/ui-core` and that loading it registers nothing, because `@editora/ui-core` is imported first and defines the same tags.

## 1.0.6

### Patch Changes

- 84dc7ed: Re-release with the build output that was missing from the published packages. The CI publish workflow only built a handful of packages (`verify:release`), and `changeset publish` packs whatever is on disk, so these packages went to npm without their `dist/` folder: the latest published version of each installs but cannot be imported (`main` / `module` / `exports` point at files that are not in the tarball). `@editora/core`, `@editora/react`, `@editora/plugins`, `@editora/themes`, `@editora/ui-core`, `@editora/ui-react`, `@editora/light-code-editor` and `@editora/markdown-editor` were built and are unaffected.

  If you use one of the individual plugin packages, upgrade to this release; `@editora/plugins` (which bundles all of them) was never affected. The release workflow now builds every workspace and refuses to publish a package whose entry points are not in its tarball.

  Also: `@editora/code` and `@editora/plugins` import `@editora/light-code-editor` at runtime but did not declare it; it is now a dependency. `@editora/cli` writes its programmatic entry points (`dist/index.cjs`, `dist/index.mjs`) during `build` instead of relying on gitignored files that only existed on one machine.

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## 1.0.5 (2026-09-05)

**Note:** Version bump only for package @editora/cli

## 1.0.1 (2026-03-08)

**Note:** Version bump only for package editora
