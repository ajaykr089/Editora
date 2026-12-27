---
title: Inline Edit
description: "React inline edit and web component from Editora: change a text in place, without opening a form."
sidebar_label: Inline Edit
---

# Inline Edit

```tsx live
function InlineEditDemo() {
  return (
    <ThemeProvider>
      <InlineEdit
        value="Quarterly release notes"
        placeholder="Add a title"
        onSave={(detail) => console.log(detail.value)}
        onCancel={(value) => console.log(value)}
      />
    </ThemeProvider>
  );
}
```

## Key Props

`value`, `placeholder`, `editing`, `multiline`, `disabled`, `readOnly`, `name`, `onChange`, `onValueChange`, `onSave`, `onCancel`
