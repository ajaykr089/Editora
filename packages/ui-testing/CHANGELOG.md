# @editora/ui-testing

## 0.1.3

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/ui-core@0.15.1

## 0.1.2

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.
- Updated dependencies [df380f3]
  - @editora/ui-core@0.13.2

## 0.1.1

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/ui-core@0.9.1

## 0.1.0

### Minor Changes

- b044e3a: New package: test helpers for apps built on Editora UI. `setupEditoraTests()` prepares jsdom (ResizeObserver and matchMedia stubs, icons loaded up front), and user-level actions reach inside shadow roots by label or name: `selectOption`, `openDropdown`, `chooseMenuItem`, `selectTab`, `fillField` (with `append` and `commit`), `toggleField` and `getFieldError`, for Testing Library with user-event. `@editora/ui-testing/playwright` has the same verbs for Playwright.

### Patch Changes

- Updated dependencies [48455d8]
- Updated dependencies [1a8e02d]
- Updated dependencies [a924a61]
- Updated dependencies [93a7258]
- Updated dependencies [69068ed]
- Updated dependencies [da7c0bd]
- Updated dependencies [e428bb3]
  - @editora/ui-core@0.4.0
