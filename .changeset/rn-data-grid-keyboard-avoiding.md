---
'@editora/react-native-data-grid': patch
---

On Android a cell can be written in when the grid is in a `KeyboardAvoidingView`. The field closed at once before, and the text was lost.
