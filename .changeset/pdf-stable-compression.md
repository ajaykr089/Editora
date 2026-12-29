---
"@editora/pdf": minor
"@editora/react-native-documents": patch
---

`compress: 'stable'` (`--stable` on the command line) gives compressed files that are byte for byte the same in every browser and in Node, for signatures, caches and tests. It uses a small compressor of its own, loaded only when asked for, and leaves nothing else to the browser. The default stays the browser's compressor, which is faster.

GIF, WebP and BMP pictures now work everywhere, in Node, workers and React Native too, without `rasterizeImage`. In Node a photo from a WebP file takes a few seconds per 12 megapixels.

Pictures that are not JPEG are packed smaller where they are photos, and grey ones are stored as grey.

SVG images: light on noise (`feDiffuseLighting`, `feSpecularLighting`) and displacement by noise (`feDisplacementMap`) are drawn without turning the image into pixels, so text in it stays text. `lighting-color` is understood.
