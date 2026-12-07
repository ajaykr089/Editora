---
title: Container
description: Centres content and caps its width at 640, 960, 1280 or 1440px, with side padding that follows the spacing scale.
sidebar_label: Container
---

# Container

`Container` centres its content and stops it growing wider than a set size, so lines stay readable on large screens. Put it inside the page shell ([Layout](./layout.md)) and around the [sections](./section.md) of a page. The [layout system guide](../layout-system.md) shows the whole stack.

```tsx live
function ContainerDemo() {
  return (
    <ThemeProvider>
      <Container size="sm" variant="surface">Content up to 640px wide, centred.</Container>
    </ThemeProvider>
  );
}
```

```html
<ui-container size="lg">
  <ui-section>…</ui-section>
</ui-container>
```

## Sizes

| `size` | Maximum width |
| --- | --- |
| `sm` | 640px |
| `md` (default) | 960px |
| `lg` | 1280px |
| `xl` | 1440px |

## Attributes

| Attribute | Values | Default |
| --- | --- | --- |
| `size` | `sm`, `md`, `lg`, `xl` | `md` |
| `variant` | `surface`, `elevated`, `glass`, `contrast` (a background, border and shadow) | none (transparent) |
| `density` | `compact` (4px side padding), `comfortable` (12px) | 8px side padding |
| `headless` | boolean: render nothing | `false` |

The React `Container` types `size`. The other attributes pass through to the element.

## Custom properties

```css
ui-container {
  --ui-container-padding: 24px;     /* side padding */
  --ui-container-max-lg: 1200px;    /* width for size="lg" */
}
```

Also `--ui-container-max-sm`, `--ui-container-max-md`, `--ui-container-max-xl`, `--ui-container-bg`, `--ui-container-border`, `--ui-container-radius`, `--ui-container-shadow` and `--ui-container-color`. The inner element is exposed as `::part(container)`.

## Notes

- A container is only a width limit: it adds nothing to the accessibility tree. Use `<main>` or a landmark around it for page regions.
- It fires a `resize` event when its inner width changes.
- `Container` is hook-free and also exported from `@editora/ui-react/server`.
