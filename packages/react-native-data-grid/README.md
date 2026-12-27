# @editora/react-native-data-grid

A data grid for React Native and Expo: thousands of rows and dozens of columns, with a fixed header and pinned columns.

It has no other dependencies and no native code, so it runs in Expo Go.

- **Draws what is near the screen.** The number of views depends on the size of the screen, not on the data.
- **Sorts, filters, searches and adds up.** Several columns at once, a filter that fits each type, and totals of what is shown.
- **Edits like a spreadsheet.** Select cells, pull a corner, copy, paste, fill, undo. Works with Excel and Google Sheets.
- **Columns people arrange themselves.** Resize, move, hide and pin. You get plain data to store.
- **Large and remote data.** Rows can come from your server while people scroll.
- **For everyone.** Screen readers hear column, value and row. Large text, dark mode, right-to-left, and colors that can be read for any brand.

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

The grid fills its parent, so the parent needs a height, such as `flex: 1`. Apps now draw behind the buttons at the bottom of Android phones: at the bottom of a screen, give the parent `paddingBottom: useSafeAreaInsets().bottom`, or they cover the totals. Do not put it in a `ScrollView` without one.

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

## Editing

```tsx
import { applyChanges, DataGrid } from '@editora/react-native-data-grid';
import { clipboard } from '@editora/react-native-data-grid/expo';

const columns: DataGridColumn<Item>[] = [
  { id: 'name', title: 'Item', editable: true, required: true },
  { id: 'stock', title: 'Stock', type: 'number', editable: true, validate: (value) => value < 0 && 'Stock cannot be below 0' },
  { id: 'kind', title: 'Kind', type: 'select', options: ['Tools', 'Paint'], editable: (item) => !item.locked },
];

<DataGrid
  columns={columns}
  rows={items}
  clipboard={clipboard}
  onChange={async (changes) => {
    await save(changes);
    setItems((items) => applyChanges(items, changes));
  }}
/>
```

`onChange` gets a list of `{ rowKey, columnId, before, after }` and what led to it: `'edit'`, `'paste'`, `'cut'`, `'clear'`, `'fill'`, `'undo'` or `'redo'`. One paste is one call, and one step to undo.

Return a promise while you save. The new values show at once. When the promise fails they go back, and the message of the error shows with a button to try again.

Rows need an `id`, a `key`, or `rowKey`. Without one, a change names the place of the row.

| | |
|---|---|
| Tap a cell | Select it |
| Tap it again | Open it: a field, a list of choices or a calendar. Yes and no changes at once |
| The return key | Save, and open the cell below |
| Pull a corner | Select more. At an edge of the grid it scrolls on |
| Hold a cell, or tap a selection | Menu: edit, copy, cut, paste, clear, fill, whole row, whole column |
| The arrows beside the search | Undo and redo, up to 100 steps |

`onRowLongPress` takes the place of holding a cell. The menu then opens with a tap on what is selected.

For each column:

| | |
|---|---|
| `editable` | `true`, or `(row) => boolean` |
| `required` | The cell cannot be empty |
| `validate` | `(value, row) => message`, or nothing when it is fine |
| `parse` | `(text, row) => value`, for a reading of your own. `undefined` refuses the text |
| `setValue` | `(row, value) => row`. Needed when the column has `value` |
| `input` | Properties of the `TextInput`, such as `keyboardType` |

An empty cell is `null`, and an empty text where there was text. A new date is stored like the others in the column: a `Date`, milliseconds or text.

After an edit the row stays where it is, even if the grid is sorted by that column, until someone sorts or filters again.

### Copy and paste

`clipboard` from `/expo` needs `npx expo install expo-clipboard`. Or pass your own `{ read, write }`. Without one, copies stay inside the app.

Cells are copied as text with tabs, as spreadsheets do. When pasting, numbers are read in the style of the `locale`, with currency signs, percent and `(12)` for -12. Dates such as `3/2/2026` are read in the order of the `locale`. One value fills the whole selection.

Cells that cannot take what is pasted stay as they were, and the grid says how many. For a paste past the last row, add rows:

```tsx
<DataGrid
  onAddRows={(count) => {
    const fresh = Array.from({ length: count }, () => ({ id: newId() }));
    setItems((items) => [...items, ...fresh]);
    return fresh;
  }}
/>
```

Undo empties these rows again and does not remove them.

`cellSelection` lets people select and copy cells in a grid that cannot be edited.

### Keyboards with keys

For tablets with a keyboard, set `hardwareKeys`. Then arrows move, Shift with arrows selects more, typing replaces, Enter opens, and Delete clears. Pasting with the keyboard works too. On iOS Tab goes to the next cell, on Android it leaves the grid. React Native does not tell an app about other shortcuts, so copying and undo are in the menu and the toolbar.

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

`grid.cells` has the selection and all actions on it: `select`, `move`, `edit`, `copy`, `paste`, `clear`, `fill`, `undo`, `redo`, and `active` and `range` to read.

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
| `bottomInset` | Space under the menus: `useSafeAreaInsets().bottom`. Without it 28 on iOS and 48 on Android, which is room for the three buttons |
| `renderEmpty` | Instead of "No rows" |

## Screen readers

While VoiceOver or TalkBack is on, each cell says its column, value and row, and columns are not pinned: a screen reader reads one part of the screen after the other, and would read pinned columns apart from their rows. The menu of a column is an action of its title. Activating a cell opens it, and its menu is another action.

## Speed

Rows that come in during a fast fling get the columns on the screen first and the others when it is over. When the phone cannot keep up, the lines of the rows are seen before their text.

Measured in one recording of an Android phone, 10,000 rows, flings by hand: with 50 columns, areas stayed empty for 67 ms (median) and 550 ms at most. A plain `FlatList` with 6 texts in a row took 215 ms and 2.8 s. The app for this test is in [`example`](https://github.com/ajaykr089/Editora/tree/main/packages/react-native-data-grid/example).

`renderCell` costs more than text. Use `cellStyle` where a color is enough.

## Limits

- All rows have the same height, and a cell shows one line.
- `selectAll` and totals only know the rows in the app, not those on your server.
- At most 200,000 cells can be copied, pasted or cleared at once.
- With remote data, a range can be changed when all its rows are loaded.
- Dates in filters are typed as `2026-03-31`, or chosen from ranges such as the last 7 days.

## License

MIT
