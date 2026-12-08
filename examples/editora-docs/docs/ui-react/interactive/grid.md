---
title: Grid
description: CSS grid layout element with explicit tracks, auto placement, alignment and responsive values.
sidebar_label: Grid
---

# Grid

`Grid` is a CSS grid. Use it when you think in tracks: fixed side panels with a flexible middle, auto-filling card grids, items that span rows. For column layouts on a 12-column grid, [Row and Col](./row.md) are simpler. See the [layout system guide](../layout-system.md).

```tsx live
function GridDemo() {
  return (
    <ThemeProvider>
      <Grid columns="repeat(auto-fill, minmax(140px, 1fr))" gap="md">
        <Box variant="surface" p="md">A</Box>
        <Box variant="surface" p="md">B</Box>
        <Box variant="surface" p="md">C</Box>
        <Box variant="surface" p="md">D</Box>
      </Grid>
    </ThemeProvider>
  );
}
```

```html
<ui-grid columns="repeat(auto-fill, minmax(140px, 1fr))" gap="md">
  <div>A</div><div>B</div><div>C</div><div>D</div>
</ui-grid>
```

## Props

The props map to the CSS grid properties of the same name, so they take CSS values:

| Prop (attribute) | CSS property | Default |
| --- | --- | --- |
| `columns` | `grid-template-columns` | `1fr` |
| `rows` | `grid-template-rows` | `none` |
| `gap`, `rowGap` (`rowgap`), `columnGap` (`columngap`) | `gap`, also space tokens `xs` to `xl` | `0` |
| `autoFlow` (`autoflow`) | `grid-auto-flow` | `row` |
| `autoRows` (`autorows`), `autoColumns` (`autocolumns`) | `grid-auto-rows`, `grid-auto-columns` | `auto` |
| `align`, `justify`, `place` | `align-items`, `justify-items`, `place-items` | `stretch` |
| `alignContent`, `justifyContent`, `placeContent` | `align-content`, `justify-content`, `place-content` | `normal` |
| `display` | `grid` or `inline-grid` | `grid` |
| `headless` | boolean: hide the grid | `false` |

Every prop except `headless` also takes a per-breakpoint object ([responsive values](../layout-system.md#responsive-values)).

## Responsive tracks

```tsx
<Grid columns={{ initial: '1fr', md: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }} gap={{ initial: 'sm', md: 'lg' }}>
  {items}
</Grid>
```

## Placing items

Children place themselves with the CSS grid properties. [Box](./box.md) has them as props:

```tsx
<Grid columns="repeat(4, minmax(0, 1fr))" gap="md">
  <Box gridColumn="span 2" gridRow="span 2">Featured</Box>
  <Box>One</Box>
  <Box>Two</Box>
  <Box gridColumn={{ initial: 'span 2', lg: 'span 1' }}>Three</Box>
</Grid>
```

## Notes

- Prefer `minmax(0, 1fr)` to `1fr` for tracks whose content may be wide. A `1fr` track cannot shrink below its content.
- Placement changes only the visual order. Keep the source in reading order for keyboard and screen-reader users.
- Values that are not plain CSS are dropped, including anything with `;`, `{`, `}` or `<`. Templates with quotes and `[line-names]` work.
- `Grid` is hook-free and also exported from `@editora/ui-react/server`.
