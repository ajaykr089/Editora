---
title: Section
description: A vertical band of a page with consistent padding, and optionally a surface, tone, radius and inset.
sidebar_label: Section
---

# Section

`Section` gives a region of a page consistent vertical padding. With a `variant` it also gets a surface (background, border and shadow), with `tone` an accent colour, and with `radius` rounded corners. Sections usually sit inside a [Container](./container.md). See the [layout system guide](../layout-system.md).

```tsx live
function Example() {
  return (
    <ThemeProvider>
      <Section variant="surface" radius="lg" size="large">Content block</Section>
    </ThemeProvider>
  );
}
```

```html
<ui-section variant="surface" radius="lg" size="large">Content block</ui-section>
```

## Props

| Prop | Values | Default |
| --- | --- | --- |
| `size` | `small` (8px vertical padding), `medium` (14px), `large` (22px) | `medium` |
| `variant` | `default`, `surface`, `muted`, `outline`, `elevated`, `contrast`, `gradient` | `default` (no surface) |
| `tone` | `neutral`, `brand`, `success`, `warning`, `danger`, `info` | `neutral` |
| `radius` | `none`, `sm`, `md`, `lg`, `xl` | theme radius |
| `density` | `compact` (2px side padding), `comfortable` (8px) | no side padding |
| `inset` | boolean: 8px margin on both sides | `false` |
| `headless` | boolean: hide the section | `false` |

Section sizes are `small`, `medium` and `large`, not `sm`/`md`/`lg`.

## Custom properties

`--ui-section-pad-y`, `--ui-section-pad-x`, `--ui-section-radius`, `--ui-section-bg`, `--ui-section-text`, `--ui-section-border`, `--ui-section-shadow` and `--ui-section-accent`. The inner element is exposed as `::part(section)`.

## Notes

- The section renders a `<section>` element without a name, which is not a landmark. To make a region a landmark, give your own `<section>` an `aria-label`, or use `<nav>`, `<aside>` or `<main>`.
- `Section` is hook-free and also exported from `@editora/ui-react/server`.
