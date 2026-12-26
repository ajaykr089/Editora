---
'@editora/react': patch
---

Text composed with an input method, such as Japanese, is no longer doubled in the React editor. It happened in Chrome when the document held something the sanitizer changes, because the content was rewritten while the text was still being composed. It is now sanitized when the composition ends; `onChange` gets sanitized HTML throughout.
