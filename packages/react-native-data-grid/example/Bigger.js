// Groups with subtotals, a tree, details, long texts and merged cells.
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { applyChanges, DataGrid, useDataGrid } from '@editora/react-native-data-grid';

const people = ['Ana Silva', 'Ben Okoro', 'Chen Wei', 'Dana Levy', 'Émile Berg', 'Fatima Noor', 'Goran Ilić', 'Hana Sato'];
const cities = ['Lisbon', 'Lagos', 'Taipei', 'Haifa', ''];
const states = ['Open', 'Paid', 'Late', 'Refunded'];
const orders = Array.from({ length: 5000 }, (_, id) => ({ id, customer: people[(id * 5 + (id >> 3)) % 8], city: cities[(id * 3 + (id >> 4)) % 5], state: states[(id * 7 + (id >> 2)) % 4], total: ((id * 7919) % 90000) / 100, items: (id * 13) % 40, day: new Date(Date.UTC(2026, 0, 1 + ((id * 37) % 360))).toISOString().slice(0, 10) }));
const columns = [
  { id: 'customer', title: 'Customer', width: 130, pin: 'start', editable: true, total: (rows) => `${rows.length} orders` },
  { id: 'total', title: 'Total', type: 'number', width: 130, format: { currency: 'EUR' }, total: 'sum', editable: true },
  { id: 'items', title: 'Items', type: 'number', width: 100, total: 'average' },
  { id: 'state', title: 'Status', type: 'select', options: states, width: 120, editable: true },
  { id: 'city', title: 'City', width: 110, editable: true },
  { id: 'day', title: 'Ordered', type: 'date', width: 130, groupText: (row) => row.day.slice(0, 7) },
];
const rulesIn = (dark) => [
  { column: 'total', bar: dark ? '#5b82d6' : '#93b4f5' },
  { column: 'state', when: { is: ['Late'] }, background: dark ? '#5a3410' : '#fde7d3', color: dark ? '#ffd9b0' : '#8a3b00', bold: true },
  { column: 'state', when: { is: ['Paid'] }, background: dark ? '#14462a' : '#d9f2e0', color: dark ? '#b6f2c9' : '#0f5c2b' },
  { column: 'items', scale: dark ? ['#111827', '#8a2f2f'] : ['#ffffff', '#f5b7b1'], min: 0, max: 40 },
];
const rules = { light: rulesIn(false), dark: rulesIn(true) };
const views = [
  { name: 'By city', groupBy: ['city'], sort: [], filters: {}, search: '', layout: {} },
  { name: 'City and status', groupBy: ['city', 'state'], sort: [{ id: 'total', descending: true }], filters: {}, search: '', layout: {} },
  { name: 'Late ones', groupBy: [], sort: [], filters: { state: { is: ['Late'] } }, search: '', layout: { hidden: ['items'] } },
];

export function Groups({ mode }) {
  const [rows, setRows] = useState(orders);
  const grid = useDataGrid({ columns, rows, rules: rules[mode], defaultViews: views, defaultGroupBy: ['city'], selection: 'multiple', onChange: (changes) => setRows((all) => applyChanges(all, changes, { columns })) });
  return <DataGrid testID="groups" grid={grid} mode={mode} bottomInset={useSafeAreaInsets().bottom} />;
}

const words = ['src', 'docs', 'icons', 'tests', 'build', 'notes', 'photos'];
const files = [];
for (let one = 0; one < 40; one++) {
  files.push({ id: `${one}`, up: null, name: `Project ${one + 1}`, size: null });
  for (let two = 0; two < 6; two++) {
    files.push({ id: `${one}.${two}`, up: `${one}`, name: words[(one + two) % 7], size: null });
    for (let three = 0; three < 5; three++) files.push({ id: `${one}.${two}.${three}`, up: `${one}.${two}`, name: `${words[(one + three) % 7]}-${three}.txt`, size: ((one * 97 + two * 31 + three * 7) % 900) + 1 });
  }
}
const treeColumns = [
  { id: 'name', title: 'Name', width: 210, pin: 'start' },
  { id: 'size', title: 'Size', type: 'number', width: 100, format: { maximumFractionDigits: 0 }, total: 'sum' },
  { id: 'id', title: 'Number', width: 110 },
];
export const Tree = ({ mode }) => <DataGrid testID="tree" mode={mode} columns={treeColumns} rows={files} rowKey={(row) => row.id} parentKey={(row) => row.up} defaultExpanded={{ otherRows: ['0', '0.1'] }} selection="multiple" bottomInset={useSafeAreaInsets().bottom} />;

