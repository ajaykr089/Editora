---
"@editora/themes": patch
---

The toolbar's "More toolbar options" button no longer turns light gray when opened on a dark page. Its open state now follows the `--ui-color-*` theme variables instead of a fixed `#ddd`, so it stays dark when dark mode comes from those variables without `data-theme="dark"`, `.dark` or `.editora-theme-dark`.
