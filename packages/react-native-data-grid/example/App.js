// Orders with everything the grid does, rows that come from a pretend server, and the speed test.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { I18nManager, Modal, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { DataGrid as Grid, useDataGrid } from '@editora/react-native-data-grid';
import { Details, Groups, Long, Merged, Tree } from './Bigger';
import Edit from './Edit';
import Files from './Files';
import { FarGroups, FarTree } from './Server';
import Speed from './Speed';

const DataGrid = (props) => <Grid {...props} bottomInset={useSafeAreaInsets().bottom} />;

const people = ['Ana Silva', 'Ben Okoro', 'Chen Wei', 'Dana Levy', 'Émile Berg', 'Fatima Noor', 'Goran Ilić', 'Hana Sato'];
const cities = ['Lisbon', 'Lagos', 'Taipei', 'Haifa', 'Paris', 'Amman', 'Zagreb', 'Osaka'];
const states = ['Open', 'Paid', 'Late', 'Refunded'];
const order = (index) => ({
  id: 1000 + index,
  customer: people[(index * 5 + (index >> 3)) % 8],
  city: cities[(index * 3) % 8],
  total: index % 17 === 5 ? null : ((index * 7919) % 90000) / 100 - (index % 11 === 0 ? 500 : 0),
  items: (index * 13) % 40,
  day: new Date(2026, 0, 1 + ((index * 37) % 360)).toISOString().slice(0, 10),
  state: states[(index * 7) % 4],
  express: index % 5 === 0,
  note: index % 4 ? '' : 'Leave at the door, please ring twice',
});
const make = (from, count) => Array.from({ length: count }, (_, index) => order(from + index));
const LIGHT = { Open: '#1d4ed8', Paid: '#15803d', Late: '#b45309', Refunded: '#5f6673', minus: { color: '#c42121' } };
const DARK = { Open: '#8ab4ff', Paid: '#4ade80', Late: '#fbbf24', Refunded: '#a9b4c6', minus: { color: '#f87171' } };
const columnsIn = (tones) => [
  { id: 'customer', title: 'Customer', width: 130, pin: 'start', hideable: false },
  { id: 'total', title: 'Total', type: 'number', width: 120, format: { currency: 'EUR' }, total: 'sum', cellStyle: (row) => (row.total < 0 ? tones.minus : undefined) },
  { id: 'state', title: 'Status', type: 'select', options: states, width: 120, renderCell: (row) => <View style={styles.state}><View style={[styles.dot, { backgroundColor: tones[row.state] }]} /><Text numberOfLines={1} style={{ color: tones[row.state], fontWeight: '600', flexShrink: 1 }}>{row.state}</Text></View> },
  { id: 'day', title: 'Ordered', type: 'date', width: 130 },
  { id: 'items', title: 'Items', type: 'number', width: 90, total: 'average' },
  { id: 'express', title: 'Express', type: 'boolean', width: 100 },
  { id: 'city', title: 'City', width: 110 },
  { id: 'note', title: 'Note', width: 220 },
];
const columnsOf = { light: columnsIn(LIGHT), dark: columnsIn(DARK) };
const wait = (time) => new Promise((done) => setTimeout(done, time));

function Orders({ mode }) {
  const [rows, setRows] = useState(() => make(0, 300));
  const [selected, setSelected] = useState([]);
  const [text, setText] = useState('Tap a title to sort, hold it for more');
  const [ended, setEnded] = useState(false);
  const failed = useRef(false);
  return (
    <View style={styles.fill}>
      <Text style={[styles.note, mode === 'dark' && styles.light]}>{selected.length ? `${selected.length} selected` : text}</Text>
      <DataGrid
        testID="orders" mode={mode} columns={columnsOf[mode]} rows={rows} striped selection="multiple" selected={selected} onSelectedChange={setSelected}
        onRowPress={(row, index) => setText(`Pressed ${row.customer}, row ${index + 1}`)}
        onRowLongPress={(row) => setText(`Held ${row.id}`)}
        onRefresh={async () => { await wait(1200); setRows(make(0, 300)); setEnded(false); }}
        onEndReached={ended ? undefined : async () => {
          await wait(1200);
          // The first try fails, to show the way out of it.
          if (!failed.current) { failed.current = true; throw new Error('No network'); }
          setRows((all) => [...all, ...make(all.length, 100)]);
          if (rows.length >= 500) setEnded(true);
        }}
      />
    </View>
  );
}

