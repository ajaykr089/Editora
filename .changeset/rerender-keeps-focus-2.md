---
"@editora/ui-core": patch
---

A component no longer re-renders while an IME (Japanese, Chinese, Korean input, dictation) is composing text in one of its inputs, which cancelled the composition; it updates once the composition ends. A pagination page number keeps focus when `count` or another attribute changes, instead of focus jumping to the current page, and a `ui-button` or `ui-trace-item` keeps focus when `href` turns it into a link.
