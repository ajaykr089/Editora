---
title: React Native data grid for Expo
sidebar_label: Data grid
sidebar_position: 13
description: "Data grid for React Native and Expo: thousands of rows, pinned columns, sort, filters, groups, totals, editing like in a spreadsheet, and CSV and Excel files."
keywords: [react native data grid, react native table, expo data table, react native spreadsheet, editable grid, csv, excel]
---

# React Native data grid for Expo

**Package:** `@editora/react-native-data-grid`

A data grid for React Native and Expo: thousands of rows and dozens of columns, with a fixed header and pinned columns.

It has no other dependencies and no native code, so it runs in Expo Go.

- **Draws what is near the screen.** The number of views depends on the size of the screen, not on the data.
- **Sorts, filters, searches and adds up.** Several columns at once, a filter that fits each type, and totals of what is shown.
- **Edits like a spreadsheet.** Select cells, pull a corner, copy, paste, fill, undo. Works with Excel and Google Sheets.
- **Groups, trees and details.** Subtotals for each group, rows below rows, and a panel of your own under a row.
- **More than a plain table.** Rows as tall as their text, merged cells, colors by value, and views people save.
- **CSV and Excel files.** Share the table with its formats and totals, and read files with a list of what did not fit.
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
| Hold a title | Menu: sort by several columns, group, filter, pin, move, width, hide |
| Pull the bar at the edge of a title | Resize |
| The button beside the search | All columns: show, hide, and the menu of each. Also saved views, and opening or closing all groups |
| Tap a group or an arrow | Open or close it |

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
| `wrap` | Long texts go on in the next line, and the row gets taller. A number is the most lines |
| `span` | `(row) => 3`: the cell takes three columns |
| `mergeRows` | Cells below each other with the same text are drawn as one. `(above, below) => boolean` decides itself |
| `groupText` | `(row) => text`: what rows are put together by, such as the month of a date |
| `sortable`, `filterable`, `searchable`, `resizable`, `hideable`, `groupable` | `false` turns it off for the column |

Pinned columns leave at least 110 points for the others. On a narrow screen or in large text, those that do not fit scroll with the rest.

## Sort, filters, search and columns

Each has a value to start with, a value your app holds, and a listener:

| Start with | Hold it yourself | Listener |
|---|---|---|
| `defaultSort` | `sort` | `onSortChange` |
| `defaultFilters` | `filters` | `onFiltersChange` |
| `defaultSearch` | `search` | `onSearchChange` |
| `defaultLayout` | `layout` | `onLayoutChange` |
| `defaultGroupBy` | `groupBy` | `onGroupByChange` |
| `defaultExpanded` | `expanded` | `onExpandedChange` |
| `defaultViews` | `views` | `onViewsChange` |

All of them are plain data. To keep the columns as someone arranged them:

```tsx
<DataGrid columns={columns} rows={orders} defaultLayout={stored} onLayoutChange={(layout) => save(JSON.stringify(layout))} />
```

```ts
sort = [{ id: 'status' }, { id: 'total', descending: true }];
filters = { total: { min: 100 }, day: { min: '2026-01-01', max: '2026-01-31' }, status: { is: ['Open'] }, customer: { contains: 'ana' } };
```

Search and text filters find "Zoe" for "Zoë". Every word of a search has to be somewhere in the row. Empty values are last in both directions. Numbers and dates are searched as they are stored, not as they are shown.

## Groups

```tsx
<DataGrid columns={columns} rows={orders} defaultGroupBy={['city', 'status']} />
```

Rows with the same text in a column are together under a title with their number. Columns with a `total` show the total of the group beside it. People group by a column in its menu.

Groups are in the order of their column, and `sort` turns it around. The other sorted columns order the rows in each group. With `selection="multiple"` the title has a checkbox for the whole group.

Groups are open at first. `defaultExpanded={{ groups: false }}` starts with all of them closed.

While you scroll through a group, its title stays at the top, and a tap closes the group from there. Titles take at most 40% of the height, and scroll with the rows while a screen reader is on.

## Rows below rows

```tsx
<DataGrid columns={columns} rows={files} rowKey={(file) => file.path} parentKey={(file) => file.folder} />
```

