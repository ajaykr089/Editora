// Groups and a tree whose rows a pretend server sends when they are needed, half a second later.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DataGrid, useDataGrid } from '@editora/react-native-data-grid';
import { excelFile } from '@editora/react-native-data-grid/excel';
import { shareFile } from '@editora/react-native-data-grid/expo-files';

const WAIT = 500;
const PAGE = 100;
const people = ['Ana Silva', 'Ben Okoro', 'Chen Wei', 'Dana Levy', 'Émile Berg', 'Fatima Noor', 'Goran Ilić', 'Hana Sato'];
const places = { city: ['Haifa', 'Lagos', 'Lisbon', 'Osaka', 'Taipei'], state: ['Late', 'Open', 'Paid', 'Refunded'] };

/** Loads what was asked for once nothing new was asked for 80 ms: a fast fling passes many pages. */
function useParts(fetch) {
  const [parts, setParts] = useState(new Map());
  const asked = useRef(new Set());
  const wanted = useRef([]);
  const timer = useRef();
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; clearTimeout(timer.current); }; }, []);
  const ask = useCallback((names) => {
    wanted.current = names;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const fresh = wanted.current.filter((name) => !asked.current.has(name));
      if (!fresh.length) return;
      fresh.forEach((name) => asked.current.add(name));
      setTimeout(() => { if (here.current) setParts((old) => new Map([...old, ...fresh.map((name) => [name, fetch(name)])])); }, WAIT);
    }, 80);
  }, [fetch]);
  return [parts, ask];
}

const SIZE = 60000;
/** What a server answers to `select city, state, count(*), sum(total) group by city, state`, with one line for each city. */
const answer = (by) => {
  const levels = by.map((id) => places[id]);
  const leaf = SIZE / levels.reduce((all, { length }) => all * length, 1);
  const list = [];
  const add = (path) => {
    const count = levels.slice(path.length).reduce((all, { length }) => all * length, leaf);
    if (path.length) list.push({ path, count, totals: { total: Math.round(count * 451.37 * 100) / 100 } });
    if (path.length < levels.length) levels[path.length].forEach((text) => add([...path, text]));
  };
  add([]);
  return list;
};
const orderAt = (index, by) => {
  const row = { id: `${by.join()}/${index}`, customer: people[(index * 5 + (index >> 3)) % 8], total: ((index * 7919) % 90000) / 100, city: places.city[index % 5], state: places.state[(index * 7) % 4], items: (index * 13) % 40 };
  let left = SIZE;
  let at = index;
  for (const id of by) {
    left /= places[id].length;
    row[id] = places[id][Math.floor(at / left)];
    at %= left;
  }
  return row;
};
const columns = [
  { id: 'customer', title: 'Customer', width: 130, pin: 'start', groupable: false },
  { id: 'total', title: 'Total', type: 'number', width: 150, format: { currency: 'EUR' } },
  { id: 'state', title: 'Status', width: 120 },
  { id: 'city', title: 'City', width: 110 },
  { id: 'items', title: 'Items', type: 'number', width: 100, groupable: false },
];

const wait = (time) => new Promise((done) => setTimeout(done, time));
/** A real app sends this to its server, with the filters: delete all of these but those. */
const noted = () => {};

export function FarGroups({ mode }) {
  const [groupBy, setGroupBy] = useState(['city', 'state']);
  const fetch = useCallback((name) => { const [by, page] = name.split('/'); return Array.from({ length: PAGE }, (_, at) => orderAt(page * PAGE + at, by ? by.split(',') : [])); }, []);
  const [pages, ask] = useParts(fetch);
  const by = groupBy.join();
  const getRow = useCallback((index) => pages.get(`${by}/${Math.floor(index / PAGE)}`)?.[index % PAGE], [by, pages]);
  const rowGroups = useMemo(() => answer(groupBy), [groupBy]);
  const grid = useDataGrid({ columns, rowCount: SIZE, getRow, groupBy, onGroupByChange: setGroupBy, rowGroups, selection: 'multiple', onServerSelectionChange: noted, cellSelection: true, totals: { total: 27082200 } });
  const [text, setText] = useState('');
  const share = async () => {
    try {
      const load = async ({ first, end }) => { await wait(20); return Array.from({ length: end - first }, (_, at) => orderAt(first + at, groupBy)); };
      await shareFile(await excelFile(grid, { name: 'Selected', rows: 'selected', load, loadSize: 2000, onProgress: (done) => setText(`${Math.round(done * 100)}%`) }));
      setText('');
    } catch (error) { setText(error.message); }
  };
  const onDraw = useCallback(({ load }) => {
    const names = new Set();
    for (const { first, end } of load) for (let page = Math.floor(first / PAGE); page * PAGE < end; page++) names.add(`${by}/${page}`);
    ask([...names]);
  }, [ask, by]);
  const bottom = useSafeAreaInsets().bottom;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10 }}>
        <Text style={{ flex: 1, color: mode === 'dark' ? '#ecf3ff' : '#1b2430' }}>{text || `${grid.selectedCount} selected`}</Text>
        <Pressable accessibilityRole="button" disabled={!grid.selectedCount} onPress={share} style={{ padding: 10, borderRadius: 8, backgroundColor: grid.selectedCount ? '#1d4ed8' : '#64748b' }}><Text style={{ color: '#fff' }}>Share selected</Text></Pressable>
      </View>
      <DataGrid testID="far-groups" grid={grid} mode={mode} onDraw={onDraw} bottomInset={bottom} />
    </View>
  );
}

const folder = (id, depth) => ({ id, name: depth < 2 ? `Folder ${id}` : `File ${id}.txt`, size: depth < 2 ? null : (id.length * 97) % 900, below: depth < 2 ? 8 : 0 });
const tree = [
  { id: 'name', title: 'Name', width: 230, pin: 'start' },
  { id: 'size', title: 'Size', type: 'number', width: 100 },
  { id: 'id', title: 'Number', width: 110 },
];
export function FarTree({ mode }) {
  const fetch = useCallback((name) => Array.from({ length: 8 }, (_, at) => folder(`${name}.${at + 1}`, name.split('.').length)), []);
  const [children, ask] = useParts(fetch);
  const getRow = useCallback((index) => folder(`${index + 1}`, 0), []);
  const getChild = useCallback(({ id }, index) => children.get(id)?.[index], [children]);
  const onDraw = useCallback(({ load }) => ask([...new Set(load.flatMap(({ parent }) => (parent ? [parent.id] : [])))]), [ask]);
  return <DataGrid testID="far-tree" mode={mode} columns={tree} rowCount={5000} getRow={getRow} childCount={({ below }) => below} getChild={getChild} onDraw={onDraw} defaultExpanded={{ otherRows: ['2', '2.1'] }} selection="multiple" onServerSelectionChange={noted} bottomInset={useSafeAreaInsets().bottom} />;
}