// 100,000 rows that come in pages of 100 when they are near the screen.
function Remote({ mode }) {
  const pages = useRef(new Map()).current;
  const [, setVersion] = useState(0);
  const [sort, setSort] = useState([]);
  const shown = useRef({ first: 0, end: 0 });
  const load = useCallback(async (page) => {
    if (pages.has(page)) return;
    pages.set(page, null);
    await wait(500);
    pages.set(page, make(page * 100, 100));
    setVersion((version) => version + 1);
  }, [pages]);
  const timer = useRef();
  const onDraw = useCallback(({ rows }) => {
    shown.current = rows;
    clearTimeout(timer.current);
    // Not the pages a fast fling only passes.
    timer.current = setTimeout(() => {
      for (let page = Math.floor(shown.current.first / 100); page * 100 < shown.current.end; page++) load(page);
    }, 80);
  }, [load]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const getRow = (index) => pages.get(Math.floor(index / 100))?.[index % 100];
  const loaded = [...pages.values()].filter(Boolean).length;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const read = useMemo(() => getRow, [loaded]);
  const grid = useDataGrid({ columns: columnsOf[mode], rowCount: 100000, getRow: read, sort, onSortChange: setSort, totals: { total: 4512345.5 } });
  return <DataGrid grid={grid} mode={mode} testID="remote" onDraw={onDraw} />;
}

const States = ({ mode }) => {
  const [step, setStep] = useState(0);
  const now = [{ loading: true }, {}, { error: 'No network', onRetry: () => setStep(0) }][step];
  return (
    <View style={styles.fill}>
      <Pressable style={styles.button} onPress={() => setStep((step + 1) % 3)}><Text style={styles.label}>Next state</Text></Pressable>
      <DataGrid mode={mode} testID="states" columns={columnsOf[mode]} rows={[]} {...now} />
    </View>
  );
};

// Two grids inside a page that scrolls itself, and one in a sheet.
const few = make(0, 40);
const Page = ({ mode }) => {
  const [open, setOpen] = useState(false);
  const text = [styles.note, mode === 'dark' && styles.light];
  return (
    <ScrollView style={styles.fill}>
      <Text style={text}>The first grid</Text>
      <View style={styles.part}><DataGrid mode={mode} testID="one" toolbar={false} columns={columnsOf[mode]} rows={few} /></View>
      <Pressable style={styles.button} onPress={() => setOpen(true)} accessibilityLabel="Open the sheet"><Text style={styles.label}>Open the sheet</Text></Pressable>
      <Text style={text}>The second grid</Text>
      <View style={styles.part}><DataGrid mode={mode} testID="two" columns={columnsOf[mode]} rows={few} striped selection="multiple" /></View>
      <View style={styles.part} />
      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <View style={styles.sheet}>
          <Pressable style={styles.button} onPress={() => setOpen(false)} accessibilityLabel="Close the sheet"><Text style={styles.label}>Close the sheet</Text></Pressable>
          <DataGrid mode={mode} testID="three" columns={columnsOf[mode]} rows={few} />
        </View>
      </Modal>
    </ScrollView>
  );
};

function Demo() {
  // The buttons of some phones are twice as tall as the line of others.
  const { top, bottom } = useSafeAreaInsets();
  const [page, setPage] = useState('Orders');
  const [mode, setMode] = useState('light');
  const Shown = { Orders, Groups, Tree, Details, Long, Merged, Edit, Files, Remote, FarGroups, FarTree, States, Page, Speed }[page];
  const button = (label, press) => <Pressable key={label} onPress={press} style={[styles.button, label === page && styles.on]} accessibilityRole="button" accessibilityLabel={label}><Text style={styles.label}>{label}</Text></Pressable>;
  return (
    <View style={[styles.fill, styles.page, { paddingTop: top, paddingBottom: bottom }, mode === 'dark' && { backgroundColor: '#111827' }]}>
      <StatusBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} />
      <ScrollView horizontal style={styles.bar} contentContainerStyle={styles.tabs}>
        {['Orders', 'Groups', 'Tree', 'Details', 'Long', 'Merged', 'Edit', 'Files', 'Remote', 'FarGroups', 'FarTree', 'States', 'Page', 'Speed'].map((name) => button(name, () => setPage(name)))}
        {button(mode === 'dark' ? 'Light' : 'Dark', () => setMode(mode === 'dark' ? 'light' : 'dark'))}
        {button(I18nManager.isRTL ? 'LTR' : 'RTL', () => { I18nManager.allowRTL(true); I18nManager.forceRTL(!I18nManager.isRTL); })}
      </ScrollView>
      <Shown mode={mode} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { backgroundColor: '#fff' },
  bar: { flexGrow: 0 },
  tabs: { gap: 6, padding: 6 },
  button: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: '#64748b', alignSelf: 'flex-start' },
  on: { backgroundColor: '#1f4fd8' },
  label: { color: '#fff', fontWeight: '600' },
  note: { paddingHorizontal: 10, paddingVertical: 4, color: '#1b2430' },
  light: { color: '#ecf3ff' },
  state: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10 },
  part: { height: 380, marginBottom: 12 },
  sheet: { flex: 1, marginTop: 160, backgroundColor: '#64748b', padding: 8, gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});

export default function App() {
  return <SafeAreaProvider><Demo /></SafeAreaProvider>;
}
