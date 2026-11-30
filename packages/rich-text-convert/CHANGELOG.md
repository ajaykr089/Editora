# @editora/rich-text-convert

## 0.1.1

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.

## 0.1.0

### Minor Changes

- e6f1deb: New package: convert rich text between Tiptap/ProseMirror JSON, Lexical, Slate, Plate, Portable Text, Editor.js, HTML and Markdown, with a report of everything that could not be carried over. Includes a `rich-text-convert` CLI.
