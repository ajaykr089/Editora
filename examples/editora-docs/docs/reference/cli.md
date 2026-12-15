---
title: CLI
description: Add Editora to a project with one command. npx @editora/cli add editor installs the packages with your package manager and shows the code that uses them.
keywords: [editora cli, npx @editora/cli add, npx @editora/cli init, react ui library, rich text editor react]
---

# Editora CLI

`@editora/cli` installs what a name needs with the package manager your project uses, then prints the stylesheets to
import once and a few lines of code that use it. It never edits your files.

## Commands

```bash
npx @editora/cli init                        # detect the project, pick what to set up, install it
npx @editora/cli add editor                  # the rich text editor for React
npx @editora/cli add button data-table toast # several at once, one install
npx @editora/cli add @editora/docx           # a package name works too
npx @editora/cli list date                   # every name, or a search
npx @editora/cli add editor --dry-run        # show what it would do, install nothing
npx @editora/cli add editor --write          # also add the stylesheet imports to src/main.tsx (or app/layout.tsx...)
npx @editora/cli add button --copy           # copy the source into your project to own it
npx @editora/cli doctor                      # check versions, duplicate copies, styles, React and SSR setup
npx @editora/cli upgrade                     # every @editora package to its latest release, in one install
npx @editora/cli@latest update               # bring copied components up to date, keeping your edits
npx @editora/cli theme --brand 0d9488        # a light and dark UI theme from your brand colour, contrast checked
npx @editora/cli mcp                         # MCP server for AI coding tools (see AI Usage)
```

## What a dry run prints

```text
$ npx @editora/cli add button data-table toast --dry-run

Adding button, data-table, toast

  button       Button from @editora/ui-react
  data-table   DataTable from @editora/ui-react
  toast        Toast notifications for any framework, nothing to mount

Installing with npm (package-lock.json):
  npm install @editora/ui-react @editora/toast

Dry run: nothing was installed.

Next steps

button, data-table:

  import { Button, DataTable } from '@editora/ui-react';
```

## Add the stylesheet imports for you (`--write`)

By default the CLI prints the stylesheet imports for you to paste. With `--write` it adds them to your app's entry file
after the install and shows each line it added:

```text
$ npx @editora/cli add editor --write
...
Added to src/main.tsx:
  + import '@editora/themes/themes/default.css';
  + import '@editora/plugins/styles.css';
```

- It only adds `import '...css';` lines that are not in the file yet, after your last import and before your own
  stylesheet (`import './index.css'`), so your CSS still comes last. Nothing else in the file changes, and a second run
  changes nothing.
- The entry file is the one the next steps name: `src/main.tsx` (Vite, Create React App), `app/layout.tsx` or
  `pages/_app.tsx` (Next.js), `app/root.tsx` (Remix, React Router), `src/layouts/Layout.astro` (Astro, in the
  frontmatter). With none of those it changes nothing and prints the lines to paste.
- `--dry-run --write` shows the lines it would add and writes nothing. If the install fails, nothing is written.
- `editora init` takes `--write` too. Copied components (`--copy`) need no stylesheet imports, so the two don't combine.

## Copy the source instead (`--copy`)

`--copy` writes a component's source into your project, so you own it and can change anything, the way shadcn/ui works. You get the component and exactly the files it imports, nothing else:

```bash
npx @editora/cli add button message-scroller --copy
```

```text
Copied Button, MessageScroller into src/components/editora

  + src/components/editora/core/components/ui-button.ts
  + src/components/editora/react/components/Button.tsx
  …
Elements are named app-* (app-button, app-icon, app-message-scroller); the theme tokens (--ui-*) are shared.
```

- **Where:** `src/components/editora` (or `components/editora` without a `src` folder); `--dir` picks another folder.
- **React or not:** in a React project you get the React component and the custom element under it; elsewhere, or with `--elements`, just the custom element.
- **Element names:** the copied custom elements are renamed to your prefix (`app-button`, `--prefix acme` for `acme-button`), so your edited copy never collides with an installed `@editora/ui-core` on the same page. Theme tokens keep their `--ui-*` names, so one theme styles both.
- **Where the files come from:** the exact commit this CLI was built from, and each file is checked against its SHA-256 before anything is written. `--source <checkout>` reads from a local clone instead (offline).
- **Running it again:** `editora.json` in the project root remembers the folder, the prefix and a hash of every file written. A later copy updates files you have not touched and keeps the ones you changed (`--overwrite` replaces them too). `--dry-run` shows the plan and writes nothing.
- **Packages:** the copied files still import a few packages (for example `@editora/icons`); the CLI installs them, or prints the command with `--no-install`.

The copied files are TypeScript unless you add `--js`.

