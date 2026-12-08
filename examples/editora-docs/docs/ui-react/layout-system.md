---
title: "Layout system"
description: "How to lay out pages with Editora: Container, Section, Row and Col, Grid, Flex, Box, MasonryGrid and Layout. Spacing tokens, responsive values and breakpoints, theming, recipes for common pages, server rendering and accessibility."
sidebar_label: "Layout system"
---

# Layout system

Editora's layout elements cover everything from the page shell down to the gap between two buttons. They all share the same spacing tokens, the same responsive syntax and the same breakpoints. Each one is a custom element from `@editora/ui-core` with a React wrapper in `@editora/ui-react`. You can use them in plain HTML, React, Vue, Svelte or Angular.

```tsx
import { Container, Section, Row, Col, Flex, Grid, Box } from '@editora/ui-react';
```

```html
<script type="module">import '@editora/ui-core';</script>
```

## Which element to use

| Element | Use it for |
| --- | --- |
| [`Layout`](./interactive/layout.md) | The application shell: header, sidebar, main content, aside and footer, with a collapsible sidebar and a mobile drawer. |
| [`Container`](./interactive/container.md) | Centring content and capping its width (640, 960, 1280 or 1440px). |
| [`Section`](./interactive/section.md) | A vertical band of the page with consistent padding, and optionally a surface, tone and radius. |
| [`Row` and `Col`](./interactive/row.md) | Column layouts on a 12-column grid: sidebars, splits, form columns, responsive card lists. |
| [`Grid`](./interactive/grid.md) | Two-dimensional CSS grid layouts: explicit tracks, named areas, items that span rows. |
| [`Flex`](./interactive/flex.md) | One line of items: toolbars, button bars, a heading next to its actions, stacks. |
| [`Box`](./interactive/box.md) | One element with spacing, sizing, position or a surface (padding, background, border, radius, elevation). |
| [`MasonryGrid`](./interactive/masonry-grid.md) | Items of different heights packed into columns: galleries, notes, pinboards. |
| `PlacementGrid` | A grid whose items users can move with the pointer or keyboard (dashboards that users arrange). |
| [`AspectRatio`](./interactive/aspect-ratio.md), [`Separator`](./interactive/separator.md) | Fixed-ratio media frames, and dividers between regions. |

A rule of thumb: use `Row`/`Col` when you think in columns, `Grid` when you think in tracks and areas, and `Flex` when you think in a single line.

## A page in one example

```tsx
import { Layout, Container, Section, Row, Col, Flex, Box, Button, Heading } from '@editora/ui-react';

export function SettingsPage() {
  return (
    <Container size="lg">
      <Section size="large">
        <Flex justify="space-between" align="center" wrap="wrap" gap="sm">
          <Heading level={1}>Settings</Heading>
          <Button>Save changes</Button>
        </Flex>
      </Section>

      <Section>
        <Row gap="lg">
          <Col md={4}>
            <Box variant="surface" radius="lg" p="lg">Navigation</Box>
          </Col>
          <Col md={8}>
            <Box variant="surface" radius="lg" p="lg">Form</Box>
          </Col>
        </Row>
      </Section>
    </Container>
  );
}
```

On phones the navigation and the form stack. From 768px (`md`) they sit side by side, at 4 and 8 of 12 columns.

## Spacing tokens

Gaps, padding and margins take a space token or any CSS length. The tokens follow the theme's spacing scale, so changing the theme changes every layout at once:

| Token | Custom property | Default theme |
| --- | --- | --- |
| `none` | | `0` |
| `xs` | `--ui-space-xs` | 4px |
| `sm` | `--ui-space-sm` | 8px |
| `md` | `--ui-space-md` | 12px |
| `lg` | `--ui-space-lg` | 24px |
| `xl` | `--ui-space-xl` | 32px |

`Box` also accepts `xxs` and `2xl`. Change the scale with the theme:

```ts
import { applyTheme, createThemeTokens } from '@editora/ui-core';

applyTheme(createThemeTokens({ spacing: { sm: '6px', md: '10px', lg: '20px' } }));
```

Without a theme the tokens fall back to built-in values, which are close to the table (`lg` is 20px and `xl` is 28px).

## Responsive values

Every layout prop takes one value, or an object with a value per breakpoint:

```tsx
<Grid columns={{ initial: '1fr', md: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' }} gap={{ initial: 'sm', md: 'lg' }} />
<Flex direction={{ initial: 'column', md: 'row' }} />
<Box p={{ initial: 'md', lg: 'xl' }} />
<Col span={{ initial: 12, md: 6 }} />
```

