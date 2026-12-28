---
"@editora/pdf": minor
---

- Formulas are typeset, with real fractions, roots, limits, matrices, colours and growing brackets, and described for screen readers.
- Footnotes go to the bottom of the page their number is on (`footnotes: 'end'` keeps them at the end).
- A table of contents shows page numbers (`contentsPageNumbers`).
- SVG images are drawn as vectors, with selectable text: also masks, patterns, blending, shadows, blurs, colour filters, text on a path and the HTML labels of Mermaid and draw.io. Before, browsers turned them into pixels and Node wrote their alt text.
- WOFF and WOFF2 fonts can be embedded, in every browser and in Node.
- `hyphenation` breaks long words, with the patterns of the `hyphenation.*` packages or your own function.
- `pdfa: true` writes PDF/A-2a, for archives.
- Indents, first-line indents, line heights, and lists with letters or roman numerals.
- Greek letters and mathematical signs show without a font file.
- A hyphen at the end of a line can no longer stick out past the margin, and copies as part of the whole word.
- Command line: `--footnotes`, `--hyphenate` and `--pdfa`; charts in Word files are drawn instead of written as tables.
