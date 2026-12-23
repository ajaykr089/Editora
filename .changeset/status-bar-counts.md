---
'@editora/core': minor
'@editora/react': patch
---

The status bar counts words and lines correctly. The last word of a paragraph and the first of the next were counted as
one word, the caret was always on "Ln 1", and nested blocks counted as extra lines. Chinese and Japanese text is counted
by character. New `getContentText()` returns a document's text with a line end between its blocks.
