---
"@editora/rich-text-convert": minor
---

Reading HTML:

- A formula drawn by KaTeX, MathJax or MathML is read once, where it came out three times before. Its MathML is kept, for formats that can show it (HTML, PDF, Word); the others get a line of text with superscripts and subscripts.
- Footnotes and tables of contents are known as such, and footnote numbers link to their note.
- Indents, first-line indents, line heights, and lists with letters or roman numerals are kept, and written back to HTML.
- An `<svg>` drawn in the page is read as an image, with its filters and HTML labels, also in the middle of a paragraph.
- Table captions are kept, and the summary of a collapsible section no longer runs into its text.
