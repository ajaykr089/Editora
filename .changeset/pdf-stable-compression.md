---
"@editora/pdf": minor
"@editora/react-native-documents": patch
---

`compress: 'stable'` (`--stable` on the command line) gives compressed files that are byte for byte the same in every browser and in Node, for signatures, caches and tests. It uses a small compressor of its own, loaded only when asked for, and leaves nothing else to the browser. The default stays the browser's compressor, which is faster.

GIF, WebP and BMP pictures now work everywhere, in Node, workers and React Native too, without `rasterizeImage`. In Node a photo from a WebP file takes a few seconds per 12 megapixels.

Pictures that are not JPEG are packed smaller where they are photos, and grey ones are stored as grey.

SVG images: every filter is now drawn without a browser. Light, displacement, convolution, tiles, `feImage`, blending in linear light and colour changes of photos become a picture of that step alone, while the words stay searchable. Letters under such a step need an embedded font.

HTML labels in SVG images: CSS grids, wrapping and stretching flex boxes, floats, positioned boxes, `overflow: hidden`, `details`, videos (as their poster) and drawings inside the HTML are laid out.
