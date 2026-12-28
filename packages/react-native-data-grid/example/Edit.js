// A stock list to fill in: text, numbers, choices, dates and ticks, saved with a delay that can fail.
import { useCallback, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { applyChanges, DataGrid } from '@editora/react-native-data-grid';
import { clipboard } from '@editora/react-native-data-grid/expo';

const kinds = ['Tools', 'Garden', 'Paint', 'Wood'];
const names = ['Hammer', 'Rake', 'White paint', 'Oak board', 'Saw', 'Hose', 'Brush', 'Pine board'];
const make = (index) => ({ id: index + 1, item: names[index % 8], kind: kinds[index % 4], stock: (index * 13) % 60, price: 2.5 + ((index * 37) % 400) / 10, checked: index % 6 === 0, due: `2026-0${1 + (index % 9)}-1${index % 9}`, shelf: `${'ABCDEF'[index % 6]}${1 + (index % 12)}`, note: '' });
const columns = [
  { id: 'item', title: 'Item', width: 130, pin: 'start', editable: true, required: true },
  { id: 'stock', title: 'Stock', type: 'number', width: 90, editable: true, total: 'sum', validate: (value) => value < 0 && 'Stock cannot be below 0' },
  { id: 'price', title: 'Price', type: 'number', width: 100, editable: true, format: { currency: 'EUR' } },
  { id: 'kind', title: 'Kind', type: 'select', options: kinds, width: 110, editable: true },
  { id: 'due', title: 'Next order', type: 'date', width: 130, editable: true },
  { id: 'checked', title: 'Counted', type: 'boolean', width: 100, editable: true },
  { id: 'shelf', title: 'Shelf', width: 90, editable: true, input: { autoCapitalize: 'characters' } },
  { id: 'note', title: 'Note', width: 200, editable: true },
  { id: 'worth', title: 'Worth', type: 'number', width: 110, value: (row) => (row.stock ?? 0) * (row.price ?? 0), format: { currency: 'EUR' }, total: 'sum' },
];

export default function Edit({ mode }) {
  const [rows, setRows] = useState(() => Array.from({ length: 200 }, (_, index) => make(index)));
  const [offline, setOffline] = useState(false);
  const [text, setText] = useState('Tap a cell, then tap it again to change it');
  const next = useRef(1000);
  const { bottom } = useSafeAreaInsets();
  const onChange = useCallback(async (changes, source) => {
    setText(`${source}: ${changes.length} ${changes.length === 1 ? 'cell' : 'cells'}, ${changes[0].columnId} = ${changes[0].after}`);
    await new Promise((done) => setTimeout(done, 600));
    if (offline) throw new Error('No network');
    setRows((all) => applyChanges(all, changes));
  }, [offline]);
  const onAddRows = useCallback((count) => {
    const fresh = Array.from({ length: count }, () => ({ id: ++next.current, item: 'New' }));
    setRows((all) => [...all, ...fresh]);
    return fresh;
  }, []);
  return (
    <View style={styles.fill}>
      <View style={styles.line}>
        <Text numberOfLines={1} style={[styles.note, mode === 'dark' && styles.light]}>{text}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={offline ? 'Go online' : 'Go offline'} onPress={() => setOffline(!offline)} style={[styles.button, offline && styles.off]}><Text style={styles.label}>{offline ? 'Offline' : 'Online'}</Text></Pressable>
      </View>
      <DataGrid testID="edit" mode={mode} columns={columns} rows={rows} onChange={onChange} onAddRows={onAddRows} clipboard={clipboard} bottomInset={bottom} hardwareKeys />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 8 },
  note: { flex: 1, color: '#1b2430' },
  light: { color: '#ecf3ff' },
  button: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#15803d' },
  off: { backgroundColor: '#b91c1c' },
  label: { color: '#fff', fontWeight: '600' },
});
