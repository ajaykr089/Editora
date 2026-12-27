---
title: Date Range Picker
description: "React date range picker and web component from Editora: choose a start and an end date for forms and filters."
sidebar_label: Date Range Picker
---

# Date Range Picker

```tsx live
function DateRangePickerDemo() {
  return (
    <ThemeProvider>
      <DateRangePicker
        label="Coverage window"
        value='{"start":"2026-03-10","end":"2026-03-18"}'
        min="2026-01-01"
        max="2026-12-31"
        rangeVariant="two-fields"
        clearable
        allowSameDay
        onValueChange={(value) => console.log(value)}
      />
    </ThemeProvider>
  );
}
```

## Key Props

`value`, `defaultValue`, `open`, `defaultOpen`, `min`, `max`, `locale`, `translations`, `weekStart`, `size`, `shape`, `bare`, `variant`, `state`, `rangeVariant`, `label`, `hint`, `error`, `allowSameDay`, `allowPartial`, `closeOnSelect`, `clearable`, `disabled`, `readOnly`, `required`, `name`, `nameStart`, `nameEnd`, `mode`, `showFooter`, `onInput`, `onChange`, `onValueChange`, `onOpen`, `onClose`, `onInvalid`

## Notes

- `value` is a serialized range string consumed by the custom element.
- Use `nameStart` and `nameEnd` when your form needs distinct field names.

## Looks

`variant` (`outlined`, `filled`, `underlined`, `soft`) and `shape="pill"` look the same on [every field](../field-looks.mdx).
