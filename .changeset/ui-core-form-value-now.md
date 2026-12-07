---
"@editora/ui-core": patch
---

Fields set from script now send their new value at once: `field.value = x; form.requestSubmit()` (or `new FormData(form)`) used to send the old value, so a filled-in password field could submit empty. This covers ui-checkbox, ui-switch, ui-number-field, ui-password-field, ui-textarea, ui-select, ui-multi-select, ui-radio-group and ui-slider. `ui-card` no longer clips a select menu or tooltip that opens past its edge; it still clips when it has media or an inset section.
