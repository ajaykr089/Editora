---
title: Row and Col
description: A 12-column grid of rows and columns with responsive spans, offsets, ordering and gutters.
sidebar_label: Row and Col
---

# Row and Col

`Row` and `Col` lay a page out in columns, in the style of Bootstrap's rows and columns. A row is divided into 12 columns (any count with `columns`), and each `Col` covers some of them. Columns wrap onto a new line when the row is full. The gutter is a real `gap`, so it needs no negative margins and never adds space at the row's edges.

They render the `ui-row` and `ui-col` elements from `@editora/ui-core`, which work the same without React. The [layout system guide](../layout-system.md) shows how they fit with Container, Section, Grid and Flex.

```tsx
import { Row, Col } from '@editora/ui-react';

export function Page() {
  return (
    <Row gap="lg">
      <Col md={8}>Main content</Col>
      <Col md={4}>Sidebar</Col>
    </Row>
  );
}
```

```html
<ui-row gap="lg">
  <ui-col md="8">Main content</ui-col>
  <ui-col md="4">Sidebar</ui-col>
</ui-row>
```

## Column widths

| `span` | Width |
| --- | --- |
| none (the default) | shares the row equally with the other columns that have no span |
| `1` to `48` | that many of the row's columns, gutters included |
| `fill` | shares the space left after the other columns |
| `auto` | as wide as its content |
| `full` | the whole row |

```tsx live
function ColumnWidths() {
  return (
    <ThemeProvider>
      <Flex direction="column" gap="md">
        <Row gap="md">
          <Col span={4}><Box variant="surface" p="md">span 4</Box></Col>
          <Col span={8}><Box variant="surface" p="md">span 8</Box></Col>
        </Row>
        <Row gap="md">
          <Col><Box variant="surface" p="md">equal</Box></Col>
          <Col><Box variant="surface" p="md">equal</Box></Col>
          <Col><Box variant="surface" p="md">equal</Box></Col>
        </Row>
        <Row gap="md">
          <Col span="auto"><Box variant="surface" p="md">auto: as wide as its text</Box></Col>
          <Col span="fill"><Box variant="surface" p="md">fill: the rest</Box></Col>
        </Row>
      </Flex>
    </ThemeProvider>
  );
}
```

## Responsive

