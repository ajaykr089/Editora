---
title: Combobox
description: Searchable input with option list and async state support.
sidebar_label: Combobox
---

# Combobox

```tsx live
function ComboboxDemo() {
  return (
    <ThemeProvider>
      <Combobox
        label="Assignee"
        placeholder="Search people"
        clearable
        debounce={200}
        emptyText="No matches"
        onInput={(query) => console.log(query)}
        onSelect={(value, label) => console.log(value, label)}
      >
        <button value="asha">Asha Patel</button>
        <button value="dylan">Dylan Kim</button>
      </Combobox>
    </ThemeProvider>
  );
}
```

## Key Props

`value`, `defaultValue`, `open`, `state`, `stateText`, `onChange`, `onInput`, `onDebouncedInput`, `onSelect`, `onOpenDetail`, `onCloseDetail`, `onOpen`, `onClose`, `onClear`, `clearable`, `debounce`, `validation`, `size`, `maxlength`, `readOnly`, `autofocus`, `disabled`, `name`, `required`, `placeholder`, `variant`, `radius`, `label`, `description`, `emptyText`, `noFilter`, `allowCustom`

## Notes

- `value` is the selected value (typing changes the query, reported by `onInput`). With `onChange` or `onSelect` it is controlled: a selection you do not store is undone. Use `defaultValue` for an uncontrolled combobox.

## Looks

`variant` (`outlined`, `filled`, `underlined`, `soft`) and `shape="pill"` look the same on [every field](../field-looks.mdx).
