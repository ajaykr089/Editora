---
"@editora/ui-core": patch
---

Form fields keep focus, and take it from `focus()`:

- `focus()` on `ui-textarea`, `ui-multi-select`, `ui-slider`, `ui-time-field`, `ui-date-field` and `ui-radio-group` did nothing. It now focuses the control Tab would reach, so code that moves focus to the first field with an error works for every field.
- Setting `data-error`, `label` or `description` on a focused `ui-input` or `ui-textarea` (and `label` or `description` on `ui-number-field` and `ui-slider`) rebuilt the control, and focus fell back to the page. The text is now updated in place: an error shown while someone types no longer interrupts them.
