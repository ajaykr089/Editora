// The speed test of the grid: 10,000 rows by 50 columns. Undrawn areas are magenta, so a recording shows them.
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, I18nManager, Pressable, StyleSheet, Text, View } from 'react-native';
import { DataGrid } from '@editora/react-native-data-grid';

const ROWS = 10000;
const ROW = 44;
const names = ['Ana Silva', 'Ben Okoro', 'Chen Wei', 'Dana Levy', 'Emil Berg', 'Fatima Noor'];
const white = { backgroundColor: '#fff' };
const columns = Array.from({ length: 50 }, (_, index) => ({
  id: `c${index}`,
  title: index === 0 ? 'Order' : index === 49 ? 'Total' : `Field ${index}`,
  width: index === 0 ? 90 : index === 49 ? 80 : 84 + ((index * 37) % 70),
  align: index % 3 === 0 && index ? 'end' : 'start',
  cellStyle: () => white,
  ...(index === 0 && { pin: 'start' }),
  ...(index === 49 && { pin: 'end' }),
}));
const cache = new Map();
const getRow = (index) => {
  let row = cache.get(index);
  if (!row) {
    row = Object.fromEntries(columns.map(({ id }, at) => [id, at === 0 ? `#${index + 1}` : at % 3 === 0 ? ((index * 7919 + at * 104729) % 100000) / 100 : at === 49 ? (index * 31) % 9973 : names[(index + at) % 6]]));
    cache.set(index, row);
  }
  return row;
};

const fresh = () => ({ since: Date.now(), events: 0, draws: 0, blanks: [], cells: 0, blankSince: 0, gaps: [], most: 0, began: 0, costs: [] });
const middle = columns.slice(1, 49);
const starts = middle.reduce((all, { width }) => [...all, all.at(-1) + width], [0]);

export default function Speed() {
  const stats = useRef(fresh());
  const drawn = useRef(null);
  const place = useRef({ x: 0, y: 0 });
  const box = useRef({ width: 0, height: 0 });
  const grid = useRef(null);
  const [mode, setMode] = useState('Grid');
  const [report, setReport] = useState('Scroll, then press Show');

  const check = useCallback(() => {
    const { rows, columns: across } = drawn.current ?? {};
    if (!rows || !box.current.height) return;
    const { x, y } = place.current;
    const wide = box.current.width - 170;
    const top = Math.max(0, Math.min(y, ROWS * ROW - box.current.height));
    const left = Math.max(0, Math.min(x, starts.at(-1) - wide));
    const whole = rows.first * ROW <= top && rows.end * ROW >= top + box.current.height && starts[across.first] <= left && starts[across.end] >= left + wide;
    const now = Date.now();
    const s = stats.current;
    if (!whole && !s.blankSince) s.blankSince = now;
    if (whole && s.blankSince) {
      s.blanks.push(now - s.blankSince);
      s.blankSince = 0;
    }
    s.most = Math.max(s.most, (rows.end - rows.first) * (across.end - across.first + 2));
  }, []);
  const onScroll = useCallback((position) => {
    place.current = position;
    stats.current.events++;
    stats.current.began = performance.now();
    check();
  }, [check]);
  const onDraw = useCallback((window) => {
    const old = drawn.current;
    const size = ({ first, end }) => end - first;
    const kept = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.first, b.first));
    if (old) stats.current.cells += size(window.rows) * (size(window.columns) + 2) - kept(old.rows, window.rows) * (kept(old.columns, window.columns) + 2);
    drawn.current = window;
    const s = stats.current;
    s.draws++;
    // JavaScript's time for one drawing: from the scroll event to the committed views.
    if (s.began) s.costs.push(performance.now() - s.began);
    s.began = 0;
    check();
  }, [check]);

  // How long JavaScript was busy: the time between its frames.
  useEffect(() => {
    let last = 0;
    let id;
    const tick = (time) => {
      if (last && time - last > 34) stats.current.gaps.push(Math.round(time - last));
      last = time;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);

  const show = () => {
    const { events, draws, blanks, gaps, most, costs, cells } = stats.current;
    costs.sort((a, b) => a - b);
    const cost = (part) => Math.round(costs[Math.floor(costs.length * part)] ?? 0);
    const text = `${mode} new cells ${cells} events ${events} draws ${draws} cells ${most} | JS per draw p50 ${cost(0.5)} p90 ${cost(0.9)}ms | blanks ${blanks.length} worst ${Math.max(0, ...blanks)}ms | JS gaps ${gaps.length} worst ${Math.max(0, ...gaps)}ms`;
    setReport(text);
    console.log('GRID', text);
  };
  const button = (label, press) => (
    <Pressable key={label} onPress={press} style={styles.button} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={styles.page}>
      <View style={styles.bar}>
        {button('Reset', () => { stats.current = fresh(); setReport('Counting'); })}
        {button('Show', show)}
        {button('End', () => { grid.current.scrollToRow(ROWS - 1); grid.current.scrollToColumn('c48'); })}
        {button('Top', () => { grid.current.scrollToRow(0); grid.current.scrollToColumn('c1'); })}
        {button(I18nManager.isRTL ? 'LTR' : 'RTL', () => { I18nManager.allowRTL(true); I18nManager.forceRTL(!I18nManager.isRTL); setReport('Close and open the app'); })}
      </View>
      <View style={styles.modes}>{['Grid', 'List'].map((name) => button(name, () => setMode(name)))}</View>
      <Text style={styles.report} testID="report">{report}</Text>
      <View style={styles.page} onLayout={({ nativeEvent: { layout } }) => { box.current = { width: layout.width, height: layout.height - ROW }; }}>
        {mode === 'List' ? <Plain stats={stats} /> : <DataGrid key={mode} ref={grid} testID="grid" toolbar={false} mode="light" columns={columns} rowCount={ROWS} getRow={getRow} rowHeight={ROW} onScroll={onScroll} onDraw={onDraw} style={styles.grid} />}
      </View>
    </View>
  );
}

// The yardstick: React Native's own list with six plain texts in a row, no pinned columns, no sideways scrolling.
const six = columns.slice(0, 6);
const numbers = Array.from({ length: ROWS }, (_, index) => index);
const Line = memo(function Line({ index }) {
  const row = getRow(index);
  return (
    <View style={styles.line}>
      {six.map(({ id }) => <Text key={id} numberOfLines={1} style={styles.cell}>{String(row[id])}</Text>)}
    </View>
  );
});
const place = (_, index) => ({ length: ROW, offset: ROW * index, index });
function Plain({ stats }) {
  const renderItem = useCallback(({ item }) => {
    stats.current.cells += 6;
    return <Line index={item} />;
  }, [stats]);
  return <FlatList style={styles.grid} data={numbers} renderItem={renderItem} getItemLayout={place} keyExtractor={String} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#fff' },
  bar: { flexDirection: 'row', gap: 6, paddingHorizontal: 8, paddingTop: 4 },
  button: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: '#1f4fd8' },
  label: { color: '#fff', fontWeight: '600' },
  modes: { flexDirection: 'row', gap: 6, padding: 8 },
  line: { flexDirection: 'row', height: ROW },
  cell: { width: 68, height: ROW, textAlignVertical: 'center', fontSize: 14, color: '#1b2430', backgroundColor: '#fff', borderBottomWidth: 1, borderRightWidth: 1, borderColor: '#d9dde3' },
  report: { padding: 8, fontSize: 12, height: 58, color: '#1b2430' },
  grid: { backgroundColor: '#ff00ff' },
});
