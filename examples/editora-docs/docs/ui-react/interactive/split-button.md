---
title: Split Button
description: "React split button and web component from Editora: a main action with a menu of further actions."
sidebar_label: Split Button
---

# Split Button

```tsx live
function SplitButtonDemo() {
  return (
    <ThemeProvider>
      <SplitButton
        label="Publish"
        menuLabel="More publishing actions"
        variant="primary"
        items={[
          { value: 'schedule', label: 'Schedule publish', shortcut: '⌘K' },
          { value: 'archive', label: 'Archive draft', tone: 'danger' }
        ]}
        onPrimaryAction={() => console.log('primary')}
        onSelect={(detail) => console.log(detail.value)}
      />
    </ThemeProvider>
  );
}
```

## Key Props

`label`, `menuLabel`, `menuHeading`, `menuDescription`, `variant`, `density`, `menuDensity`, `menuShape`, `disabled`, `items`, `onPrimaryAction`, `onSelect`
