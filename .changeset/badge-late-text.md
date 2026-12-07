---
"@editora/ui-core": patch
---

`ui-badge` shows text that is filled in after it is in the page. Angular renders `<ui-badge>{{ status }}</ui-badge>` as an empty text node and sets its value a moment later; the badge had already hidden its empty label and stayed an empty coloured pill. It now follows changes to its text and icon.
