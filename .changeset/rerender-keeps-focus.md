---
"@editora/ui-core": patch
---

Changing an attribute on a focused component no longer drops focus. Most components rebuild their markup when an attribute changes, which removed the focused input or button: typing in a combobox stopped when its `validation` changed, and focus left a dialog when its `error-message` or `submit-text` changed. Focus now goes to the same control after the update, with the caret where it was, and an open dialog no longer moves focus back to its first control when it updates.
