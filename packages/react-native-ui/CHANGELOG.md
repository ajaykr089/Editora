# @editora/react-native-ui

## 0.3.0

### Minor Changes

- 7602c92: `useEditoraProps()` and `toEditoraProps(theme)` give the colors, dark mode, corners and fonts of your app to the other
  Editora packages for React Native, so that the brand color is chosen once.
- cb9a943: `useToastOffset(space)` keeps toasts at the bottom above a toolbar or tabs of your own.

### Patch Changes

- c33edd7: `SegmentedControl` gives a longer word more room. Before, five parts on a narrow phone could break a word such as "Orange" in two, though there was room beside it.
- 19119c9: The knob of a switch that is on from the start can be seen on iOS 26 with a light color of the app, such as yellow.

## 0.2.1

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 0.2.0

### Minor Changes

- 1fe3b8b: `TextField`, `Select`, `DatePicker` and `TimePicker` take `variant="outlined | filled | underlined | soft"`, `shape="pill"` and `floatingLabel`, under the same names as the web kit. Without them they look as before.

## 0.1.2

### Patch Changes

- 7f23843: New pictures in the README: every package on an iPhone and an Android phone, and the photo, table, color, mention, comment and review tools of the editor

## 0.1.1

### Patch Changes

- 9363179: The README shows the package at work.

## 0.1.0

### Minor Changes

- 36a3347: First release: a small UI kit for React Native and Expo with no other dependencies. Buttons, fields, checkboxes, switches, radio buttons, segments, a searchable select for one or several values, date and time pickers in any calendar, dialogs, bottom sheets, menus, toasts, alerts, list items and more, with one theme, dark mode, colors that stay readable with any brand color, right-to-left layout and screen reader support.