In HTML the object is JSON in the attribute. Single quotes around the attribute keep the JSON readable:

```html
<ui-grid columns='{"initial":"1fr","md":"repeat(2, 1fr)"}' gap="md"></ui-grid>
```

Breakpoints are mobile first: a value applies from its breakpoint up, until a larger breakpoint overrides it.

| Key | Applies from | Typical screen |
| --- | --- | --- |
| `initial` | 0px | phones |
| `sm` | 640px | large phones, small tablets |
| `md` | 768px | tablets |
| `lg` | 1024px | laptops |
| `xl` | 1280px | desktops |

The breakpoints follow the viewport width, not the width of the element's container.

### Custom breakpoints

Set your own breakpoints in the theme:

```ts
applyTheme(createThemeTokens({ breakpoints: { sm: '600px', md: '900px', lg: '1200px', xl: '1536px' } }));
```

The theme writes `--ui-breakpoint-sm` and the others to the page. A layout element reads these values when it renders. Apply the theme before the layout renders (usually at startup). An element that rendered earlier picks up a new theme on its next attribute change. You can also set a breakpoint for one part of the page, because each element reads the value it inherits:

```css
.narrow-panel { --ui-breakpoint-md: 1000px; }
```

Breakpoint values must be `px`, `em` or `rem`. Anything else falls back to the defaults.

## Naming: React props and HTML attributes

React props are camelCase, and the HTML attributes are the same names in lowercase without separators:

| React | HTML |
| --- | --- |
| `rowGap`, `columnGap` | `rowgap`, `columngap` |
| `autoFlow`, `alignContent` | `autoflow`, `aligncontent` |
| `minWidth`, `gridColumn` | `minwidth`, `gridcolumn` |

The exceptions are `Layout`'s attributes, which use dashes (`max-width`, `sidebar-width`). The API page of each component lists both names.

### Alignment values

`Flex`, `Grid` and `Box` pass `align` and `justify` to CSS unchanged, so they take CSS values: `center`, `flex-start`, `space-between` and so on. `Row` takes short names instead (`start`, `center`, `end`, `between`, `around`, `evenly`), because a row always lays out left to right.

## Recipes

### Application shell

```tsx
<Layout mode="dashboard" sidebarWidth="260px" mobileSidebar="drawer">
  <Layout.Header><AppHeader /></Layout.Header>
  <Layout.Sidebar><Sidebar /></Layout.Sidebar>
  <Layout.Content>
    <Container size="xl">
      <Section><Outlet /></Section>
    </Container>
  </Layout.Content>
</Layout>
```

With `mobileSidebar="drawer"`, the sidebar becomes an off-canvas drawer on narrow screens. See [Layout](./interactive/layout.md) for the modes and the sidebar options.

### Dashboard cards

`cols` on a row sizes every child, so the cards need no `Col` wrappers:

```tsx live
function DashboardCards() {
  const metrics = [
    ['Revenue', '$48,200'],
    ['Orders', '1,204'],
    ['Refunds', '18'],
    ['Churn', '2.1%'],
  ];
  return (
    <ThemeProvider>
      <Row cols={{ initial: 1, sm: 2, xl: 4 }} gap="md">
        {metrics.map(([label, value]) => (
          <Box key={label} variant="surface" radius="lg" p="md">
            <Text size="sm">{label}</Text>
            <Heading level={3}>{value}</Heading>
          </Box>
        ))}
      </Row>
    </ThemeProvider>
  );
}
```

### Two-column form

```tsx live
function AddressForm() {
  return (
    <ThemeProvider>
      <Row gap="md">
        <Col md={6}><Input name="first-name" label="First name" /></Col>
        <Col md={6}><Input name="last-name" label="Last name" /></Col>
        <Col span="full"><Input name="street" label="Street address" /></Col>
        <Col md={8}><Input name="city" label="City" /></Col>
        <Col md={4}><Input name="postcode" label="Postcode" /></Col>
      </Row>
    </ThemeProvider>
  );
}
```

The fields stack on phones and pair up from `md`.

### Header with actions

```tsx
<Flex justify="space-between" align="center" wrap="wrap" gap="sm">
  <Heading level={2}>Invoices</Heading>
  <Flex gap="xs">
    <Button variant="outline">Export</Button>
    <Button>New invoice</Button>
  </Flex>
</Flex>
```

With `wrap="wrap"`, the actions move below the heading when the line runs out of room. They are never squeezed.

### Fixed side panels with Grid

