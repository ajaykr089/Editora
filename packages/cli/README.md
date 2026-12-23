<h1 align="center">@editora/cli</h1>

<p align="center">
  Add Editora to a project with one command. <code>npx @editora/cli add editor</code> installs the rich text editor
  with your package manager, then shows the two imports and the five lines of code that put it on the page.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@editora/cli"><img src="https://img.shields.io/npm/v/@editora/cli.svg" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/@editora/cli"><img src="https://img.shields.io/npm/dm/@editora/cli.svg" alt="npm downloads"></a>
  <a href="https://github.com/ajaykr089/Editora/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@editora/cli.svg" alt="license"></a>
  <a href="https://www.npmjs.com/package/@editora/cli"><img src="https://img.shields.io/node/v/@editora/cli.svg" alt="Node.js version"></a>
</p>

<p align="center">
  <a href="https://docs.editorakit.dev/docs/reference/cli">Documentation</a> ·
  <a href="https://github.com/ajaykr089/Editora">GitHub</a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/cli/docs/images/add.png" alt="A terminal running npx @editora/cli add button data-table toast --dry-run in a project called my-app: it installs @editora/ui-react and @editora/toast with npm, found from package-lock.json, then shows the stylesheet to import in src/main.tsx and the import lines for Button, DataTable and toast" width="760">
</p>

## What it does

- **`editora add <name>`** installs what a name needs (`editor`, `toast`, `data-table`, `docx`...), then prints the
  stylesheets to import once, in your app's entry file, and a few lines of code that use it.
- **`editora init`** looks at your project (the framework, where its entry file is, the package manager), asks what you
  want, and does the same.
- **`editora list`** shows every name, and searches them.
- **`editora add <name> --copy`** copies a component's source into your project instead, so you own it; blocks
  (`block-pricing`, `block-login`, …) are always copied. **`editora diff`** shows what changed since, yours and
  upstream, **`editora update`** brings them up to date and keeps your edits, and **`editora registry build`** makes a
  registry of your own components.
- **`editora upgrade`** moves every `@editora` package to its latest release together, in one install.
- **`editora theme --brand <color>`** makes a UI theme from your brand colour, light and dark, with its contrast checked.
- **`editora doctor`** checks a project's setup: mismatched versions, a package installed twice, stylesheets nobody
  imports, React, and `'use client'` in Next.js. Each problem comes with the command that fixes it.
- **`editora mcp`** lets AI coding tools list, read and copy components.

It uses the package manager your project uses, found from its lock file. Without `--copy` or `--write` it never edits your
files: what changes is what your package manager changes (`package.json`, the lock file, `node_modules`), and the code to
add is printed for you to paste. It has no dependencies and needs Node.js 16 or later.

## Quick start

In your project's folder:

```bash
npx @editora/cli init
npx @editora/cli add editor
```

Add `--dry-run` to see what it would do without installing anything:

```text
$ npx @editora/cli add editor --dry-run
Adding editor

  editor   Rich text editor for React

Installing with npm (package-lock.json):
  npm install @editora/react @editora/core @editora/plugins @editora/themes

Dry run: nothing was installed.

Next steps

Import the styles once, in src/main.tsx:

  import '@editora/themes/themes/default.css';
  import '@editora/plugins/styles.css';
  Or add --write and the CLI adds these lines for you.

editor:

  import { EditoraEditor } from '@editora/react';
  import { BoldPlugin, HistoryPlugin, ItalicPlugin, ListPlugin } from '@editora/plugins/lite';

  const plugins = [BoldPlugin(), ItalicPlugin(), ListPlugin(), HistoryPlugin()];

  <EditoraEditor plugins={plugins} />

  Docs: https://www.npmjs.com/package/@editora/react
```

To use it as a command, install it once and run `editora`:

```bash
npm install -g @editora/cli
editora add editor
```


### Let it add the stylesheet imports (`--write`)

