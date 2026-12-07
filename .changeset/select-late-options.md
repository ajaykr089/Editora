---
"@editora/ui-core": patch
---

`ui-select` keeps a value set before its options exist. Angular's `@for`, or options loaded from a request, add the `<option>`s after `value` is set; the select fell back to the first option and kept it once the options came, so it showed and submitted the wrong choice (an order that was "failed" showed "Paid"). The value asked for is now selected as soon as an option with it appears.
