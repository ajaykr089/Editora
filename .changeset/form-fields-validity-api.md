---
"@editora/ui-core": minor
---

Form fields have the validation members of a native input: `checkValidity()`, `reportValidity()`, `validity`, `validationMessage`, `willValidate` and `labels`. This applies to `ui-input`, `ui-textarea`, `ui-password-field`, `ui-number-field`, `ui-select`, `ui-multi-select`, `ui-checkbox`, `ui-switch`, `ui-radio-group` and `ui-slider`. A form that would not submit could not say which field was the problem, and form code that calls `field.checkValidity()`, as Angular and Vue form helpers and plain scripts do, threw. The answer is current even right after a script sets the value.
