// Large workflows with the time each part takes, to measure a phone. Show it in place of App.js.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WorkflowCanvas } from '@editora/react-native-workflow';
import { renderWorkflowCurve } from '@editora/react-native-workflow/svg';

const step = (id, label, description, tone, x, y) => ({ id, type: id, label, description, tone, x, y });
const line = (from, to, more) => ({ id: `${from}-${to}`, from, to, ...more });
const SMALL = {
  nodes: [
    step('start', 'Article sent in', 'When a writer presses Send', 'amber', 40, 40),
    step('review', 'Check the text', 'Tone, spelling and links', 'purple', 40, 160),
    step('good', 'Score above 70?', 'Yes or no', 'blue', 40, 280),
    step('approve', 'Editor approves', 'Waits for an answer', 'green', 40, 400),
    step('back', 'Back to the writer', 'With what to change', 'red', 320, 400),
    step('publish', 'Publish', 'On the website', 'blue', 40, 520),
    step('mail', 'Send newsletter', 'To 1,204 readers', 'amber', 40, 640),
  ],
  edges: [line('start', 'review'), line('review', 'good'), line('good', 'approve', { tone: 'success' }), line('good', 'back', { tone: 'danger' }), line('approve', 'publish')],
};
const TONES = ['amber', 'blue', 'purple', 'green', 'red', 'gray'];
/** Rows of 12, each step leads to the one below it and every third also to the one beside that. */
function large(count) {
  const nodes = Array.from({ length: count }, (_, at) => step(`n${at}`, `Step ${at + 1}`, `Row ${Math.floor(at / 12) + 1}, column ${(at % 12) + 1}`, TONES[at % 6], (at % 12) * 312, Math.floor(at / 12) * 112));
  const edges = nodes.flatMap((_, at) => [[at, at + 12], ...(at % 3 === 0 ? [[at, at + 13]] : [])]).filter(([, to]) => to < count).map(([from, to]) => line(`n${from}`, `n${to}`));
  return { nodes, edges };
}

/** Each four steps that are below each other. */
const grouped = (graph) => ({ ...graph, notes: graph.notes ? undefined : graph.nodes.filter((_, at) => Math.floor(at / 12) % 4 === 0).map(({ id, x, y }) => ({ id: `g-${id}`, text: `Group ${id}`, x, y, steps: [0, 12, 24, 36].map((by) => `n${Number(id.slice(1)) + by}`) })) });

const drawn = { count: 0, last: 0 };
function Card({ info: { node, isSelected, target, detail, theme } }) {
  useEffect(() => {
    drawn.count += 1;
    drawn.last = performance.now();
    return () => void (drawn.count -= 1);
  }, []);
  const tone = theme.tones[node.tone];
  if (detail === 'low') return <View style={[styles.low, { backgroundColor: isSelected ? theme.accent : tone }]} />;
  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: target === 'no' ? theme.danger : isSelected || target ? theme.accent : theme.border, borderWidth: isSelected || target ? 2 : 1 }]}>
      <View style={[styles.tone, { backgroundColor: tone }]} />
      <View style={styles.fill}>
        <Text numberOfLines={1} style={[styles.title, { color: theme.text }]}>{node.label}</Text>
        <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 12 }}>{node.description}</Text>
      </View>
    </View>
  );
}
const renderNode = (info) => <Card info={info} />;

const Button = ({ title, onPress, on }) => (
  <Pressable accessibilityRole="button" onPress={onPress} style={[styles.button, on && styles.on]}>
    <Text style={[styles.word, on && styles.onWord]}>{title}</Text>
  </Pressable>
);

