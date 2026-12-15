---
"@editora/ui-core": patch
---

`ui-input` and `ui-number-field` labels use the text colour, like the select, textarea, file upload and date picker labels. They were the muted grey, so in a form the Input and NumberField labels looked fainter than the ones beside them. `--ui-label-color` still overrides the input's.
