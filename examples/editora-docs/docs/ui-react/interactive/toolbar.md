---
title: Toolbar
description: "React toolbar and web component from Editora: a row of controls with keyboard focus managed for you."
sidebar_label: Toolbar
---

# Toolbar

```tsx live
function ToolbarDemo() {
  return (
    <ThemeProvider>
      <Toolbar variant="soft" density="compact">
        <button>Undo</button>
        <button>Redo</button>
        <button>Publish</button>
      </Toolbar>
    </ThemeProvider>
  );
}
```

## Key Props

`orientation`, `variant`, `size`, `density`, `wrap`, `loop`, `headless`
