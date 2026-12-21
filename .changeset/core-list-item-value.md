---
"@editora/core": patch
---

The sanitizer keeps `value` on `<li>`, the number a list item shows. Without it, a list pasted from Word whose numbering skips an item that only holds a deeper list was renumbered.