**Blocks.** Whole page sections are copied the same way (no `--copy` needed): `npx @editora/cli add block-login block-dashboard`. See the list with `editora list block`.

**JavaScript.** `--js` writes `.js` and `.jsx` files instead of TypeScript, compiled with the TypeScript your project already has (`npm i -D typescript` first). The choice is remembered.

**Other registries.** `--registry <url or file>` copies from someone else's index instead of Editora's. It is a JSON file in the same format: `{ "schema": 1, "files": { "<path>": { "sha256": "…", "imports": ["<path>"], "packages": ["react"] } }, "elements": { "ui-x": "<path>" }, "react": { "X": "<path>" }, "blocks": { "block-x": { "file": "<path>", "description": "…" } }, "baseUrl": "https://…/" }`. Files are fetched from `baseUrl` (default: next to the index) and checked against their hash; the CLI says whose code it is copying.

## See what changed in copied components (`diff`)

```bash
npx @editora/cli diff                 # every component copied here
npx @editora/cli diff Button Dialog   # just these
npx @editora/cli diff --check         # exit 1 if anything differs (CI)
```

For each copied file, `diff` compares three versions: the one written when it was copied (its hash is in `editora.json`), the file as it is now, and what copying again would write. Each file is reported as:

| Mark | Status | Meaning |
| --- | --- | --- |
| `=` | up to date | Nobody changed it. |
| `~` | update | Upstream changed it and you did not: `editora add <name> --copy` updates it. |
| `*` | local | You changed it, upstream did not. |
| `!` | conflict | Both changed it. Copying again keeps yours; merge by hand, or add `--overwrite` to take upstream. |
| `-` | missing | You deleted it. |
| `+` | new | Upstream now needs a file you do not have. |

For every file that differs, a unified diff from yours to upstream follows. `--json` prints the report as JSON. `diff` uses the same source as the copy: the registry recorded in `editora.json`, or `--source <checkout>`.

## Bring copied components up to date (`update`)

`npx @editora/cli@latest update` copies your components again from the latest source and keeps your edits. A file
only upstream changed is replaced, a file only you changed is left alone, and a file you both changed is merged line
by line: the CLI rebuilds the file as it was first copied from the commit `editora.json` records, so it knows which
lines are yours. Lines you both changed get git-style conflict markers, and the run exits with status 1. `--dry-run`
shows what it would do; `update badge` limits it to some components.

## Upgrade every package together (`upgrade`)

`npx @editora/cli upgrade` moves every `@editora` package in `package.json` to its latest release in one install, so
packages released together (`core`, `plugins`, `react`, `themes`) stay in step. It keeps each range's style (`^`, `~`,
exact), skips `workspace:` and `file:` ranges, and flags moves to a new major or a new 0.x minor as breaking.
`--dry-run` prints the plan; `upgrade core react` upgrades only those.

## A theme from your brand colour (`theme`)

`npx @editora/cli theme --brand 0d9488` builds the 12-step accent scale Editora UI uses, for light and dark, with your
colour as step 9, and checks the contrast it decides: text on the brand colour (4.5:1; white or a dark tint, and a
suggested nearby colour when neither reads), accent text on the page (4.5:1, made to pass), and the brand colour
against the page (3:1 for focus rings; a light brand moves the focus ring to the accent text colour).

With `@editora/ui-react` it writes `src/editora-theme.ts` for `ThemeProvider`:

```tsx
import { lightTheme, darkTheme } from './editora-theme';

<ThemeProvider tokens={dark ? darkTheme : lightTheme}>
```

Without it, or with `--format css`, it writes a stylesheet: light on `:root`, dark under `[data-theme="dark"]`
(`--dark-selector` changes it). The tokens come from your project's own `@editora/ui-core`, so they match the version
you run. Write the colour without `#` or quote it (shells read `#` as a comment). `--dry-run` prints the file, `--json`
the palette and checks, and `--check` exits with status 1 when contrast falls short.

## Your own registry (`registry build`)

Teams can share their own components the same way:

```bash
npx @editora/cli registry build ./registry --name acme
# serve ./registry (with registry.json) from any static host, then, in another project:
npx @editora/cli add Badge block-hero --copy --registry https://acme.example.com/registry/registry.json
```

`registry build` lists every `.ts`, `.tsx`, `.js`, `.jsx` and `.css` file in the folder (tests, stories, `node_modules` and `dist` are left out) with its SHA-256, the files it imports and the packages it needs. Names come from the files:

- `Badge.tsx` (a PascalCase file name) is the React component `Badge`;
- a file that calls `customElements.define('x-rating', …)` is the element `x-rating`;
- `block-hero.tsx` is the block `block-hero`, described by its first `// block: …` line.