`--write` adds the stylesheet imports to your app's entry file after the install, so there is nothing to paste for
styles. It shows each line it adds, only ever adds `import '...css';` lines that are not there yet (before your own
`./index.css`, so your CSS still wins), and leaves the rest of the file alone. Running it again changes nothing.

```text
$ npx @editora/cli add editor --write
...
Added to src/main.tsx:
  + import '@editora/themes/themes/default.css';
  + import '@editora/plugins/styles.css';
...
```

It finds the entry file the same way the next steps do: `src/main.tsx` and the like for Vite and Create React App,
`app/layout.tsx` or `pages/_app.tsx` for Next.js, `app/root.tsx` for Remix and React Router, `src/layouts/Layout.astro`
for Astro. With no such file it changes nothing and prints the lines to paste, as without `--write`. Add `--dry-run` to
see the lines without writing them. `init` takes `--write` too.

## Set up a project

`editora init` says what it found, then asks what to set up. Answer with numbers or names (`2 4`, or `editor toast`).
In a React project it offers the React packages; in any other, the web components.

```text
$ npx @editora/cli init
Project          my-app (package.json)
Framework        Vite + React (styles go in src/main.tsx)
Package manager  npm (package-lock.json)

What do you want to set up? Name it, for example:
  editora init ui-react toast

  1  UI components                                        ui-react
  2  Rich text editor                                     editor
  3  Markdown editor                                      markdown-editor
  4  Toast notifications                                  toast
  5  Icons                                                react-icons
  6  Everything: UI, editor, toasts, icons, code editor   all
```

That is what it prints when it cannot ask (in CI, or with its output piped): name what you want instead.

```bash
npx @editora/cli init ui-react toast
```

## What you can add

| You type | It installs |
| --- | --- |
| `editor` | the rich text editor for React: `@editora/react`, `@editora/core`, `@editora/plugins`, `@editora/themes` |
| `web-editor` | the same editor as a web component, for any framework: `@editora/core` |
| `markdown-editor` | `@editora/markdown-editor`, `@editora/themes` |
| `light-code-editor` (or `code-editor`) | `@editora/light-code-editor` |
| `button`, `data-table`, `date-picker`, `modal`, ... | `@editora/ui-react`, once for all of them |
| `ui-core` (or `web-components`) | the same components as web components: `@editora/ui-core` |
| `ui-sortable` | drag-and-drop lists and boards on their own: `@editora/ui-sortable` |
| `toast` | `@editora/toast` |
| `icons`, `react-icons` | `@editora/icons`, `@editora/react-icons` |
| `workflow` | the workflow builder: `@editora/workflow` |
| `ai-review`, `agent`, `authorship`, `collaboration` | the editor's AI, authorship and real-time packages |
| `paste-cleaner`, `content-a11y`, `rich-text-convert`, `email-html`, `docx` | the content tools |
| `ui-testing` | `@editora/ui-testing`, as a development dependency |
| `all` | UI components, toasts, the editor, icons and the code editor, for React |

