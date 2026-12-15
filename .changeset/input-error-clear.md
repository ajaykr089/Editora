---
"@editora/ui-react": patch
---

Input and Textarea: an `error` prop that goes back to `undefined` now clears the message it showed, so `error={errors.email}` stops showing the error once the field is fixed. Before, only `error=""` cleared it. A `validation` prop that is left out again is removed the same way. Errors a surrounding Form set are still left alone. The login and signup blocks now clear a field's error as the user edits that field.
