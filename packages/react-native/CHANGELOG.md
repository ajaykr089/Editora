# @editora/react-native

## 0.2.1

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 0.2.0

### Minor Changes

- 649a39b: Tables can be resized, and their tools are easier to find.

  - Drag the edge of a column, or the corner of the whole table. Buttons make a column narrower or wider, fit the table to the screen and reset it. New commands: `narrowColumn`, `widenColumn`, `setColumnWidth`, `fitTable` and `resetTableSize`.
  - The table tools open by themselves while the caret is in a table, in the groups Row, Column, Cell and Table, with words beside the icons. **Aa** goes back to the buttons for the text.
  - `state.table` also has `columnWidth` and `sized`. Translations: `TableLabels` has new labels, among them the words beside the icons.
  - A table that was made larger as a whole in the web editor no longer has an empty space below its last row.

### Patch Changes

- 7f23843: New pictures in the README: every package on an iPhone and an Android phone, and the photo, table, color, mention, comment and review tools of the editor
- c564ebf: In a table whose text runs from right to left, `addColumnLeft`, `addColumnRight` and `mergeRight` now work on the side they name. They worked on the other side.

## 0.1.1

### Patch Changes

- 9363179: The README shows the package at work.

## 0.1.0

### Minor Changes

- e796605: First release: the Editora editor for React Native and Expo. A native toolbar and review bar, track changes by touch, photos with upload, cropping and editing, videos, files, sound recordings, comments with replies, writing together live, mentions, tables, checklists, colors, links, lists and clean paste, with dark mode, translations and screen reader labels. It works offline.
