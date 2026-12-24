---
'@editora/core': minor
'@editora/react': patch
---

React: paragraphs, headings, lists and tables pasted with their formatting go between the paragraphs of the document, as in the web component. They went inside the paragraph or heading the caret was in, and left empty paragraphs around them. Rejecting such a paste with track changes on brings the text back as it was. Core exports `insertHTMLAtCaret`, which both editors now use.
