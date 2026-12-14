# Blocks

Page sections built from `@editora/ui-react` components, to copy into an app and edit:

```bash
npx @editora/cli add block-login --copy
```

Each block is one file. The page sections need only `react` and `@editora/ui-react`; the writing-app blocks (`block-document-editor`, `block-notes`, `block-post-editor`, `block-email-composer`, `block-docx`) also use the editor packages (`@editora/react`, `@editora/plugins`, `@editora/themes`, and `@editora/email-html`, `@editora/docx` and `@editora/rich-text-convert` where needed), which the CLI installs, and import the editor's stylesheets themselves. They are not part of the published package; the CLI copies them from this folder. `npm run check:blocks` type-checks them against the packages' source.
