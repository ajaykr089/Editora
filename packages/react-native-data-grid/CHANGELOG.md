# @editora/react-native-data-grid

## 0.1.1

### Patch Changes

- 4779236: The cursor and the selected text in its text fields have the color of the theme.
- 1e85bc1: The keyboard follows the light or dark mode that was set, not that of the phone.
- 2583402: Writing in a cell works when the page makes room for the keyboard itself, with `KeyboardAvoidingView` say. On Android the field closed at once and the text was lost, and on both phones a row further down stayed hidden under the keyboard.
- 150239f: While you develop, a grid with `editable` columns and no `onChange` warns that its cells cannot be changed.

## 0.1.0

### Minor Changes

- 4f8c062: First release: a data grid for React Native and Expo without other dependencies. It draws only the rows and columns near the screen, with a fixed header and pinned columns. Text, numbers, dates, yes and no, choices and own cells; sorting by several columns, a filter for each column, search, totals, row selection, and columns that are resized, moved, hidden and pinned. Cells can be edited like in a spreadsheet: ranges with handles, a field, choices and a calendar in place, checks, copy, cut, paste, fill, undo and redo, and saves that go back with a reason when they fail. Rows can be grouped with subtotals and titles that stay at the top, form a tree, and open a detail panel, also when they come from a server, where all rows or whole groups can be selected without loading them; they can be as tall as their text, cells can be merged and colored by value, and people save views under a name. CSV and Excel files are made with formats, widths, fixed titles, totals, groups, colors and a sheet of details, load rows from a server when they need them, and read with a list of what did not fit or was left out. Loading, empty and error states, pull to refresh, load more and remote data; light and dark themes, right-to-left, large text and screen readers.
