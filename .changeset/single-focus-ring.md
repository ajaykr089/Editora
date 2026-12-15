---
"@editora/ui-core": patch
---

`ui-checkbox`, `ui-radio`, `ui-switch` and `ui-toggle` show one focus ring instead of two (the browser outline on the element was drawn around the component's own ring). In forced-colors mode, where the ring cannot show, checkbox and radio draw a Highlight outline.
