---
"@editora/ui-core": patch
---

Data table: the totals row follows a column's alignment when `data-align` is set, changed or removed on its header after the first render (for example by a framework re-rendering the header). Before, the totals kept the alignment they were first built with.
