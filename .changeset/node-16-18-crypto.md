---
"@editora/plugins": patch
"@editora/core": patch
---

Importing `@editora/plugins` (and `/enterprise`, `/collaboration`, and `@editora/markdown-editor`, which loads it)
no longer throws "crypto is not defined" on Node 16 and 18. The Yjs helper library bundled for collaboration read
the global Web Crypto object as soon as it loaded, which Node only provides from version 19. It now uses Web
Crypto when present (every browser, Node 19+) and falls back otherwise.
