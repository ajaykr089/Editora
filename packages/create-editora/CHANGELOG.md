# create-editora

## 0.1.3

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 0.1.2

### Patch Changes

- 5354a85: The tests of a new Express app pass: one of them read a label in the editor's code as an import.

## 0.1.1

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 0.1.0

### Minor Changes

- d98b663: New package `create-editora`: `npm create editora@latest` starts a new project with Editora set up. It asks for a folder and a starter (a page with the rich text editor, or the React, Vue, Angular, Svelte or Express app starter), copies it in, installs it with the package manager that started it, and makes a git repository with a first commit. `npm create editora@latest my-app react` skips the questions.

  `@editora/cli`: with no project to add to, `add` and `init` now suggest `npm create editora@latest`.
