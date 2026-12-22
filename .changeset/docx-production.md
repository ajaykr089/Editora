---
"@editora/docx": minor
---

Word files keep their look, and the files it writes hold up in Word.

**Kept both ways now:** text colour, shading, size and font, alignment, image size, side and link, column widths, cell colours, and links to places inside the document. Pass `formatting: false` to `readDocx` for structure only, as before. Use it with `@editora/rich-text-convert` 0.3 or later, which carries these to your editor.

**New in `writeDocx`:** `header`, `footer`, `pageNumbers`, `orientation`, `margin`, more page sizes, `subject`, `keywords`, `baseUrl` for relative links and images, and `rasterizeImage`. In browsers, SVG, WebP, AVIF and HEIC images are converted to PNG. The command line has the matching options and reads images next to the file.

**Headers, footers, comments and charts are read too:**

- `readDocx` returns `layout`: page size, margins, header and footer. `writeDocx(doc, { ...layout })` writes them again.
- `readDocx` returns `comments`, with replies and what is resolved, in the shape Editora's comments plugin uses. `writeDocx(doc, { comments })` writes them as Word comments.
- Charts become pictures drawn from the numbers in the file, or tables with `charts: 'table'`. The newest kinds (sunburst, waterfall...) are still left out, with a warning.

**Fixed when writing:**

- Some characters and link addresses made a file that Word reports as damaged.
- Bullets inside numbered lists became numbers, and nested lists lost their start number.
- Every table got a header look, and two tables in a row became one.
- Code, tables and paragraphs in a list item left the list. Task lists showed a bullet and a box; they are now boxes you can tick.
- Arabic and Hebrew paragraphs started on the left.
- An image wider than its table cell, or taller than the page, ran off it.

**Fixed when reading:**

- Numbered headings became list items, and a list that continued after a paragraph restarted at 1.
- Hidden text was shown. It is now left out, with a warning.
- Links that could run scripts were kept. They are now removed, with a warning.
- Links and images in footnotes could point at the wrong target.
