# @editora/content-a11y

## 0.2.2

### Patch Changes

- 8257055: A plugin's `destroy` hook now runs, once for every `init`.

  - `destroy` runs when an editor is removed, before `<editora-editor>` is built again (`setConfig()`, or a move in the page), when the React editor unmounts, and when a plugin leaves its list. It used to be never called.
  - `destroy` gets `{ editorElement }`, the editor that is going away. The same plugin object can serve several editors, so undo only what was done for that one. The object can be started again afterwards.
  - `<editora-editor>` runs `init` once per build, with `{ editorElement }`. It used to run a second time without it.
  - The React editor runs `init` when the editor is on the page instead of while rendering. A plugin object that stays in the list is no longer started again when other props change.
  - The built-in plugins clean up only the editor that goes away. The others on the page keep their open panels, menus, tracking, approval lock and live connection.
  - With two editors on a page, slash commands work only in the editors that have the plugin, each with its own commands.
  - AI review, agent, authorship and paste cleaner listen from `init` on instead of from the moment they are created. A page that uses these plugins without an Editora editor has to call `init()` itself.

## 0.2.1

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 0.2.0

### Minor Changes

- a997c9f: Three new checks: content placed straight in a list outside its items (`list-structure`), lists with no items (`list-empty`), and buttons and form fields without a name (`control-name`). Each comes with a fix. If you fail a build on errors, the first and the last can report problems that passed before; turn a rule off with `rules: { 'control-name': 'off' }`.

## 0.1.3

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 0.1.2

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.

## 0.1.1

### Patch Changes

- 553d978: Typings now resolve in TypeScript projects that use `moduleResolution: "NodeNext"` or `"node16"` (they failed with TS2834 because relative imports had no file extension).

## 0.1.0

### Minor Changes

- 5562721: New package: accessibility checks for authored content (alt text, headings, link text, lists, tables, colour contrast and more, 25 rules mapped to WCAG 2.2) with fixes marked safe-to-apply or needs-a-person. Runs headless (`checkContent`, `fixContent`), as editor markers (`attachContentChecker`, Editora plugin with undoable fixes) and in CI (`content-a11y` CLI).
