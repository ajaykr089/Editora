# @editora/react-native-data-grid

A data grid for React Native and Expo: thousands of rows and dozens of columns, with a fixed header and pinned columns.

It has no other dependencies and no native code, so it runs in Expo Go.

- **Draws what is near the screen.** The number of views depends on the size of the screen, not on the data.
- **Sorts, filters, searches and adds up.** Several columns at once, a filter that fits each type, and totals of what is shown.
- **Columns people arrange themselves.** Resize, move, hide and pin. You get plain data to store.
- **Large and remote data.** Rows can come from your server while people scroll.
- **For everyone.** Screen readers hear column, value and row. Large text, dark mode, right-to-left, and colors that can be read for any brand.

This version shows data. Editing cells, ranges, and copy and paste with spreadsheets are planned.

## Install

```bash
npm install @editora/react-native-data-grid
```

It needs React Native 0.76 or later and React 18 or later.

## Start

```tsx
import { DataGrid, type DataGridColumn } from '@editora/react-native-data-grid';

interface Order {
  id: number;
  customer: string;
  total: number;
  day: string;
  status: string;
}

const columns: DataGridColumn<Order>[] = [
  { id: 'customer', title: 'Customer', width: 160, pin: 'start' },
  { id: 'total', title: 'Total', type: 'number', format: { currency: 'EUR' }, total: 'sum' },
  { id: 'day', title: 'Ordered', type: 'date' },
  { id: 'status', title: 'Status', type: 'select', options: ['Open', 'Paid', 'Late'] },
];

export function Orders({ orders }: { orders: Order[] }) {
  return <DataGrid columns={columns} rows={orders} onRowPress={(order) => open(order.id)} />;
}
```

The grid fills its parent, so the parent needs a height, such as `flex: 1`. Do not put it in a `ScrollView` without one.

Keep `columns` outside the component, or in `useMemo`. Functions written in the JSX are new at every drawing, and each time every cell is drawn again.

## What people can do

| | |
|---|---|
| Tap a title | Sort ascending, then descending, then not at all |
| Hold a title | Menu: sort by several columns, filter, pin, move, width, hide |
| Pull the bar at the edge of a title | Resize |
| The button beside the search | All columns: show, hide, and the menu of each |

`toolbar={false}` leaves out the search and the button, `columnMenu={false}` the menus.

## Columns

| | |
|---|---|
| `id` | Also the name of the property, if there is no `value` |
| `title`, `width`, `minWidth`, `maxWidth` | `width` is 140 without one. Columns grow to fill a wide screen until someone resizes them |
| `pin` | `'start'` or `'end'`: the side where a line starts or ends, so right-to-left needs nothing more |
| `type` | `'text'`, `'number'`, `'date'`, `'boolean'` or `'select'`: how values are shown, sorted and filtered |
| `value` | `(row) => value`, for values that are not a property. Dates are a `Date`, an ISO text or milliseconds |
| `format` | Options of `Intl.NumberFormat` or `Intl.DateTimeFormat`, or `(value, row) => text` |
| `options` | The choices of a `select`: texts, or `{ value, label }`. They sort in this order |
| `align` | `'start'`, `'center'` or `'end'`. Numbers are at the end without it |
| `total` | `'sum'`, `'average'`, `'min'`, `'max'`, `'count'`, or `(rows) => text` |
| `cellStyle` | `(row) => style`, such as a color for negative numbers |
| `renderCell` | `(row, index) => element`, for cells of your own. Set `interactive` when there are buttons in them |
| `compare` | `(a, b) => number`, for an order of your own |
| `sortable`, `filterable`, `searchable`, `resizable`, `hideable` | `false` turns it off for the column |

Pinned columns leave at least 110 points for the others. On a narrow screen or in large text, those that do not fit scroll with the rest.

## Sort, filters, search and columns

Each has a value to start with, a value your app holds, and a listener:

| Start with | Hold it yourself | Listener |
|---|---|---|
| `defaultSort` | `sort` | `onSortChange` |
| `defaultFilters` | `filters` | `onFiltersChange` |
| `defaultSearch` | `search` | `onSearchChange` |
| `defaultLayout` | `layout` | `onLayoutChange` |

All of them are plain data. To keep the columns as someone arranged them:

```tsx
<DataGrid columns={columns} rows={orders} defaultLayout={stored} onLayoutChange={(layout) => save(JSON.stringify(layout))} />
```

