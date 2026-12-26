---
"@editora/ui-core": minor
"@editora/ui-react": minor
---

Form fields share their looks. `variant="outlined | filled | underlined | soft"` and `shape="pill"` work, and look the same, on every field: input, password field, textarea, select, combobox, number field, multi-select, and the date and time pickers and fields. Older names keep working: `flushed` on the input, `line` on the select, `radius="full"`.

- `floating-label` depends on the look: into the border when `outlined`, to the top of the field when `filled` (over a line, as in Material), `underlined` or `soft`, and above the field otherwise. It is no longer drawn on top of the ordinary label or of a value that is always there, such as a date.
- `floatingLabel` works on React's `PasswordField`; it had no effect.
- `NumberField` takes `size`, `variant` and `shape` in React.
- An underlined field shows focus and errors on its line instead of in a box around it.
- `filled` is grey on every field: the textarea had a border as well, the multi-select was tinted. `soft` is tinted on every field: the combobox was grey.
- The time picker's border turns red when it has an error, and the combobox's error border is as thick as the others'.
- The select starts its text at the right, clear of its arrow, in right-to-left pages.
- Placeholders are slightly darker, so that they can be read on a filled field too (4.5:1).
