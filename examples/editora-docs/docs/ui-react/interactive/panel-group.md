---
title: Panel Group
description: "React resizable panels and web component from Editora: split a page into panels that people can resize."
sidebar_label: Panel Group
---

# Panel Group

```tsx live
function PanelGroupDemo() {
  return (
    <ThemeProvider>
      <PanelGroup orientation="horizontal" onLayoutChange={(detail) => console.log(detail.sizes)}>
        <Panel size={30} minSize={20}>Navigation</Panel>
        <Splitter ariaLabel="Resize navigation" />
        <Panel size={70}>Workspace</Panel>
      </PanelGroup>
    </ThemeProvider>
  );
}
```

## Key Props

`orientation`, `storageKey`, `autoSave`, `onLayoutChange`, `onResizeStart`, `onResize`, `onResizeEnd`

## Notes

- Use `Panel` for sized regions and `Splitter` between them.
- `Panel` supports `size`, `minSize`, `maxSize`, `collapsedSize`, and `collapsed`.
