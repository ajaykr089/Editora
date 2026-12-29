# @editora/pdf

## 0.6.0

### Minor Changes

- cb1f050: AVIF pictures now work everywhere, in Node and in workers too, without `rasterizeImage`, and with `compress: 'stable'`. Pictures with 8, 10 or 12 bits, transparency, tiles, film grain, wide colours and HDR are read by a decoder of our own, 52 kB gzipped and loaded only for documents with AVIF pictures. A 12-megapixel photo takes a few seconds in Node.
- 16d4850: `compress: 'stable'` (`--stable` on the command line) gives compressed files that are byte for byte the same in every browser and in Node, for signatures, caches and tests. It uses a small compressor of its own, loaded only when asked for, and leaves nothing else to the browser. The default stays the browser's compressor, which is faster.

  GIF, WebP and BMP pictures now work everywhere, in Node, workers and React Native too, without `rasterizeImage`. In Node a photo from a WebP file takes a few seconds per 12 megapixels.

  Pictures that are not JPEG are packed smaller where they are photos, and grey ones are stored as grey.

  SVG images: every filter is now drawn without a browser. Light, displacement, convolution, tiles, `feImage`, blending in linear light and colour changes of photos become a picture of that step alone, while the words stay searchable. Letters under such a step need an embedded font.

  HTML labels in SVG images: CSS grids, wrapping and stretching flex boxes, floats, positioned boxes, `overflow: hidden`, `details`, videos (as their poster) and drawings inside the HTML are laid out.

## 0.5.1

### Patch Changes

- 2c202ed: Correct the documentation of repeatable output: files are the same on every run, and the same across browsers with `compress: false`.

## 0.5.0

### Minor Changes

- 3e41188: Smaller files: everything in a PDF except its pages, fonts and images is now compressed too. A tagged six-page report went from 83 to 33 kB. `compress: false` writes the plain form as before.
- c36ae5d: - Formulas are typeset, with real fractions, roots, limits, matrices, colours and growing brackets, and described for screen readers.
  - Footnotes go to the bottom of the page their number is on (`footnotes: 'end'` keeps them at the end).
  - A table of contents shows page numbers (`contentsPageNumbers`).
  - SVG images are drawn as vectors, with selectable text: also masks, patterns, blending, shadows, blurs, colour, noise and morphology filters, text on a path and HTML labels (Mermaid, draw.io) with tables and form fields. Before, browsers turned them into pixels and Node wrote their alt text.
  - WOFF and WOFF2 fonts can be embedded, in every browser and in Node.
  - `hyphenation` breaks long words, with the patterns of the `hyphenation.*` packages or your own function.
  - `pdfa: true` writes PDF/A-2a, for archives.
  - Indents, first-line indents, line heights, and lists with letters or roman numerals.
  - Greek letters and mathematical signs show without a font file.
  - A hyphen at the end of a line can no longer stick out past the margin, and copies as part of the whole word.
  - Command line: `--footnotes`, `--hyphenate` and `--pdfa`; charts in Word files are drawn instead of written as tables.

### Patch Changes

- Updated dependencies [0877c0a]
- Updated dependencies [5bf05ff]
  - @editora/docx@0.5.0
  - @editora/rich-text-convert@0.4.0

## 0.4.1

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/docx@0.4.1
  - @editora/rich-text-convert@0.3.2

## 0.4.0

### Minor Changes

- 5fe2678: PDFs hold Arabic, Hebrew, Hindi, Thai and other scripts as they should be read. Right-to-left text runs from the right, with lists, quotes and tables mirrored; the new `dir` option sets the direction when the first letter of a paragraph does not tell it. With the `harfbuzzjs` package passed as `fonts.shaper`, letters join and combine by the rules of the font. Thai, Lao, Burmese and Khmer lines break between words. Letters the code font lacks are written in the body font instead of "?".
- 2eeb4e1: New `pause` option for writing long documents: it is called between blocks and pages, and may return a promise, so that the page can draw and answer clicks in the meantime. Throwing in it stops the work. PDF files are also finished faster.

### Patch Changes

- Updated dependencies [81689d0]
- Updated dependencies [2eeb4e1]
  - @editora/rich-text-convert@0.3.1
  - @editora/docx@0.4.0

## 0.3.0

### Minor Changes

- 34be2be: `fonts.load` is asked for a font only when a document has characters the others cannot show, so an app need not load a Chinese font for every export. The command line finds a font on the computer by itself (`--no-system-fonts` turns that off). `fontCovers()` says which characters a font file has.

### Patch Changes

- 00f039f: README: which font to supply for Chinese, Japanese, Korean, Russian and Greek, how to supply it, and how to make a PDF of Hindi, Arabic, Hebrew and Thai text, which this package cannot write correctly yet.

## 0.2.0

### Minor Changes

- af5fc91: PDFs keep how the document looks: text and background colours, sizes, fonts (the closest standard one, or yours), centred, right-aligned and justified text, image sizes, alignment and links, column widths and cell colours. Links to a paragraph with an id work. The result has `unreadable`: the characters and scripts the file cannot show, so an app can ask before handing it over.

### Patch Changes

- Updated dependencies [0d797a4]
  - @editora/docx@0.3.1

## 0.1.2

### Patch Changes

- 800494d: The command line keeps the page size, margins, header and footer of a `.docx` file, unless you pass your own. Charts in it are written as tables. This needs `@editora/docx` 0.3 or later.
- Updated dependencies [b37e00a]
- Updated dependencies [a4b0224]
  - @editora/rich-text-convert@0.3.0
  - @editora/docx@0.3.0

## 0.1.1

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.
- Updated dependencies [df380f3]
  - @editora/docx@0.2.1
  - @editora/rich-text-convert@0.2.1

## 0.1.0

### Minor Changes

- fe383f5: New package: `@editora/pdf` writes PDFs with real text from rich-text content, with no dependencies. It takes the same document tree as `@editora/docx`, so with `@editora/rich-text-convert` it works from Tiptap, ProseMirror, Lexical, Slate, Plate, Portable Text, Editor.js, HTML and Markdown.

  - Text can be selected, searched and copied; links work, including `#anchor` links to headings; headings become bookmarks.
  - Headings, marks, nested and task lists, quotes, code blocks, rules and page breaks; images (JPEG with EXIF orientation, PNG with transparency, other formats through a canvas in browsers); tables with content-based widths, merged cells, repeated header rows and rows split across pages.
  - Built-in fonts, or your own `.ttf`/`.otf`/`.ttc` files with fallbacks for other scripts, cut down to the glyphs used.
  - Tagged for screen readers. With every font embedded, a title and alt text on every image, the file declares and passes PDF/UA-1 (checked with veraPDF).
  - Headers, footers and page numbers.
  - `@editora/pdf/ui` adds `downloadPdf` and `openPdf` with a report card, and `npx @editora/pdf notes.md -o notes.pdf` converts files from the command line.

  Anything that cannot go into the PDF is listed in `warnings`. Arabic, the Indic scripts and Thai are written without shaping for now, and right-to-left text left to right; both are warned about.

  `editora list` now includes `pdf`.

### Patch Changes

- Updated dependencies [21d4541]
  - @editora/rich-text-convert@0.2.0
  - @editora/docx@0.2.0
