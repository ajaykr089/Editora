// Orders to share as Excel or CSV, and a file to read: from the phone, or the one made last.
import { useMemo, useRef, useState } from 'react';
import { I18nManager, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DataGrid, useDataGrid } from '@editora/react-native-data-grid';
import { csvFile, readCsv, rowsFrom } from '@editora/react-native-data-grid/csv';
import { excelFile, readExcel } from '@editora/react-native-data-grid/excel';
import { pickFile, saveFile, shareFile } from '@editora/react-native-data-grid/expo-files';

const names = ['Ana Silva', 'Zoë Müller', '=1+1', 'Chen Wei', 'Émile "Mimi" Berg', 'مرحبا', 'Hana Sato 😀'];
const make = (index) => ({ id: index + 1, name: names[index % 7], total: ((index * 7919) % 100000) / 100 - 100, share: (index % 9) / 8, day: `2026-0${1 + (index % 9)}-1${index % 9}`, paid: index % 3 === 0, status: index % 4 ? 'Open' : 'Late' });
const columns = [
  { id: 'name', title: 'Customer', width: 150, pin: 'start' },
  { id: 'total', title: 'Total', type: 'number', width: 120, format: { currency: 'EUR' }, total: 'sum' },
  { id: 'share', title: 'Share', type: 'number', width: 90, format: { style: 'percent', maximumFractionDigits: 1 }, total: 'average' },
  { id: 'day', title: 'Ordered', type: 'date', width: 120 },
  { id: 'paid', title: 'Paid', type: 'boolean', width: 80 },
  { id: 'status', title: 'Status', type: 'select', options: ['Open', 'Late'], width: 100 },
];
/** What was ordered: a sheet of its own in the file. */
const items = {
  sheet: 'Items',
  by: ['name', 'day'],
  columns: [
    { id: 'title', title: 'Item', width: 140 },
    { id: 'pieces', title: 'Pieces', type: 'number', total: 'sum' },
    { id: 'price', title: 'Price', type: 'number', format: { currency: 'EUR' }, total: 'sum' },
  ],
  rows: ({ id }) => Array.from({ length: id % 4 }, (_, at) => ({ title: ['Paper', 'Pen', 'Ink'][at], pieces: (id * (at + 3)) % 20, price: ((id * 37 * (at + 1)) % 900) / 100 })),
};

export default function Files({ mode }) {
  const [rows, setRows] = useState(() => Array.from({ length: 500 }, (_, index) => make(index)));
  const [text, setText] = useState('Share the table, or read one');
  const made = useRef(null);
  const { bottom } = useSafeAreaInsets();
  const grid = useDataGrid({ columns, rows });
  const many = useMemo(() => () => ({ columns, rows: Array.from({ length: 10000 }, (_, index) => make(index)) }), []);
  const work = (does) => async () => {
    try {
      setText('Working…');
      const start = Date.now();
      setText((await does((done) => setText(`${Math.round(done * 100)}%`), () => `${Date.now() - start} ms`)) ?? 'Done');
    } catch (error) {
      setText(`${error.code ?? 'Error'}: ${error.message}`);
    }
  };
  const read = async (kind, data, onProgress) => {
    const sheet = kind === 'excel' ? await readExcel(data, { onProgress }) : await readCsv(data, { onProgress });
    const { rows: fresh, problems, missing } = await rowsFrom(sheet, columns, { titles: { name: ['Client', 'Kunde'] }, newRow: (index) => ({ id: index + 1 }) });
    setRows(fresh);
    const left = (sheet.leftOut ?? []).map(({ kind: what, count }) => `${what} ${count}`).join(', ');
    return `${fresh.length} rows, problems ${problems.length}, missing ${missing.length}${left && `, left out: ${left}`}`;
  };
  const actions = {
    'Share Excel': async () => { await shareFile((made.current = await excelFile(grid, { name: 'Orders', rightToLeft: I18nManager.isRTL }))); },
    'With items': async (told) => { await shareFile((made.current = await excelFile(grid, { name: 'Orders and items', onProgress: told, details: items }))); },
    'Share CSV': async () => { await shareFile((made.current = await csvFile(grid, { name: 'Orders' }))); },
    Save: async () => ((await saveFile((made.current = await excelFile(grid, { name: 'Orders' })))) ? 'Saved' : 'Not saved'),
    Open: async (told) => { const file = await pickFile(); return file ? `${file.name}: ${await read(file.kind, file.data, told)}` : 'Nothing chosen'; },
    '10,000 rows': async (told, time) => { made.current = await excelFile(many(), { name: 'Many', onProgress: told }); return `Made in ${time()}, ${Math.round(made.current.data.length / 1024)} KB`; },
    'Read last': async (told, time) => { if (!made.current) return 'Make one first'; const said = await read(made.current.name.endsWith('xlsx') ? 'excel' : 'csv', made.current.data, told); return `${time()}: ${said}`; },
  };
  return (
    <View style={styles.fill}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bar} contentContainerStyle={styles.line}>
        {Object.entries(actions).map(([label, does]) => <Pressable key={label} accessibilityRole="button" onPress={work(does)} style={styles.button}><Text style={styles.label}>{label}</Text></Pressable>)}
      </ScrollView>
      <Text numberOfLines={2} style={[styles.note, mode === 'dark' && styles.light]}>{text}</Text>
      <DataGrid testID="files" mode={mode} grid={grid} bottomInset={bottom} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: { flexGrow: 0 },
  line: { paddingHorizontal: 10, gap: 8 },
  note: { color: '#1b2430', paddingHorizontal: 10, paddingVertical: 6 },
  light: { color: '#ecf3ff' },
  button: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: '#1d4ed8' },
  label: { color: '#fff', fontWeight: '600' },
});
