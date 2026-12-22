---
"@editora/rich-text-convert": minor
---

Text colour, shading, size and font, alignment, image size and link, column widths and cell colours are now part of the document tree.

HTML, Lexical, Slate and Plate read and write them. Tiptap gets alignment, image sizes and column widths, and text styles with the new `tiptap: { textStyle: true }` option (Tiptap rejects marks it does not know, so it is off by default). Other formats report what they cannot hold, so `--strict` can now fail on styled content that passed before.

Two images in a row, each on its own line, no longer end up side by side in HTML.

HTML keeps the marks that show which text a comment is about (`data-comment-id`), as Editora's comments plugin writes them. Other formats say when they are lost.
