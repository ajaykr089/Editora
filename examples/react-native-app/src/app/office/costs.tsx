import { applyChanges, DataGrid, useDataGrid, type CellChange, type DataGridColumn } from '@editora/react-native-data-grid';
import { excelFile } from '@editora/react-native-data-grid/excel';
import { clipboard } from '@editora/react-native-data-grid/expo';
import { shareFile } from '@editora/react-native-data-grid/expo-files';
import { PlusIcon } from '@editora/react-native-icons/icons/plus';
import { ShareIcon } from '@editora/react-native-icons/icons/share';
import { IconButton, SegmentedControl, useEditoraProps, useTheme, useToast } from '@editora/react-native-ui';
import { Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardPage } from '@/KeyboardPage';
import { hours, parts, today, useHours, useParts, type HoursRow, type PartRow } from '@/data/costs';
import { useJobs, type Job } from '@/data/jobs';
import { CREW } from '@/data/people';
import type { Kept } from '@/data/storage';

const MONEY = { style: 'currency', currency: 'USD' } as const;
const atLeast = (least: number) => (value: number) => (value < least ? `At least ${least}` : undefined);
const jobColumn = (jobs: Job[]) => ({ id: 'jobId', title: 'Job', type: 'select', width: 190, options: jobs.map(({ id, title }) => ({ value: id, label: `${id} ${title}` })), editable: true, required: true }) as const;

/** What was used and worked. The charts of the office are made from these rows. */
export default function Costs() {
  const [shown, setShown] = useState<'parts' | 'hours'>('parts');
  return (
    <KeyboardPage>
      <View style={{ padding: 12, alignSelf: 'center', width: '100%', maxWidth: 480 }}>
        <SegmentedControl label="What to show" options={[{ value: 'parts', label: 'Parts' }, { value: 'hours', label: 'Hours' }]} value={shown} onChange={setShown} />
      </View>
      {shown === 'parts' ? <Parts /> : <Hours />}
    </KeyboardPage>
  );
}

function Parts() {
  const jobs = useJobs();
  const columns = useMemo<DataGridColumn<PartRow>[]>(
    () => [
      { id: 'name', title: 'Part', width: 170, pin: 'start', editable: true, required: true },
      jobColumn(jobs),
      { id: 'count', title: 'Count', type: 'number', width: 90, editable: true, required: true, validate: atLeast(0) },
      { id: 'price', title: 'Price', type: 'number', width: 110, format: MONEY, editable: true, required: true, validate: atLeast(0) },
      { id: 'cost', title: 'Cost', type: 'number', width: 120, format: MONEY, value: ({ count, price }) => count * price, total: 'sum' },
      { id: 'day', title: 'Day', type: 'date', editable: true, required: true },
    ],
    [jobs],
  );
  return <Table name="Parts" columns={columns} rows={useParts()} kept={parts} fresh={(id) => ({ id, day: today(), jobId: jobs[0].id, name: '', count: 1, price: 0 })} first="name" />;
}

function Hours() {
  const jobs = useJobs();
  const columns = useMemo<DataGridColumn<HoursRow>[]>(
    () => [
      { id: 'person', title: 'Who', type: 'select', width: 150, pin: 'start', options: CREW.map(({ id, label }) => ({ value: id, label })), editable: true, required: true },
      { id: 'day', title: 'Day', type: 'date', width: 120, editable: true, required: true },
      { id: 'hours', title: 'Hours', type: 'number', width: 100, editable: true, required: true, validate: (value) => (value < 0 || value > 24 ? '0 to 24' : undefined), total: 'sum' },
      jobColumn(jobs),
    ],
    [jobs],
  );
  return <Table name="Hours" columns={columns} rows={useHours()} kept={hours} fresh={(id) => ({ id, day: today(), person: CREW[0].id, jobId: jobs[0].id, hours: 0 })} first="hours" groupBy={['person']} />;
}

interface TableProps<Row> {
  name: string;
  columns: DataGridColumn<Row>[];
  rows: Row[];
  kept: Kept<Row[]>;
  fresh: (id: string) => Row;
  /** The cell a new row starts in. */
  first: string;
  groupBy?: string[];
}
let count = 0;
function Table<Row extends { id: string }>({ name, columns, rows, kept, fresh, first, groupBy }: TableProps<Row>) {
  const [added, setAdded] = useState<string | null>(null);
  const toast = useToast();
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const { dataGrid } = useEditoraProps();
  const add = (many: number) => {
    const rows = Array.from({ length: many }, () => fresh(`${Date.now()}-${++count}`));
    kept.set((all) => [...all, ...rows]);
    return rows;
  };
  const grid = useDataGrid({
    columns,
    rows,
    clipboard,
    defaultGroupBy: groupBy,
    onAddRows: add,
    onChange: (changes: readonly CellChange[]) => kept.set((all) => applyChanges(all, changes)),
  });
  // A new row can be anywhere when the rows are sorted or in groups.
  useEffect(() => {
    if (!added) return;
    for (let row = 0; row < grid.count; row += 1) {
      if (grid.rowAt(row)?.id !== added) continue;
      grid.cells.select({ row, column: first });
      setAdded(null);
      return;
    }
  }, [added, first, grid]);
  const share = async () => {
    try {
      await shareFile(await excelFile(grid, { name }));
    } catch (error) {
      console.warn('Excel', error);
      toast.show({ message: 'The file could not be made', tone: 'danger' });
    }
  };
  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={{ flexDirection: 'row' }}>
              <IconButton icon={PlusIcon} label="New row" variant="ghost" onPress={() => setAdded(add(1)[0].id)} />
              <IconButton icon={ShareIcon} label="Share as Excel" variant="ghost" onPress={share} />
            </View>
          ),
        }}
      />
      <DataGrid grid={grid} bottomInset={bottom} {...dataGrid} />
      <View style={{ height: bottom, backgroundColor: colors.surface }} />
    </>
  );
}