A file is copied with everything it imports, at the same path under the project's copy folder. Each file is checked against its hash, so a server serving something else is refused. `--base-url <url>` says where the files are when they are not served next to the index, and `--out <file>` writes the index somewhere else. An import that cannot be found inside the folder is reported as a warning. People copying from a registry other than Editora's are told so, and are asked to read the code before they run it.

## Check a project (`doctor`)

`editora doctor` checks the project in the current folder and prints the command that fixes each problem:

```text
$ npx @editora/cli doctor

Editora doctor  my-app (Vite + React)

  ✔ Installed           4 @editora packages, all installed
  ✖ Versions            2 mismatches
                        @editora/plugins 1.4.3 needs @editora/core ^1.5.2; 1.4.0 is installed
                        @editora/react 1.2.1 needs @editora/core ^1.5.2; 1.4.0 is installed
                        Fix: npm install @editora/core@^1.5.2
  ✔ One copy each       no package that defines custom elements is installed twice
  ✔ React               react and react-dom 19.2.0
  ! Styles              1 stylesheet is not imported
                        @editora/react needs @editora/plugins/styles.css, which no file imports
                        Without it the editor renders unstyled: no toolbar layout, no theme.
                        Fix: npx @editora/cli add editor --write
  - Server Components   not a Next.js app

1 problem and 1 warning.
```

What it checks:

- **Installed:** every `@editora/*` package in `package.json` is in `node_modules`.
- **Versions:** what is installed matches `package.json`, and every `@editora` package has the peers it needs
  (`@editora/react` and `@editora/core`, for example), in the versions it asks for.
- **One copy each:** `@editora/ui-core`, `@editora/core`, `@editora/toast` and `@editora/light-code-editor` define custom
  elements, and a tag can only be defined once, so two versions of one of them in an app break the other's components.
  It follows what your app actually loads (nested `node_modules`, pnpm's store), not every copy on disk.
- **React:** the packages that use React have `react` and `react-dom`, of one version.
- **Styles:** the stylesheets the editor, the Markdown editor or the code editor need are imported somewhere in your
  source (a JS import or a CSS `@import`). This one is a warning: the doctor cannot see a stylesheet loaded some other way.
- **Server Components (Next.js):** files under `app/` that import `@editora/react` or `@editora/markdown-editor` start
  with `'use client'`. A warning too, since a file without it is fine when only Client Components import it.

It only reads: `package.json`, `node_modules` and your source files. It exits with status 1 when a check fails
(warnings do not count), so it can run in CI, and `--json` prints the report for scripts and AI tools.

## Names

| You type | It installs |
| --- | --- |
| `editor` | `@editora/react`, `@editora/core`, `@editora/plugins`, `@editora/themes` |
| `web-editor` | `@editora/core` (the editor as a web component) |
| `markdown-editor` | `@editora/markdown-editor`, `@editora/themes` |
| `light-code-editor` or `code-editor` | `@editora/light-code-editor` |
| any `@editora/ui-react` component (`accordion`, `data-table`, `date-picker`, `modal`...) | `@editora/ui-react` |
| `ui-core` or `web-components` | `@editora/ui-core` |
| `ui-sortable` | `@editora/ui-sortable` |
| `toast` | `@editora/toast` (`ui-toast` is the ui-react component) |
| `icons`, `react-icons` | `@editora/icons`, `@editora/react-icons` |
| `ai-review`, `agent`, `authorship`, `collaboration` | the package of that name |
| `paste-cleaner`, `content-a11y`, `rich-text-convert`, `email-html`, `docx`, `pdf` | the package of that name |
| `ui-testing` | `@editora/ui-testing`, as a development dependency |
| `all` | UI components, toasts, the editor, icons and the code editor |

Components can be written in any case (`data-table`, `datatable`, `DataTable`), and a leading `ui-` is allowed
(`ui-select` is `select`), except for the names that are packages of their own: `ui-react`, `ui-core`, `ui-sortable`,
`ui-editor` and `ui-testing`. A misspelt name gets suggestions.

## Package manager

Going up from the current folder, the first `packageManager` field or lock file (`pnpm-lock.yaml`, `yarn.lock`,
`bun.lock`, `package-lock.json`) decides, so `npx` in a pnpm project runs `pnpm add`. With no lock file it uses the tool
that started it, and then npm. `--package-manager <npm|pnpm|yarn|bun>` picks one yourself.

## Checks

- With no `package.json` in the folder or above it, nothing is installed.
- A React package in a project without `react` and `react-dom` gets a note with the command that adds them.
- A failed install exits with the package manager's own status.

See the [README](https://www.npmjs.com/package/@editora/cli) for the full output of each command.
