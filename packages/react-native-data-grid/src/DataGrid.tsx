import { forwardRef, useCallback, useMemo, useState, type ReactElement, type Ref } from 'react';
import { Platform, useColorScheme, View } from 'react-native';
import { Table, type DataGridHandle, type TableProps } from './grid';
import { CellSheet } from './cellSheet';
import { Menu, Toolbar, type Page } from './menu';
import { createLook, type DataGridTheme } from './theme';
import { useDataGrid, type DataGridOptions, type DataGridState } from './useDataGrid';

interface LookProps {
  /** Default: `system`. */
  mode?: 'light' | 'dark' | 'system';
  theme?: DataGridTheme;
  /** Search field and button for the columns. Default `true`. */
  toolbar?: boolean;
  /** Holding a title opens sorting, filter and place of the column. `false` turns off this menu and its button. */
  columnMenu?: boolean;
  /** Free space under the menus for the home indicator or the buttons of the phone: `useSafeAreaInsets().bottom`. Default 28 on iOS, 48 on Android. */
  bottomInset?: number;
  style?: unknown;
}

type GridProps<Row> = LookProps & TableProps<Row>;
export type DataGridProps<Row> =
  | (GridProps<Row> & DataGridOptions<Row> & { grid?: undefined })
  /** A grid whose state you made with `useDataGrid`. */
  | (GridProps<Row> & { grid: DataGridState<Row> });

/** Keeps a theme written in the JSX from drawing everything again. */
function useLook(mode: LookProps['mode'], theme: DataGridTheme | undefined) {
  const scheme = useColorScheme();
  const dark = mode === 'dark' || (mode !== 'light' && scheme === 'dark');
  const text = JSON.stringify(theme ?? null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => createLook(dark, theme ?? undefined), [dark, text]);
}

function Whole<Row>({ grid, mode, theme, toolbar = true, columnMenu = true, bottomInset = Platform.OS === 'ios' ? 28 : 48, style, handle, ...table }: GridProps<Row> & { grid: DataGridState<Row>; handle: Ref<DataGridHandle> }) {
  const look = useLook(mode, theme);
  const [page, setPage] = useState<Page>(null);
  const [cellMenu, setCellMenu] = useState(false);
  const openCells = useCallback(() => setCellMenu(true), []);
  const openMenu = useCallback((id = '') => setPage({ id, back: false }), []);
  return (
    <View style={[{ flex: 1, backgroundColor: look.colors.background }, style]}>
      {toolbar && <Toolbar grid={grid} look={look} menu={columnMenu} openMenu={openMenu} testID={table.testID} />}
      <Table {...table} grid={grid} look={look} menu={columnMenu} openMenu={openMenu} openCells={openCells} handle={handle} />
      <Menu grid={grid} look={look} page={page} setPage={setPage} bottomInset={bottomInset} testID={table.testID} />
      {grid.cells.on && <CellSheet grid={grid} look={look} menu={cellMenu} setMenu={setCellMenu} bottomInset={bottomInset} testID={table.testID} />}
    </View>
  );
}

function Own<Row>(props: GridProps<Row> & DataGridOptions<Row> & { handle: Ref<DataGridHandle> }) {
  const grid = useDataGrid<Row>(props);
  return <Whole {...props} grid={grid} />;
}

export const DataGrid = forwardRef(function DataGrid(props: DataGridProps<any>, ref: Ref<DataGridHandle>) {
  return props.grid ? <Whole {...props} handle={ref} /> : <Own {...props} handle={ref} />;
}) as <Row>(props: DataGridProps<Row> & { ref?: Ref<DataGridHandle> }) => ReactElement | null;
