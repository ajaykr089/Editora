---
'@editora/react-native-data-grid': patch
---

Writing in a cell works when the page makes room for the keyboard itself, with `KeyboardAvoidingView` say. On Android the field closed at once and the text was lost, and on both phones a row further down stayed hidden under the keyboard.
