# @editora/react-native-documents

## 0.2.1

### Patch Changes

- 16d4850: `compress: 'stable'` (`--stable` on the command line) gives compressed files that are byte for byte the same in every browser and in Node, for signatures, caches and tests. It uses a small compressor of its own, loaded only when asked for, and leaves nothing else to the browser. The default stays the browser's compressor, which is faster.

  GIF, WebP and BMP pictures now work everywhere, in Node, workers and React Native too, without `rasterizeImage`. In Node a photo from a WebP file takes a few seconds per 12 megapixels.

  Pictures that are not JPEG are packed smaller where they are photos, and grey ones are stored as grey.

  SVG images: every filter is now drawn without a browser. Light, displacement, convolution, tiles, `feImage`, blending in linear light and colour changes of photos become a picture of that step alone, while the words stay searchable. Letters under such a step need an embedded font.

  HTML labels in SVG images: CSS grids, wrapping and stretching flex boxes, floats, positioned boxes, `overflow: hidden`, `details`, videos (as their poster) and drawings inside the HTML are laid out.

## 0.2.0

### Minor Changes

- 47ed6bc: Word export: formulas become Word equations. PDF export: transparent PNG pictures no longer come out blank. Formulas, footnotes, tables of contents and SVG drawings now look as they do in `@editora/pdf`, and WOFF fonts can be used.

## 0.1.3

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 0.1.2

### Patch Changes

- 7f23843: New pictures in the README: every package on an iPhone and an Android phone, and the photo, table, color, mention, comment and review tools of the editor

## 0.1.1

### Patch Changes

- 9363179: The README shows the package at work.

## 0.1.0

### Minor Changes

- 57b3859: First release: makes Word, PDF and Markdown files on the phone from the HTML the editor saved, in React Native and Expo, with no server and no WebView. Reads Word, Markdown, HTML and text files back into the editor, with the comments, pictures and page setup of a Word file. Helpers for Expo share, save and pick files. Every result says what the file could not hold.