Breakpoints are mobile first: `sm` from 640px, `md` from 768px, `lg` from 1024px, `xl` from 1280px (a theme can change them, see [custom breakpoints](../layout-system.md#custom-breakpoints)). Set the span for each with the `sm`, `md`, `lg` and `xl` props, or pass `span` an object:

Make the window narrower or wider to see the columns change:

```tsx live
function ResponsiveColumns() {
  return (
    <ThemeProvider>
      <Row gap={{ initial: 'sm', md: 'md' }}>
        {/* Full width on phones, half from md, a third from lg */}
        <Col md={6} lg={4}><Box variant="surface" p="md">md 6, lg 4</Box></Col>
        <Col md={6} lg={4}><Box variant="surface" p="md">md 6, lg 4</Box></Col>
        <Col md={12} lg={4}><Box variant="surface" p="md">md 12, lg 4</Box></Col>

        {/* Two per line until lg, then four */}
        <Col span={{ initial: 6, lg: 3 }}><Box variant="surface" p="md">6, then 3</Box></Col>
        <Col span={{ initial: 6, lg: 3 }}><Box variant="surface" p="md">6, then 3</Box></Col>
        <Col span={{ initial: 6, lg: 3 }}><Box variant="surface" p="md">6, then 3</Box></Col>
        <Col span={{ initial: 6, lg: 3 }}><Box variant="surface" p="md">6, then 3</Box></Col>
      </Row>
    </ThemeProvider>
  );
}
```

A column that only has breakpoint spans is full width below the first one, so content stacks on phones without extra props. Every other prop of `Row` and `Col` takes the same `{ initial, sm, md, lg, xl }` object.

In HTML the object is JSON: `<ui-col span='{"initial":6,"lg":3}'>`.

## Card grids

`cols` on the row sizes every child that has no span of its own, so a list of cards needs no `Col` wrappers:

```tsx live
function CardGrid() {
  const products = ['Desk', 'Chair', 'Lamp', 'Shelf', 'Rug', 'Plant', 'Clock', 'Mirror'];
  return (
    <ThemeProvider>
      <Row cols={{ initial: 1, sm: 2, lg: 4 }} gap="md">
        {products.map((name) => (
          <Box key={name} variant="surface" p="md">{name}</Box>
        ))}
      </Row>
    </ThemeProvider>
  );
}
```

`cols="auto"` makes each child as wide as its content. Children that are not `Col` are sized like a `Col` without a span.

## Offset, order and alignment

```tsx live
function OffsetOrderAlign() {
  return (
    <ThemeProvider>
      <Row gap="md" align="center" style={{ minHeight: 140 }}>
        <Col span={6} offset={3}><Box variant="surface" p="md">Centred: span 6, offset 3</Box></Col>
        <Col span="auto" order="last"><Box variant="surface" p="md">First in the source, shown last</Box></Col>
        <Col span="auto" offset="auto" align="end"><Box variant="surface" p="md">Pushed right, aligned to the bottom</Box></Col>
      </Row>
    </ThemeProvider>
  );
}
```

- `offset`: columns to skip before this one, or `auto` to push it (and everything after it) to the end of the line.
- `order`: a number, `first` or `last`. It changes only the visual order. Screen readers and the Tab key follow the source order, so keep the source in a sensible reading order.
- `align` on a `Col`: its own vertical alignment. On the `Row` it aligns every column, and columns stretch to the same height by default.
- `justify` on the row: where leftover space goes (`start`, `center`, `end`, `between`, `around`, `evenly`).

## Gutters

`gap` sets the space between columns and between lines. Use a space token (`none`, `xs`, `sm`, `md`, `lg`, `xl`), a CSS length or, in React, a number of pixels. `columnGap` and `rowGap` set one direction. The default is `lg`. To change it for a whole page, set the `--ui-row-gap` custom property:

```css
.dashboard { --ui-row-gap: 12px; }
```

## Nesting

A `Row` inside a `Col` starts fresh: its own column count, gutter and `cols`. Nothing is inherited from the outer row.

```tsx live
function NestedRows() {
  return (
    <ThemeProvider>
      <Row gap="md">
        <Col md={8}>
          <Box variant="surface" p="md">
            Outer: md 8
            <Row gap="xs" columns={4} style={{ marginTop: 12 }}>
              <Col span={1}><Box variant="outline" p="sm">1 of 4</Box></Col>
              <Col span={3}><Box variant="outline" p="sm">3 of 4</Box></Col>
            </Row>
          </Box>
        </Col>
        <Col md={4}><Box variant="surface" p="md">Outer: md 4</Box></Col>
      </Row>
    </ThemeProvider>
  );
}
```

## Props

### Row

| Prop | Type | Default |
| --- | --- | --- |
| `columns` | `number` (1-48) | `12` |
| `cols` | `number` (1-48) or `'auto'` | none |
| `gap`, `rowGap`, `columnGap` | space token, CSS length or pixels | `'lg'` |
| `align` | `'start' \| 'center' \| 'end' \| 'stretch' \| 'baseline'` | `'stretch'` |
| `justify` | `'start' \| 'center' \| 'end' \| 'between' \| 'around' \| 'evenly'` | `'start'` |
| `nowrap` | `boolean` | `false` |

### Col

| Prop | Type | Default |
| --- | --- | --- |
| `span` | `number \| 'fill' \| 'auto' \| 'full'` | equal share |
| `sm`, `md`, `lg`, `xl` | same as `span`, from that breakpoint up | none |
| `offset` | `number` (0-47) or `'auto'` | `0` |
| `order` | `number \| 'first' \| 'last'` | source order |
| `align` | `'start' \| 'center' \| 'end' \| 'stretch' \| 'baseline'` | the row's `align` |

Every prop except `nowrap` and the breakpoint shorthands also takes a `{ initial, sm, md, lg, xl }` object. Values outside the ranges above are ignored.

## Server rendering

`Row` and `Col` use no hooks. They are exported from `@editora/ui-react/server` for React Server Components. Add the preload stylesheet (`@editora/ui-core/preload.css` or `<EditoraPreloadStyle />`) so rows already wrap before the elements are defined.

## Row and Col or Grid?

Use `Row` and `Col` for page and form layouts that follow a column grid: sidebars, splits and responsive card lists. Use [`Grid`](./grid.md) for two-dimensional layouts that need explicit rows, named areas or items that span rows.
