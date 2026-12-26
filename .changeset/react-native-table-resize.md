---
"@editora/react-native": minor
---

Tables can be resized, and their tools are easier to find.

- Drag the edge of a column, or the corner of the whole table. Buttons make a column narrower or wider, fit the table to the screen and reset it. New commands: `narrowColumn`, `widenColumn`, `setColumnWidth`, `fitTable` and `resetTableSize`.
- The table tools open by themselves while the caret is in a table, in the groups Row, Column, Cell and Table, with words beside the icons. **Aa** goes back to the buttons for the text.
- `state.table` also has `columnWidth` and `sized`. Translations: `TableLabels` has new labels, among them the words beside the icons.
- A table that was made larger as a whole in the web editor no longer has an empty space below its last row.
