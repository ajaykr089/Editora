# @editora/codemods

## 0.1.3

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 0.1.2

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 0.1.1

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.

## 0.1.0

### Minor Changes

- ba83ee6: New package: codemods that update app code for breaking changes in Editora packages, editing only what changed and keeping formatting and comments. `npx @editora/codemods text-field-on-commit src` renames `onChange` to `onCommit` on `Input` and `Textarea` from `@editora/ui-react`, keeping the pre-0.2.0 behaviour (fire when an edit is committed); it follows aliases, namespace imports and the per-component entries, and lists elements it cannot decide (both props present, spread props) instead of guessing. `--dry` reports without writing.