```ts
sort = [{ id: 'status' }, { id: 'total', descending: true }];
filters = { total: { min: 100 }, day: { min: '2026-01-01', max: '2026-01-31' }, status: { is: ['Open'] }, customer: { contains: 'ana' } };
```

Search and text filters find "Zoe" for "Zoë". Every word of a search has to be somewhere in the row. Empty values are last in both directions. Numbers and dates are searched as they are stored, not as they are shown.

## Selecting rows

```tsx
<DataGrid columns={columns} rows={orders} selection="multiple" selected={ids} onSelectedChange={setIds} />
```

`'multiple'` adds checkboxes, `'single'` selects the pressed row. Rows are remembered by `id`, or by `rowKey={(row) => …}`. `onRowPress` and `onRowLongPress` get the row and its place.

## States

```tsx
<DataGrid
  columns={columns}
  rows={orders}
  loading={first}
  error={error}
  onRetry={load}
  onRefresh={reload}
  onEndReached={hasMore ? loadMore : undefined}
/>
```

`loading` and `error` show while there are no rows. When `onRefresh` or `onEndReached` return a promise, the grid shows that something is on its way, and a button to try again when loading more fails. Leave `onEndReached` out when there are no more rows.

## Remote data

With `rowCount` and `getRow` in place of `rows`, your server sorts, filters and searches. Rows that are not there yet are gray bars. `onDraw` says which rows are needed:

```tsx
const getRow = useCallback((index: number) => pages.get(Math.floor(index / 100))?.[index % 100], [pages]);

<DataGrid
  columns={columns}
  rowCount={100000}
  getRow={getRow}
  onDraw={({ rows }) => loadPages(rows.first, rows.end)}
  sort={sort}
  onSortChange={setSort}
  totals={{ total: 4512345.5 }}
/>
```

- `getRow` has to be a new function when rows came in, and the same one otherwise.
- A fast fling passes many pages. Wait about 100 ms before you load.
- Sorting, filters and search are only offered when there is a listener for them.

## Your own toolbar

`useDataGrid` has the state and the actions without the look:

```tsx
const grid = useDataGrid({ columns, rows: orders });

<Button title={`Paid (${grid.count})`} onPress={() => grid.setFilter('status', { is: ['Paid'] })} />
<DataGrid grid={grid} toolbar={false} />
```

It also has `toggleSort`, `setSearch`, `clearFilters`, `setHidden`, `setPin`, `setWidth`, `moveColumn`, `toggleRow`, `selectAll`, `rowAt` and `totalText`.

## Moving to a row

```tsx
const ref = useRef<DataGridHandle>(null);
ref.current?.scrollToRow(500);
ref.current?.scrollToColumn('status');
ref.current?.openColumns();
```

A jump over more than three screens is not animated: the rows between would be drawn only to be thrown away.

## Look and words

```tsx
<DataGrid mode="system" theme={{ colors: { primary: '#7c3aed' }, radius: 12, fontFamily: 'Inter' }} striped labels={{ search: 'Suchen' }} locale="de-DE" />
```

| | |
|---|---|
| `mode` | `'light'`, `'dark'` or `'system'` |
| `theme` | `colors`, `radius`, `fontSize`, `fontFamily`, `boldFontFamily`. Colors that could not be read are changed until they can |
| `rowHeight`, `headerHeight` | 44 at the normal text size; both grow with the text |
| `labels` | Every word the grid shows or a screen reader says |
| `bottomInset` | Space under the menu: `useSafeAreaInsets().bottom` |
| `renderEmpty` | Instead of "No rows" |

## Screen readers

While VoiceOver or TalkBack is on, each cell says its column, value and row, and columns are not pinned: a screen reader reads one part of the screen after the other, and would read pinned columns apart from their rows. The menu of a column is an action of its title.

## Speed

Rows that come in during a fast fling get the columns on the screen first and the others when it is over. When the phone cannot keep up, the lines of the rows are seen before their text.

Measured in one recording of an Android phone, 10,000 rows, flings by hand: with 50 columns, areas stayed empty for 67 ms (median) and 550 ms at most. A plain `FlatList` with 6 texts in a row took 215 ms and 2.8 s. The app for this test is in [`example`](https://github.com/ajaykr089/Editora/tree/main/packages/react-native-data-grid/example).

`renderCell` costs more than text. Use `cellStyle` where a color is enough.

## Limits

- All rows have the same height, and a cell shows one line.
- `selectAll` and totals only know the rows in the app, not those on your server.
- Dates in filters are typed as `2026-03-31`, or chosen from ranges such as the last 7 days.

## License

MIT
