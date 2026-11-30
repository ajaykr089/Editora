---
"@editora/ui-core": patch
---

A `ui-table` that is wider or taller than its frame can now be scrolled from the keyboard. While it scrolls, the frame joins the tab order as a region named after the table (its `aria-label` or caption), so Tab reaches it and the arrow keys scroll it. A table that fits stays out of the tab order.
