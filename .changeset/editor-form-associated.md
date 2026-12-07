---
"@editora/core": minor
---

`<editora-editor>` is now a form field. Give it a `name` and it sends its HTML with the form it is in, like a textarea; `required` stops an empty editor from being sent, a form reset puts the starting content back, and a disabled fieldset disables it. It has `value`, `form`, `validity`, `checkValidity()` and `reportValidity()`.

`aria-describedby` and `aria-invalid` on the element now reach the editable area, so a screen reader reads a field error. Typing into an empty editor now starts a paragraph instead of a bare text line. Toolbar items can set `ariaLabel` for a name that differs from their text (the heading menu is now named "Text style"), and an overflowing toolbar no longer leaves a separator beside an empty group.
