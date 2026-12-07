---
title: Flex
description: Flexbox layout element for a single line of items, with gaps, alignment, wrapping and responsive values.
sidebar_label: Flex
---

# Flex

`Flex` lays its children out in one line, as a row or a column: toolbars, button bars, a heading next to its actions, a vertical stack of cards. For layouts in columns use [Row and Col](./row.md), and for two-dimensional layouts use [Grid](./grid.md). The [layout system guide](../layout-system.md) explains how they fit together.

```tsx live
function FlexDemo() {
  return (
    <ThemeProvider>
      <Flex justify="space-between" align="center" gap="sm" wrap="wrap">
        <strong>Invoices</strong>
        <Flex gap="xs">
          <Button variant="outline">Export</Button>
          <Button>New invoice</Button>
        </Flex>
      </Flex>
    </ThemeProvider>
  );
}
```

```html
<ui-flex justify="space-between" align="center" gap="sm" wrap="wrap">
  <strong>Invoices</strong>
  <ui-flex gap="xs">
    <ui-button variant="outline">Export</ui-button>
    <ui-button>New invoice</ui-button>
  </ui-flex>
</ui-flex>
```

## Props

| Prop (attribute) | Values | Default |
| --- | --- | --- |
| `direction` | `row`, `column`, `row-reverse`, `column-reverse` | `row` |
| `align` | CSS `align-items`: `stretch`, `center`, `flex-start`, `flex-end`, `baseline` | `stretch` |
| `justify` | CSS `justify-content`: `flex-start`, `center`, `flex-end`, `space-between`, `space-around`, `space-evenly` | `flex-start` |
| `wrap` | `nowrap`, `wrap`, `wrap-reverse` | `nowrap` |
| `gap`, `rowGap` (`rowgap`), `columnGap` (`columngap`) | space token (`xs`, `sm`, `md`, `lg`, `xl`) or CSS length | `0` |
| `display` | `flex`, `inline-flex` | `flex` |
| `headless` | boolean: drop the flex layout (block, no gap) | `false` |

Every prop except `headless` also takes a per-breakpoint object ([responsive values](../layout-system.md#responsive-values)).

## Stack

A vertical stack is a column flex:

```tsx
<Flex direction="column" gap="md">
  <Card>One</Card>
  <Card>Two</Card>
</Flex>
```

## Responsive direction

```tsx
<Flex direction={{ initial: 'column', md: 'row' }} gap={{ initial: 'sm', md: 'lg' }}>
  <Box>Stacked on phones</Box>
  <Box>side by side from 768px</Box>
</Flex>
```

## Notes

- Use `wrap="wrap"` for rows that hold several controls, so they move to a new line instead of overflowing on narrow screens.
- `row-reverse` and `column-reverse` change only the visual order. The Tab key and screen readers follow the source order.
- `Flex` is hook-free and also exported from `@editora/ui-react/server`.
