---
"@editora/ui-react": patch
---

PasswordField, NumberField, DateField, TimeField, MultiSelect, Select, PinInput, TransferList, DatePicker, DateRangePicker, DateTimePicker, DateRangeTimePicker and TimePicker no longer remove an error a surrounding Form set when they re-render. Before, any prop change on one of these fields dropped the Form's message (and its `validation="error"` or `invalid` flag). Leaving out `error`, `validation` or `invalid`, or passing `invalid={false}`, now removes only what the prop itself set. `error=""` still clears any error.
