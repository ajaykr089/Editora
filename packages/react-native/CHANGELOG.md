# @editora/react-native

## 0.3.0

### Minor Changes

- b70c0fb: - New: `colors` gives the document the colors of your app, and `barColors` does it for all bars at once.
  - Fixed in the dark theme: links had the color of the text around them, and a text color for the document set with
    `contentCSS` did not get to paragraphs and lists.
- 0b4b1f9: `editor.replaceHTML(html, { from })` puts other text in the same document, such as what an AI made of it, as one step for Undo. It also works in a shared document, and does nothing when the text has changed since `from`.

### Patch Changes

- 90dccda: A screen reader hears whether an item of a checklist is done. The words can be translated with `--editora-checked` and `--editora-unchecked` in `contentCSS`.
- 75e5732: The question before a comment is deleted and the keyboard follow the light or dark mode that was set, not that of the phone.
- 077a8d0: Lists, checklists and quotes in Arabic, Hebrew and other text from right to left have their bullets, boxes and bar on the right. On an iPhone the bullets were not shown at all. The placeholder and the caret of an empty document are on that side too, and the document's HTML stays as it is. In an app from right to left, the first button of the toolbar stays in sight when the keyboard opens on Android.
- 476e28b: The editor takes 0.7 MB less of your app: a few special letters in it made Hermes keep all of it at double size.
- 539e52a: An app starts a little faster: the page of the editor is loaded with the first editor and not with the app.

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
