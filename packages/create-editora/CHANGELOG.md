# create-editora

## 0.1.0

### Minor Changes

- d98b663: New package `create-editora`: `npm create editora@latest` starts a new project with Editora set up. It asks for a folder and a starter (a page with the rich text editor, or the React, Vue, Angular, Svelte or Express app starter), copies it in, installs it with the package manager that started it, and makes a git repository with a first commit. `npm create editora@latest my-app react` skips the questions.

  `@editora/cli`: with no project to add to, `add` and `init` now suggest `npm create editora@latest`.
