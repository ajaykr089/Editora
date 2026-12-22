---
"@editora/ui-sortable": patch
---

Timers that run just after a drop (the focus check after a keyboard drop, the end of a drag's click guard, the check after focus leaves a picked-up item) now use the item's own document and window. A list inside an iframe checks focus in its own frame, and a test that ends within 50 ms of a drop no longer fails with "document is not defined".
