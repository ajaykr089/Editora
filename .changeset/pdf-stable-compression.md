---
"@editora/pdf": minor
---

`compress: 'stable'` (`--stable` on the command line) gives compressed files that are byte for byte the same in every browser and in Node, for signatures, caches and tests. It uses a small compressor of its own, loaded only when asked for. The default stays the browser's compressor, which is faster.