Pass a flat list: `parentKey` gives the key of the row above, or nothing for the rows at the top. The first column has the arrows. Rows are closed at first; `defaultExpanded={{ rows: true }}` opens all, and `{ otherRows: ['src'] }` only some.

A search or a filter shows what it finds with the rows above it. Totals add up every row that was found, so leave out sums in the rows of folders, or add them up in a function of your own.

Groups and trees do not work together. For rows on your server, see [remote data](#groups-and-trees-from-your-server).

## Details

```tsx
<DataGrid columns={columns} rows={orders} renderDetail={(order) => <OrderItems order={order} />} />
```

An arrow opens the panel below the row. It is as wide as the screen and as tall as what is in it. `detailHeight` sets a fixed height, `hasDetail={(row) => boolean}` leaves the arrow out for some rows, and `detailButton={false}` for all, to open details with `grid.toggleDetail(index)`.

A detail that is scrolled far away is taken out and made anew when it comes back. Keep what people typed in it in your own state.

## Row heights and merged cells

With `wrap` rows are measured as they come near the screen. Rows above are corrected when scrolling stops, and what people read stays in its place. If you know the heights, a function is faster: `rowHeight={(row) => row.urgent ? 66 : 44}`.

`span` and `mergeRows` only change how cells look: each row keeps its values for sorting, copying and files. A merged cell ends where pinned columns begin. Do not use both on one column.

## Colors by value

```tsx
<DataGrid
  rules={[
    { column: 'status', when: { is: ['Late'] }, background: '#fde7d3' },
    { column: 'total', when: { max: 0 }, color: '#b42318', row: true },
    { column: 'items', scale: ['#ffffff', '#2f855a'] },
    { column: 'total', bar: '#93b4f5' },
  ]}
/>
```

`when` is like a filter. `row` colors the whole row. `scale` goes from the smallest value to the largest and takes two or three colors, `bar` draws a bar behind the number; `min` and `max` set their ends, which rows from a server need. The first rule that fits decides. Text on a color is black or white unless you choose a `color`. Pass other colors for dark mode.

## Saved views

```tsx
<DataGrid columns={columns} rows={orders} defaultViews={stored} onViewsChange={(views) => save(JSON.stringify(views))} />
```

A view keeps sorting, filters, search, columns and groups under a name. People choose, save and remove them in the list of columns. In code there are `grid.view`, `grid.setView(view)`, `grid.saveView(name)` and `grid.removeView(name)`.

## Selecting rows

```tsx
<DataGrid columns={columns} rows={orders} selection="multiple" selected={ids} onSelectedChange={setIds} />
```

`'multiple'` adds checkboxes, `'single'` selects the pressed row. Rows are remembered by `id`, or by `rowKey={(row) => …}`. `onRowPress` and `onRowLongPress` get the row and its place. In a tree, the checkbox of a row is for that row, not for those below it.

To select rows that are still on your server, see [selecting rows on your server](#selecting-rows-on-your-server).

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

After an edit the row stays where it is, also in its group, even if the grid is sorted by that column, until someone sorts or filters again.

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

## CSV and Excel files

```tsx
import { excelFile, readExcel, rowsFrom } from '@editora/react-native-data-grid/excel';
import { csvFile, readCsv } from '@editora/react-native-data-grid/csv';
import { pickFile, saveFile, shareFile } from '@editora/react-native-data-grid/expo-files';
```

`/expo-files` needs `npx expo install expo-file-system expo-sharing`. The other two need nothing: a file is `{ name, mimeType, data }`, and `data` is a `Uint8Array` for your own upload. Apps that do not import them do not get larger.

### Make a file

```tsx
const grid = useDataGrid({ columns, rows: orders });

await shareFile(await excelFile(grid, { name: 'Orders' })); // the share sheet
await saveFile(await csvFile(grid, { name: 'Orders' })); // people choose a folder
```

The file has what the grid shows: the visible columns, and the rows that pass the filters in their order, also those in closed groups. Without a grid, pass `{ columns, rows }`. Leave a column out with `exportable: false`.

An Excel file has real numbers and dates with the formats of the columns, their widths, and arrows to sort and filter. The titles and the columns pinned at the start stay in view. Totals are formulas that follow when someone filters the file.

Groups have their titles and totals in an Excel file, and like the rows of a tree they can be closed with the signs at the side. The colors of `rules` are there too. A CSV file has plain rows.

| | |
|---|---|
| `name` | Of the file, without its ending |
| `rows` | `'shown'`, `'selected'`, or a list. Rows from your server have to be there, or be loaded with `load` |
| `load`, `loadSize` | [Rows from your server](#rows-from-your-server-and-details) that are not there yet |
| `details` | One line for each [item of a row](#rows-from-your-server-and-details) |
| `columns` | `'visible'` or `'all'` |
| `totals` | A row with the totals. On by default in Excel, off in CSV. The `totals` you gave the grid are for all rows, so a file with only some of them leaves these out |
| `groups`, `colors` | Excel: `false` leaves out the titles of groups and the signs at the side, or the colors |
| `merged` | Excel: `true` also makes merged cells one in the file. Excel cannot sort such a sheet |
| `sheet`, `filter`, `rightToLeft`, `formats` | Excel: name of the sheet, arrows in the titles (off with groups, trees and merged cells, which sorting would mix up), a sheet that begins at the right (`I18nManager.isRTL`), and Excel's own formats by column, such as `{ total: '#,##0.00' }` |
| `header`, `delimiter`, `decimal`, `local` | CSV: `'titles'`, `'ids'` or `false`, and the signs. `local` takes semicolons and decimal commas where people write 1,5 |
| `escapeFormulas` | CSV: a text such as `=1+1` gets a `'` in front, so that a spreadsheet does not run it. On by default |
| `onProgress`, `signal` | From 0 to 1, and an `AbortController` to stop |

Files are made in short pieces, so the app still answers to touches. `shareFile` leaves the file in the app's cache, because other apps read it later; call `clearSharedFiles()` when your app starts.

#### Rows from your server, and details

```tsx
await excelFile(grid, {
  load: ({ first, end }) => api.orders({ first, end, sort, filters }),
  details: { sheet: 'Items', by: ['number'], columns: itemColumns, rows: (order) => order.items },
});
```

`load` gets the rows from `first` to the one before `end`, as `getRow` counts them, 500 at once (`loadSize`). In a tree it also gets the `parent` they are below. A file that lacks rows is never made: it is an error with the code `not-loaded`. `toCsv` has neither option, because it does not wait.

`details` gives each item of a row its own line, with the columns in `by` in front of it, so that the lines can be sorted, filtered and summed. In Excel they are a second sheet, and the totals of the first one stay as they are. A CSV file has them in place of the rows. `rows` may return a promise. What `renderDetail` draws cannot be written, because it can be anything.

### Read a file

```tsx
const file = await pickFile();
if (!file) return;

const sheet = file.kind === 'excel' ? await readExcel(file.data) : await readCsv(file.data);
const { rows, problems, missing, unknown } = await rowsFrom(sheet, columns, {
  newRow: () => ({ id: newId() }),
  titles: { customer: ['Client', 'Kunde'] },
});
```

`rowsFrom` finds the line with the titles, and the columns by title or id in any order. `titles` has other names for them. Values are read by the type of the column and go through `parse` and `validate`.

- `problems` has every value that did not fit, with `line`, `columnId`, `text` and `reason`. Its cell stays empty.
- `missing` has the columns that the file does not have, `unknown` the titles that no column has.
- `sheet.leftOut` says what was in an Excel file and was not taken over: `formulas` (their last results are there), `totals`, `errors`, `merged`, `pictures`, `comments`, `links`, `rules`, `sheets` and `macros`.

Show them before you replace anything. Nothing is written to the grid by itself.

CSV files may have commas, semicolons or tabs, and be in UTF-8, UTF-16 or Windows-1252. Whether `1.234` is a thousand and `3/2/2026` is in March is taken from the rest of the column; when that does not tell, from the `locale`.

`GridFileError` has a `code` for your message: `not-excel`, `old-or-locked` (`.xls`, or a password), `damaged`, `too-large`, `no-sheet`, `not-loaded` or `cancelled`. Files over 50 MB are refused; change it with `maxSize`.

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
- Sorting, filters, search and groups are only offered when there is a listener for them.

### Selecting rows on your server

With `selected`, people can only select rows that are loaded. Listen to `onServerSelectionChange` instead, and the checkboxes in the titles select all rows, or a whole group. Nobody has a list of those, so you get a rule for your server:

```tsx
<DataGrid columns={columns} rowCount={60000} getRow={getRow} selection="multiple" onServerSelectionChange={setSelection} />
```

```ts
// All but one group, and in that group one row, and without two others:
{ all: true, groups: [{ path: ['Lagos'], selected: false }], rows: ['k18'], except: ['k3', 'k77'] }
```

A row in `rows` is selected and one in `except` is not. For the others, the longest path in `groups` they belong to decides, and without one `all` does. `all` means all rows your filters find, so send your filters along.

- When filters, search or groups change, what was selected as a whole is not selected any more. Rows selected one by one stay.
- `grid.selectedCount` is the number of them, and `grid.isSelected(index)` tells it for a row. In a tree nobody can count all rows, and the number is `undefined`.
- `serverSelection` holds the state yourself, `defaultServerSelection` is the start.

### Groups and trees from your server

For groups, `rowGroups` says how many rows each one has, in their order. The rows of your server have to be in the same order, and `getRow` counts them without the titles. `rowCount` is not needed:

```tsx
<DataGrid
  columns={columns}
  getRow={getRow}
  groupBy={groupBy}
  onGroupByChange={setGroupBy}
  rowGroups={[
    { path: ['Haifa'], count: 3000, totals: { total: 81250 } },
    { path: ['Lagos'], count: 2000, totals: { total: 40310.5 } },
  ]}
  onDraw={({ load }) => load?.forEach(({ first, end }) => loadPages(first, end))}
/>
```

With two columns in `groupBy`, the paths have two texts, such as `['Haifa', 'Paid']`. Outer groups are counted by themselves; list them only to give their `totals`.

For a tree, `getRow` has the rows at the top, `childCount` says how many are right below a row, and `getChild` gives one of them, or `undefined` while it is not there:

```tsx
<DataGrid
  columns={columns}
  rowCount={folders}
  getRow={getRow}
  childCount={(file) => file.files}
  getChild={(parent, index) => children.get(parent.id)?.[index]}
  onDraw={({ load }) => load?.forEach(({ parent, first, end }) => loadFiles(parent?.id, first, end))}
/>
```

`load` has the rows to ask for, as your server counts them. `rows` counts what is on the screen, so it is another number once a group is closed or a row is opened. `getChild` is a new function when rows came in, like `getRow`.

## Your own toolbar

`useDataGrid` has the state and the actions without the look:

```tsx
const grid = useDataGrid({ columns, rows: orders });

<Button title={`Paid (${grid.count})`} onPress={() => grid.setFilter('status', { is: ['Paid'] })} />
<DataGrid grid={grid} toolbar={false} />
```

`grid.cells` has the selection and all actions on it: `select`, `move`, `edit`, `copy`, `paste`, `clear`, `fill`, `undo`, `redo`, and `active` and `range` to read.

It also has `toggleSort`, `setSearch`, `clearFilters`, `setHidden`, `setPin`, `setWidth`, `moveColumn`, `toggleRow`, `selectAll`, `rowAt` and `totalText`; and for groups, trees and details `setGroupBy`, `groups`, `toggleGroup`, `toggleBranch`, `toggleDetail` and `expandAll`. An index counts the rows that can be seen: not titles, and not rows in closed groups.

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
| `rowHeight`, `headerHeight` | 44 at the normal text size; both grow with the text. `rowHeight` can be a function |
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

- Totals only know the rows in the app. For those on your server, pass `totals`.
- A CSV file is one table: the rows, or their details.
- At most 200,000 cells can be copied, pasted or cleared at once.
- Excel files are read as values: no formulas, colors, pictures or merged cells. `.xls`, `.ods` and files with a password cannot be read.
- In an Excel file a text ends after 32,767 characters and dates before 1900 are texts: Excel has no others. A column with a `format` function is written as the text it shows.
- With remote data, a range can be changed when all its rows are loaded.
- Dates in filters are typed as `2026-03-31`, or chosen from ranges such as the last 7 days.