`editora list` prints them all, with every component of [`@editora/ui-react`](https://www.npmjs.com/package/@editora/ui-react),
and searches them:

```text
$ npx @editora/cli list date
UI components  from @editora/ui-react, add any of them by name
  date-field  date-picker  date-range-picker  date-range-time-picker  date-time-picker

Blocks (copied into your project)
  block-post-editor   A CMS post editor: title, slug, excerpt and body, with status, publish date and tags beside them.
```

How names are read:

- A component can be written the way you like: `data-table`, `datatable` and `DataTable` are the same. Parts of a
  compound component, such as `AlertTitle`, come with the component they belong to. `modal` is `Dialog`.
- A package name works too: `editora add @editora/docx`.
- A leading `ui-` is allowed, so `ui-select` is `select`, except for the names that are packages of their own:
  `ui-react`, `ui-core`, `ui-sortable`, `ui-editor` and `ui-testing`.
- `toast` is the notification package, `@editora/toast`; `ui-toast` is the toast component of `@editora/ui-react`.

## Copy the source instead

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

## Or with the shadcn CLI

The same components and blocks are a [shadcn registry](https://docs.editorakit.dev/docs/reference/shadcn), built from the same copy code:

```bash
npx shadcn@latest add https://docs.editorakit.dev/r/button.json
npx shadcn@latest add @editora/data-table   # with "@editora": "https://docs.editorakit.dev/r/{name}.json" in components.json registries
```

## See what changed: `editora diff`

```bash
npx @editora/cli diff                 # every component copied here
npx @editora/cli diff --check         # exit 1 if anything differs (for CI)
```

For each copied file, `diff` compares what was copied (its hash is in `editora.json`), the file now, and what copying again would write. It reports each file as up to date (`=`), updated upstream (`~`), changed by you (`*`), changed on both sides (`!`), missing (`-`) or new upstream (`+`), and prints a unified diff for each change. Copying again (`add <name>`) takes upstream changes to files you have not edited and keeps the ones you have. `--json` prints the report.

## Bring copied components up to date: `editora update`

```bash
npx @editora/cli@latest update          # every component copied here
npx @editora/cli@latest update badge    # some of them
npx @editora/cli@latest update --dry-run
```

`update` copies the components again from the source the CLI has now (so run the latest CLI) and keeps your edits:

```text
Updated Badge (b32f7448 -> bb25bb52)

  ! src/components/editora/core/components/ui-badge.ts  (1 conflict: resolve the <<<<<<< markers)
  ~ src/components/editora/core/domElement.ts  (updated from upstream)
  * src/components/editora/core/ElementBase.ts  (only you changed it: kept)
  M src/components/editora/react/components/Badge.tsx  (your edits and upstream's, merged)
```

- A file only upstream changed is replaced; a file only you changed is left alone; a new upstream file is added; a file
  you deleted stays deleted.
- A file you both changed is merged line by line. The file as it was first copied is rebuilt from the commit
  `editora.json` records (and checked against the hash it recorded), so the merge knows which lines are yours and
  which are upstream's. Where you both changed the same lines, the file gets git-style conflict markers
  (`<<<<<<< yours`, `||||||| as copied`, `=======`, `>>>>>>> upstream`) and the run exits with status 1.
- When the copied version cannot be rebuilt (copies from `--registry`, or a commit that cannot be downloaded), a file
  you both changed is kept as it is: `editora diff` shows upstream's change, and `add <name> --copy --overwrite`
  takes it.

## Your own registry: `editora registry build`

```bash
npx @editora/cli registry build ./registry --name acme
# host ./registry with its registry.json, then elsewhere:
npx @editora/cli add Badge block-hero --copy --registry https://acme.example.com/registry/registry.json
```

It indexes every `.ts`, `.tsx`, `.js`, `.jsx` and `.css` file in the folder: its hash, the files it imports and the packages it needs. `Badge.tsx` becomes the component `Badge`, a `customElements.define('x-y', …)` file the element `x-y`, and `block-*.tsx` a block. `--base-url` says where the files are served from, and `--out` where the index goes. A step-by-step guide: [build pages from blocks](https://docs.editorakit.dev/docs/tutorials/build-pages-from-blocks).

## Upgrade every package together: `editora upgrade`

```text
$ npx @editora/cli upgrade

Upgrading the @editora packages in my-app

  @editora/core         ^1.4.0  ->  ^1.5.2
  @editora/react        ~1.0.8  ->  ~1.2.1
  @editora/ui-react     0.9.0   ->  0.11.1  breaking
  @editora/ui-testing   ^0.1.0  ->  ^0.1.1

Note: @editora/ui-react moves to a new major (or a new 0.x minor), which can change APIs. Read the changelog before you ship.

Installing with pnpm:
  pnpm add @editora/core@^1.5.2 @editora/react@~1.2.1
  pnpm add --save-exact @editora/ui-react@0.11.1
  pnpm add -D @editora/ui-testing@^0.1.1
```

The editor's packages (`core`, `plugins`, `react`, `themes`...) are released together and need each other's versions,
so `upgrade` moves all of them at once. It asks the registry npm uses for each package's `latest` release, keeps the
style of each range (`^`, `~` or an exact version), and leaves `workspace:`, `file:` and git ranges alone. Name packages
to upgrade only those (`upgrade core react`), add `--dry-run` to see the plan, or `--json` for scripts. Then run
`editora doctor`.

## A theme from your brand colour: `editora theme`

```text
$ npx @editora/cli theme --brand 0d9488

Theme for #0d9488

  Light  #fafefd #f1fcfa #ddf8f3 #c6f3ec #a8eee3 #98e1d7 #84d0c5 #60baaf #0d9488 #0b8a7f #018176 #113d38
    ✔ Text on the brand colour (buttons, badges)                4.71:1 (needs 4.5:1)
    ✔ Accent text on the page                                   4.78:1 (needs 4.5:1)
    ✔ Brand colour against the page (focus rings, checkboxes)   3.74:1 (needs 3:1)

  Dark  #0f1514 #111a19 #0e2b28 #073833 #0b4540 #16534d #23655e #2d7d74 #0d9488 #00a093 #00d1c0 #a6f1e6
    ✔ Text on the brand colour (buttons, badges)                4.71:1 (needs 4.5:1)
    ✔ Accent text on the page                                   9.80:1 (needs 4.5:1)
    ✔ Brand colour against the page (focus rings, checkboxes)   5.04:1 (needs 3:1)

Wrote src/editora-theme.ts

Use it:

  import { lightTheme, darkTheme } from './editora-theme';

  <ThemeProvider tokens={dark ? darkTheme : lightTheme}>
```

It builds the 12-step accent scale Editora UI themes use, for light and dark: your colour is step 9 (buttons, checked
boxes), and the other steps (backgrounds, fills, borders, text) follow the lightness and saturation of Editora's own
palettes at your colour's hue. Then it checks the contrast your colour decides:

- **Text on the brand colour** needs 4.5:1. It picks white or a dark tint, whichever reads; when neither does, it says
  so and suggests the nearest brand colour that works.
- **Accent text** (links, selected items) is made to read on the page at 4.5:1.
- **The brand colour against the page** needs 3:1 for focus rings and checkbox fills. A light brand (yellow, say) falls
  short on white, so focus rings use the accent text colour instead, and the report says so.

The tokens come from your project's own `@editora/ui-core` (`createThemeTokens`), so they match the version you run.
With `@editora/ui-react` it writes a module for `ThemeProvider` (`.ts` when the project has a `tsconfig.json`); without
it, or with `--format css`, a stylesheet: light on `:root`, dark under `[data-theme="dark"]` (`--dark-selector` changes
it). Write the colour without `#` or quote it, since shells read `#` as a comment. `--out <file>` picks the file,
`--dry-run` prints it, `--json` prints the palette and the checks, and `--check` exits with status 1 when contrast falls
short. Running it again replaces the file it wrote; it never replaces a file it did not.

## Check a project: `editora doctor`

When something looks off (an unstyled editor, a component that ignores a prop its docs list, React complaining), run:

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

## Use it from an AI coding tool (MCP)

`editora mcp` runs a Model Context Protocol server over stdio, so Claude Code, Cursor, VS Code or Windsurf can list components, read their API, read their source and copy them into your project:

```json
{ "mcpServers": { "editora": { "command": "npx", "args": ["-y", "@editora/cli", "mcp"] } } }
```

Tools: `list_components`, `get_component_docs`, `get_component_source`, `copy_components`, `install_command`.

No Node.js where the assistant runs (claude.ai, other web assistants)? Use the hosted server instead:
`https://mcp.editorakit.dev/mcp` (streamable HTTP). It has the same tools, except that it returns copies for the
assistant to write (`get_copy_files`), and adds docs search. Setup for each client:
[AI usage → MCP server](https://docs.editorakit.dev/docs/ai-usage#mcp-server).

## Several at once

Give as many names as you like. The packages are installed with one command, a package that two names share is
installed once, and the components share one import line:

```text
$ npx @editora/cli add button modal toast --dry-run
Adding button, modal, toast

  button   Button from @editora/ui-react
  modal    Dialog from @editora/ui-react
  toast    Toast notifications for any framework, nothing to mount

Installing with npm (package-lock.json):
  npm install @editora/ui-react @editora/toast

Dry run: nothing was installed.

Next steps

button:

  import { Button } from '@editora/ui-react';

  Docs: https://www.npmjs.com/package/@editora/ui-react

modal:

  import { Dialog } from '@editora/ui-react';

  Docs: https://www.npmjs.com/package/@editora/ui-react

toast:

  import { toast } from '@editora/toast';

  toast.success('Document saved');

  Docs: https://www.npmjs.com/package/@editora/toast
```

## Choose the package manager

The CLI uses the package manager your project uses, whichever way you start it, `npx` included. Going up from the current
folder, the first folder that has one of these decides:

1. the `packageManager` field of its `package.json` (the one Corepack reads)
2. a lock file: `pnpm-lock.yaml`, `yarn.lock`, `bun.lock` or `bun.lockb`, `package-lock.json`

So in a workspace package, the lock file at the root of the repository is found. With no lock file, it uses the tool that
started it (`pnpm dlx`, `yarn dlx`, `bunx`), and then npm. `--package-manager` picks one yourself:

```bash
npx @editora/cli add button --package-manager pnpm
npx @editora/cli add button --package-manager=yarn
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/cli/docs/images/package-managers.png" alt="A terminal running add button --dry-run in four projects: with pnpm-lock.yaml it runs pnpm add, with yarn.lock yarn add, with bun.lock bun add and with package-lock.json npm install" width="760">
</p>

## What it checks

- **There is a project.** With no `package.json` in the folder or above it, it installs nothing and says so (a dry run
  still shows the command).
- **React is there.** A React package in a project that does not list `react` and `react-dom` gets a note with the
  command that adds them. It does not install React for you: your app picks its version.
- **The install worked.** If the package manager is not installed, it says so and exits with status 1. If the install
  fails, the exit status is the package manager's own, so a script or a CI job stops where the install did.

A name it does not know gets suggestions, and exits with status 1:

```text
$ npx @editora/cli add datepiker
Unknown name: datepiker. Did you mean date-picker?
Run `editora list` to see every name you can add.
```

An unsupported package manager does the same:

```text
$ npx @editora/cli add button --package-manager deno
Unsupported package manager: deno
```

```bash
npx @editora/cli --help      # the usage text
npx @editora/cli --version   # the version of the CLI
```

## Use it from code

The helpers behind the command are exported, for a script that wants to know what a name installs, for `require` and
`import` alike. TypeScript types come with the package.

```js
const { resolveTarget, installCommand } = require('@editora/cli');

const target = resolveTarget('data-table');
console.log(target.canonicalName, target.entry.packages);
console.log(installCommand('pnpm', target.entry.packages));
```

```text
data-table [ '@editora/ui-react' ]
[ 'pnpm', [ 'add', '@editora/ui-react' ] ]
```

`resolveTarget(name)` returns `null` for a name it does not know. The module also exports `run(argv, options?)`, which
does what the command does and returns the exit status (a Promise of it for commands that wait on the network, so
`await` it; `cwd`, `env`, `log`, `error` and `spawn` in the options redirect where it runs, what it prints and how it
installs), `listTargets(search?)`, `findPackageManager({ cwd })` (the package manager and why), `detectPackageManager`,
`findProject`, `detectFramework`, `parseArgs`, `getVersion`, `formatHelpText`, the list `uiReactComponents` and the
table `specialRegistry`.

## License

MIT © [Ajay Kumar](https://github.com/ajaykr089)