export default function Measure() {
  const [name, setName] = useState('Small');
  const [graph, setGraph] = useState(SMALL);
  const [selected, setSelected] = useState(null);
  const [isDark, setDark] = useState(false);
  const [isBusy, setBusy] = useState(false);
  /** A run that gets one step further ten times a second. */
  const [live, setLive] = useState(null);
  const isLive = !!live && live.at !== undefined;
  const [isPlain, setPlain] = useState(true);
  const [isRound, setRound] = useState(false);
  useEffect(() => {
    if (!isLive) return undefined;
    const timer = setInterval(() => {
      const from = performance.now();
      // From the news until it is drawn, for JavaScript.
      queueMicrotask(() => queueMicrotask(() => queueMicrotask(() => news.current.push(performance.now() - from))));
      setLive(({ steps, at }) => {
        const next = { ...steps, [`n${at}`]: { status: at % 9 ? 'success' : 'warning', startedAt: at * 100, duration: 100 }, [`n${at + 1}`]: { status: 'running', startedAt: (at + 1) * 100 } };
        return { id: 'live', steps: next, at: at + 1 };
      });
    }, 100);
    return () => clearInterval(timer);
  }, [isLive]);
  const [text, setText] = useState('');
  const canvas = useRef(null);
  const times = useRef([]);
  const news = useRef([]);
  const opened = useRef(0);
  const connected = useRef(0);
  const show = (next, make) => () => {
    times.current = [];
    connected.current = 0;
    setSelected(null);
    setName(next);
    setGraph(make());
    // From here until the last step was drawn.
    opened.current = performance.now();
  };
  // Half of the time JavaScript does something else.
  useEffect(() => {
    if (!isBusy) return undefined;
    const timer = setInterval(() => {
      const until = performance.now() + 50;
      while (performance.now() < until);
    }, 100);
    return () => clearInterval(timer);
  }, [isBusy]);
  useEffect(() => {
    const timer = setInterval(() => {
      const all = [...times.current].sort((a, b) => a - b);
      const at = (part) => (all.length ? all[Math.floor((all.length - 1) * part)].toFixed(1) : '-');
      const slow = [...news.current].sort((a, b) => a - b);
      const long = (part) => (slow.length ? slow[Math.floor((slow.length - 1) * part)].toFixed(1) : '-');
      news.current = [];
      setText(`news ${long(0.5)}/${long(0.95)} ms · drawn ${drawn.count} · all in ${Math.max(0, Math.round(drawn.last - opened.current))} ms · lines ${connected.current} · move ${at(0.5)}/${at(0.95)} ms (${all.length})`);
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  /** From when JavaScript hears of a finger until React is done with it. Asked before the canvas is told; the answer is no. */
  const measure = () => {
    const from = performance.now();
    queueMicrotask(() => queueMicrotask(() => queueMicrotask(() => times.current.push(performance.now() - from))));
    return false;
  };
  const theme = isDark ? 'dark' : 'light';
  const onChange = (next, { kind, ids }) => {
    if (kind === 'connect') connected.current += 1;
    console.log(kind, ids.join());
    setGraph(next);
  };
  const isSmall = name === 'Small';
  const demos = useMemo(() => ({ Small: () => SMALL, 300: () => large(300), 2000: () => large(2000) }), []);
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: isDark ? '#111318' : '#f4f5f7' }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={styles.bar}>
        {Object.entries(demos).map(([one, make]) => <Button key={one} title={one} on={one === name} onPress={show(one, make)} />)}
        <Button title="Fit" onPress={() => { opened.current = performance.now(); canvas.current.fit(); }} />
        <Button title="50%" onPress={() => canvas.current.zoomTo(0.5)} />
        <Button title="100%" onPress={() => canvas.current.zoomTo(1)} />
        <Button title="Dark" on={isDark} onPress={() => setDark(!isDark)} />
        <Button title="Busy" on={isBusy} onPress={() => setBusy(!isBusy)} />
        <Button title="Live" on={isLive} onPress={() => setLive(isLive ? null : { id: 'live', steps: {}, at: 0 })} />
        <Button title="Ended" on={!!live && !isLive} onPress={() => setLive(live ? null : { id: 'ended', steps: Object.fromEntries(graph.nodes.map(({ id }, at) => [id, { status: at % 9 ? 'success' : 'warning', startedAt: at * 100, duration: 100 }]).filter((_, at) => at % 2)) })} />
        <Button title="Round" on={isRound} onPress={() => setRound(!isRound)} />
        <Button title="Groups" on={!!graph.notes} onPress={() => setGraph(grouped(graph))} />
        <Button title="Own cards" on={!isPlain} onPress={() => setPlain(!isPlain)} />
        <Button title="Zero" onPress={() => { times.current = []; connected.current = 0; }} />
      </View>
      <Text testID="numbers" numberOfLines={1} style={[styles.numbers, isDark && { color: '#f2f4f8' }]}>{isSmall ? 'Hold a step to move it. Pull its dot to another step.' : text}</Text>
      <View style={styles.fill} onMoveShouldSetResponderCapture={measure}>
        <WorkflowCanvas renderCurve={isRound ? renderWorkflowCurve : undefined} key={name} ref={canvas} testID="canvas" graph={graph} selection={selected} onSelect={setSelected} onChange={onChange} run={live} renderNode={isSmall || live || !isPlain ? undefined : renderNode} theme={theme} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 8 },
  button: { minWidth: 44, minHeight: 40, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: '#8a93a3', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  on: { backgroundColor: '#2457d6', borderColor: '#2457d6' },
  word: { color: '#16181d', fontSize: 13, fontWeight: '600' },
  onWord: { color: '#fff' },
  numbers: { paddingHorizontal: 10, paddingBottom: 6, fontSize: 12, color: '#16181d' },
  low: { flex: 1, borderRadius: 10 },
  card: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: 10 },
  tone: { width: 8, height: 32, borderRadius: 4 },
  title: { fontSize: 14, fontWeight: '600' },
});
