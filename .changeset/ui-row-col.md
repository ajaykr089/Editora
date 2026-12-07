---
"@editora/ui-core": minor
"@editora/ui-react": minor
"@editora/cli": patch
---

New `ui-row` and `ui-col` layout elements, and `Row` and `Col` in React: a 12-column grid (any count with `columns`) in the style of Bootstrap's rows and columns.

- `span` takes a column count, `fill` (share the row equally, the default), `auto` (content width) or `full`. `sm`, `md`, `lg` and `xl` set the span from 640, 768, 1024 and 1280px up. A column with only those stacks full width on smaller screens.
- `offset`, `order` and `align` place a single column. On the row, `cols` sizes every child that has no span (card grids), `gap`, `rowgap` and `columngap` set the gutter, and `align`, `justify` and `nowrap` control alignment and wrapping.
- Every attribute also takes a per-breakpoint JSON object, such as `span='{"initial":12,"md":6}'` (a plain object in React).
- Values that are not plain CSS are ignored, so attribute text can never reach the element's stylesheet as markup.

Importing `@editora/ui-core/row` also registers `ui-col`. `Row` and `Col` are hook-free and also exported from `@editora/ui-react/server`.

`npx @editora/cli add row` and `add col` install them.