function More({ row, mode }) {
  const [count, setCount] = useState(row.items);
  const color = mode === 'dark' ? '#ecf3ff' : '#1b2430';
  return (
    <View style={styles.more}>
      <Text style={{ color, fontWeight: '700' }}>{row.customer}, {row.city || 'no city'}</Text>
      {Array.from({ length: 1 + (row.id % 3) }, (_, line) => <Text key={line} style={{ color }}>Item {line + 1}: {(row.total / (line + 2)).toFixed(2)} EUR</Text>)}
      <Pressable accessibilityRole="button" accessibilityLabel="One more" onPress={() => setCount(count + 1)} style={styles.button}><Text style={styles.label}>Items: {count}. One more</Text></Pressable>
    </View>
  );
}
export const Details = ({ mode }) => <DataGrid testID="details" mode={mode} columns={columns.map((column) => ({ ...column, editable: false }))} rows={orders} rowKey={(row) => row.id} renderDetail={(row) => <More row={row} mode={mode} />} hasDetail={(row) => row.id % 5 !== 4} striped bottomInset={useSafeAreaInsets().bottom} />;

const sentence = 'The parcel came back because nobody was at home, and the neighbours could not take it. Please ring twice next time or call before you come.';
const notes = Array.from({ length: 2000 }, (_, id) => ({ id, name: people[id % 8], note: id % 3 === 0 ? 'Fine' : sentence.slice(0, 20 + ((id * 53) % 118)), day: orders[id].day }));
const noteColumns = [
  { id: 'id', title: 'No.', type: 'number', width: 70, pin: 'start' },
  { id: 'note', title: 'Note', width: 210, wrap: true, editable: true },
  { id: 'name', title: 'Customer', width: 130 },
  { id: 'day', title: 'Ordered', type: 'date', width: 130 },
];
export function Long({ mode }) {
  const [rows, setRows] = useState(notes);
  return <DataGrid testID="long" mode={mode} columns={noteColumns} rows={rows} rowKey={(row) => row.id} onChange={(changes) => setRows((all) => applyChanges(all, changes, { columns: noteColumns }))} bottomInset={useSafeAreaInsets().bottom} />;
}

const hours = Array.from({ length: 200 }, (_, id) => ({ id, day: `Day ${1 + Math.floor(id / 6)}`, hour: `${8 + (id % 6) * 2}:00`, one: ['Maths', 'Music', 'Lunch, for everybody', 'Art', 'Sport', 'Reading'][id % 6], two: ['Physics', 'Music', '', 'Art', 'Chess', 'Drama'][id % 6], three: ['Latin', 'History', '', 'Biology', 'Sport', 'Drama'][id % 6] }));
export function Merged({ mode }) {
  const list = useMemo(() => [
    { id: 'day', title: 'Day', width: 90, pin: 'start', mergeRows: true },
    { id: 'hour', title: 'Hour', width: 80 },
    { id: 'one', title: 'Room 1', width: 120, span: (row) => (row.two ? 1 : 3) },
    { id: 'two', title: 'Room 2', width: 120 },
    { id: 'three', title: 'Room 3', width: 120 },
  ], []);
  return <DataGrid testID="merged" mode={mode} columns={list} rows={hours} rowKey={(row) => row.id} cellSelection rules={[{ column: 'one', when: { contains: 'lunch' }, background: '#fff3c4', color: '#5c4300', bold: true }]} bottomInset={useSafeAreaInsets().bottom} />;
}

const styles = StyleSheet.create({
  more: { padding: 14, gap: 6 },
  button: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: '#1f4fd8' },
  label: { color: '#fff', fontWeight: '600' },
});
