---
"@editora/plugins": patch
"@editora/core": patch
---

Popups use the editor's font. Side panels (document schema, translation, content rules, citations, approvals, PII, smart paste, blocks library), the mention list and the slash menu took the host page's font, which on a page without its own body font meant Times. A popup now takes the font of the editor it was opened from, unless it sets one of its own.
