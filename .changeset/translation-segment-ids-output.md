---
"@editora/core": patch
---

Saved HTML no longer carries `data-translation-segment-id` on every paragraph. The translation workflow plugin numbers paragraphs as soon as it is loaded, so this happened with `plugins="all"` even when nobody used translation. The numbers only mean something while the page is open. A locked segment keeps its lock in saved HTML through `data-translation-locked`.
