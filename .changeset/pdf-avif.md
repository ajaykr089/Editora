---
"@editora/pdf": minor
---

AVIF pictures now work everywhere, in Node and in workers too, without `rasterizeImage`, and with `compress: 'stable'`. Pictures with 8, 10 or 12 bits, transparency, tiles, film grain, wide colours and HDR are read by a decoder of our own, 52 kB gzipped and loaded only for documents with AVIF pictures. A 12-megapixel photo takes a few seconds in Node.
