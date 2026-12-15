---
"@editora/ui-core": patch
---

`ui-input` and `ui-number-field` show the required asterisk when `required` is added after the first render, which is how React sets it. The field was required but its label had no asterisk; removing `required` now also removes it.
