---
title: Date Field
description: "React date field and web component from Editora: type a date part by part, with full keyboard access."
sidebar_label: Date Field
---

# Date Field

```tsx live
function DateFieldDemo() {
  return (
    <ThemeProvider>
      <DateField
        label="Due date"
        value="2026-03-18"
        min="2026-01-01"
        max="2026-12-31"
        locale="en-IN"
        onValueChange={(value) => console.log(value)}
      />
    </ThemeProvider>
  );
}
```

## Key Props

`value`, `min`, `max`, `locale`, `label`, `description`, `error`, `name`, `required`, `disabled`, `readOnly`, `onChange`, `onValueChange`

## Notes

- Use `DateField` for segmented keyboard input.
- Use `TimeField` from the same wrapper module when you need time-only segmented entry.

## Looks

`variant` (`outlined`, `filled`, `underlined`, `soft`) and `shape="pill"` look the same on [every field](../field-looks.mdx).