```tsx
<Grid columns={{ initial: '1fr', lg: '240px minmax(0, 1fr) 300px' }} gap="lg">
  <aside aria-label="Filters">…</aside>
  <main>…</main>
  <aside aria-label="Summary">…</aside>
</Grid>
```

On phones the three regions stack in source order. From `lg` the filters and the summary keep fixed widths and the results take the rest.

Use `minmax(0, 1fr)` rather than `1fr` for a track whose content may be wide, such as a table or code. A plain `1fr` cannot shrink below its content, so it overflows.

### Centred content

```tsx
<Row justify="center">
  <Col span={12} md={8} lg={6}>
    <SignInForm />
  </Col>
</Row>
```

### Gallery

```tsx
<MasonryGrid columns={{ initial: 2, md: 3, xl: 4 }} gap="sm">
  {photos.map((photo) => <img key={photo.id} src={photo.src} alt={photo.alt} />)}
</MasonryGrid>
```

## Overriding styles

Your own CSS always wins over a layout element's defaults, because the defaults live in the element's shadow root. You can set any CSS property on the element itself:

```css
ui-row.toolbar { flex-wrap: nowrap; overflow-x: auto; }
ui-container { --ui-container-padding: 24px; }
ui-row { --ui-row-gap: 16px; }
```

Each element documents its custom properties: `--ui-container-*`, `--ui-section-*`, `--ui-row-gap` and others. Inline styles win over attributes, so `style={{ gap: 4 }}` beats `gap="lg"`.

## Server rendering

The React wrappers for `Container`, `Section`, `Row`, `Col`, `Grid`, `Flex` and `Box` use no hooks. They are exported from `@editora/ui-react/server` for React Server Components:

```tsx
// app/page.tsx (a Server Component)
import { Container, Row, Col } from '@editora/ui-react/server';
```

They render the `<ui-*>` markup on the server. The elements are defined in the browser, once a client module imports `@editora/ui-react/client` or `@editora/ui-core`. Until then the browser does not know the tags. Add the preload stylesheet so the page has its layout from the first paint, without a jump when the script loads:

```tsx
import { EditoraPreloadStyle } from '@editora/ui-react';

<head><EditoraPreloadStyle /></head>
```

```html
<link rel="stylesheet" href="https://unpkg.com/@editora/ui-core/dist/preload.css">
```

The preload styles give each element its display type: rows wrap with their gutter, and grids and flex rows take their places. Exact column spans and breakpoint values apply once the elements load.

## Accessibility

- **Layout elements add no semantics.** A `Container`, `Row` or `Grid` is not announced, and reading and Tab order follow the source. Mark regions yourself with the right elements: `<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`, or `aria-label` on a `<section>` you want as a landmark. (`Layout` provides the shell regions.)
- **Keep the source in reading order.** `order` on a `Col`, `row-reverse` on a `Flex` and grid placement only move things visually. Screen readers and the Tab key still follow the DOM, so a visual order that differs from the source confuses keyboard and screen-reader users.
- **Let content reflow.** WCAG 1.4.10 asks that a page works at 320 CSS pixels wide without horizontal scrolling. Mobile-first values (`span={12} md={6}`, `cols={{ initial: 1, md: 3 }}`) give you that. Avoid fixed widths on tracks and `nowrap` on long rows.
- **Gaps, not margins, for spacing.** Spacing done with `gap` keeps working when columns wrap or reorder, and when text is enlarged up to 200%.

## Security

Responsive values are written into each element's own stylesheet. Any value that could end a CSS declaration or the stylesheet is dropped: `;`, `{`, `}`, `<`, `>`, a backslash, a comment, or unbalanced quotes and brackets. An attribute can therefore never add markup or rules, even when its value comes from user data. Plain CSS values are unaffected, including grid templates with quotes or `[line-names]`.

## Common mistakes

| Symptom | Cause and fix |
| --- | --- |
| A responsive value never changes | The JSON is invalid (unquoted keys, trailing comma), or the key is not one of `initial`, `sm`, `md`, `lg`, `xl`. Invalid JSON is ignored as a whole. |
| A column spills out of the row | Long unbroken content (a URL, a table). Columns already have `min-width: 0`. Add `overflow-wrap: anywhere` to text, or wrap tables in a scroll container. |
| `align="center"` does nothing on `Grid` | Grid's `align` aligns items within their cells (`align-items`). To centre the whole grid, use `alignContent` or `placeContent`. |
| The gutter seems twice as wide as set | The items have their own margins. With `gap` you do not need margins on the children. |
| `Section` ignores `size="md"` | Section sizes are `small`, `medium` and `large`. |
