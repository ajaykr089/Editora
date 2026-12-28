// An editor for the steps an article goes through, and runs of it on the phone. Runs in Expo Go:
// `npx expo install react-native-svg react-native-safe-area-context @react-native-async-storage/async-storage`, `npm install @editora/workflow`.
import { useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StatusBar, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as runner from '@editora/workflow/runner';
import { createWorkflowRuns, useWorkflowRuns, WorkflowEditor, WorkflowRunView } from '@editora/react-native-workflow';
import { renderWorkflowCurve, renderWorkflowIcon, WorkflowPicture } from '@editora/react-native-workflow/svg';

/** A setting of your own: the days of the week as buttons. */
function Days({ value = [], setValue, readOnly, theme }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((day) => {
        const isOn = value.includes(day);
        return (
          <Pressable
            key={day}
            disabled={readOnly}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isOn }}
            onPress={() => setValue(isOn ? value.filter((one) => one !== day) : [...value, day])}
            style={{ minHeight: 44, minWidth: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: isOn ? theme.accent : theme.border, backgroundColor: isOn ? theme.accent : theme.card }}
          >
            <Text style={{ color: isOn ? theme.onAccent : theme.text }}>{day}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
/** In your app, this asks your server. */
const people = ({ config }) => new Promise((done) => setTimeout(() => done(config.team === 'News' ? ['Ana', 'Ben', 'Chen'] : ['Dana', 'Emil']), 800));
const ARTICLE = [{ name: 'article.title', type: 'text' }, { name: 'article.text', type: 'text' }, { name: 'writer.email', type: 'text' }];

// Outside of the component: the same list in every render.
const STEPS = [
  { type: 'sent', label: 'Article sent in', description: 'When a writer presses Send', icon: 'bolt', tone: 'amber', kind: 'trigger', group: 'Triggers', outputs: ARTICLE },
  { type: 'time', label: 'Every morning', description: 'At 9:00', icon: 'calendar', tone: 'amber', kind: 'trigger', group: 'Triggers', fields: [{ kind: 'custom', key: 'days', label: 'Days', default: ['Mon'], required: true, component: Days }] },
  { type: 'check', label: 'Check the text', description: 'Tone, spelling and links', icon: 'sparkles', tone: 'purple', group: 'Text', errorHandling: true,
    fields: [
      { kind: 'reference', key: 'text', label: 'Text to check', default: 'article.text' },
      { kind: 'number', key: 'words', label: 'At least this many words', min: 0, max: 5000, step: 50, default: 300 },
      { kind: 'switches', label: 'Look for', items: [{ key: 'spelling', label: 'Spelling', default: true }, { key: 'links', label: 'Broken links', default: true }, { key: 'tone', label: 'Tone' }] },
    ],
    outputs: [{ name: 'check.score', type: 'number' }] },
  { type: 'a11y', label: 'Check pictures', description: 'Each has a text', icon: 'accessibility', tone: 'purple', group: 'Text' },
  { type: 'if', label: 'If', description: 'Two ways to go on', icon: 'branch', tone: 'blue', kind: 'condition', group: 'Flow' },
  { type: 'wait', label: 'Wait', description: 'Hours or days', icon: 'clock', tone: 'gray', group: 'Flow' },
  { type: 'approve', label: 'Ask an editor', description: 'Waits for an answer', icon: 'approval', tone: 'green', group: 'People',
    fields: [
      { kind: 'select', key: 'team', label: 'Team', options: ['News', 'Sport'] },
      { kind: 'select', key: 'person', label: 'Who', dependsOn: ['team'], loadOptions: people, required: true },
      { kind: 'textarea', key: 'message', label: 'Message', expressions: true, placeholder: 'What to look at' },
    ] },
  { type: 'back', label: 'Back to the writer', description: 'With what to change', icon: 'undo', tone: 'red', group: 'People' },
  { type: 'publish', label: 'Publish', description: 'On the website', icon: 'globe', tone: 'blue', group: 'Results' },
  { type: 'mail', label: 'Send newsletter', description: 'To all readers', icon: 'mail', tone: 'blue', group: 'Results',
    fields: [
      { kind: 'text', key: 'subject', label: 'Subject', expressions: true, required: true },
      { kind: 'text', key: 'reply', label: 'Answers go to', expressions: true, help: 'An address, or a value from an earlier step' },
      { kind: 'switch', key: 'test', label: 'Only to me first', default: true },
    ] },
];
const START = {
  nodes: [
    { id: 'sent', type: 'sent', x: 40, y: 40 },
    { id: 'check', type: 'check', x: 40, y: 160, onError: { then: 'branch' } },
    { id: 'good', type: 'if', label: 'Score above 70?', description: 'Yes or no', x: 40, y: 280 },
    { id: 'approve', type: 'approve', x: 40, y: 420, config: { team: 'News', person: 'Ben', message: 'Score: {{ check.score }}' } },
    { id: 'back', type: 'back', x: 340, y: 420 },
    { id: 'publish', type: 'publish', x: 40, y: 540 },
    { id: 'mail', type: 'mail', x: 40, y: 660, disabled: true, config: { subject: 'New: {{ article.title }}' } },
  ],
  edges: [
    { id: 'e1', from: 'sent', to: 'check' },
    { id: 'e2', from: 'check', to: 'good' },
    { id: 'e3', from: 'good', to: 'approve', label: 'Yes', tone: 'success' },
    { id: 'e4', from: 'good', to: 'back', label: 'No', tone: 'danger' },
    { id: 'e5', from: 'approve', to: 'publish', label: 'Approved' },
    { id: 'e7', from: 'approve', to: 'back', label: 'Changes' },
    { id: 'e6', from: 'publish', to: 'mail', dashed: true },
  ],
  notes: [
    { id: 'n1', x: 340, y: 40, text: 'Ask the team which score is good enough.' },
    // A group: a note with steps. Its place comes from them.
    { id: 'g1', x: 24, y: 124, text: 'Checks', tone: 'purple', steps: ['check', 'good'] },
  ],
};

// Outside of the component: a run goes on when its screen is closed.
const RUNS = createWorkflowRuns({
  runner,
  stepTypes: STEPS,
  storage: AsyncStorage,
  onError: (error) => console.warn(String(error)),
  // What each type of step does. In your app, these ask your server.
  steps: {
    sent: () => ({ values: { 'article.title': 'Ten walks near the sea', 'article.text': 'The first one starts at the harbour.', 'writer.email': 'ana@example.com' }, summary: 'Ten walks near the sea' }),
    check: async ({ config, attempt, log, sleep }) => {
      log(`Looking for at least ${config.words ?? 300} words, try ${attempt}`);
      await sleep(1800);
      return { values: { 'check.score': 82 }, status: 'warning', summary: 'Score 82', output: { items: [{ title: 'A sentence with 41 words', detail: 'Paragraph 3' }, { title: 'A link that leads nowhere', detail: 'Paragraph 5' }], note: 'Both can be fixed later.' } };
    },
    a11y: async ({ sleep }) => { await sleep(900); return { summary: 'All have a text' }; },
    if: ({ value }) => ({ branch: value('check.score') > 70 }),
    wait: async ({ sleep }) => { await sleep(3000); },
    // Nobody answers at once: the run stops here, also when the app is closed, until somebody presses a button.
    approve: ({ config, log }) => { log(config.message || 'No message'); return { wait: true, statusLabel: `Waiting for ${config.person ?? 'an editor'}` }; },
    back: async ({ sleep, value, log }) => { await sleep(700); log(`Mail to ${value('writer.email')}`); },
    publish: async ({ sleep }) => { await sleep(1200); return { summary: 'On the website', output: { data: { url: 'https://example.com/ten-walks', words: 812 } } }; },
    mail: async ({ sleep, config }) => { await sleep(900); return { summary: config.subject }; },
  },
});

/** The workflow as a picture, and the PNG made of it. In your app, save or share that. */
function Picture({ graph, onClose, insets }) {
  const picture = useRef(null);
  const [png, setPng] = useState(null);
  const { width } = useWindowDimensions();
  const text = { fontSize: 16, padding: 16, minHeight: 48, color: '#2457d6' };
  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <ScrollView style={{ backgroundColor: '#fff' }} contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <Text accessibilityRole="button" onPress={onClose} style={text}>Close</Text>
        <WorkflowPicture ref={picture} accessibilityLabel="The way of an article" graph={graph} stepTypes={STEPS} curves width={Math.min(width, 600)} />
        <Text accessibilityRole="button" onPress={() => picture.current.toPng(1600).then(setPng, (error) => console.warn(String(error)))} style={text}>Make a PNG</Text>
        {png ? <Image accessibilityLabel="The PNG" source={{ uri: `data:image/png;base64,${png}` }} style={{ width: Math.min(width, 600), height: 400 }} resizeMode="contain" /> : null}
      </ScrollView>
    </Modal>
  );
}

function Editor() {
  const [workflow, setWorkflow] = useState(START);
  const safe = useSafeAreaInsets();
  const { top, ...insets } = safe;
  const isDark = useColorScheme() === 'dark';
  const [isRun, setRun] = useState(false);
  const [isPicture, setPicture] = useState(false);
  const { start, show, isReady, runs, viewProps } = useWorkflowRuns(RUNS, { graph: workflow });
  // A run from before the app was closed may still wait for an answer.
  useEffect(() => {
    const waiting = isReady && runs.find(({ outcome }) => outcome === 'waiting');
    if (waiting) { show(waiting.id); setRun(true); }
  }, [isReady]);
  return (
    <View style={{ flex: 1, paddingTop: top, backgroundColor: isDark ? '#111318' : '#f4f5f7' }}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      {/* Hidden and not taken away, so that Undo still works after a run. */}
      <View style={isRun ? { display: 'none' } : { flex: 1 }}>
        <Text accessibilityRole="button" onPress={() => setPicture(true)} style={{ padding: 12, minHeight: 44, textAlign: 'center', color: isDark ? '#86a9ff' : '#2457d6' }}>Picture</Text>
        <WorkflowEditor value={workflow} onChange={setWorkflow} stepTypes={STEPS} renderIcon={renderWorkflowIcon} renderCurve={renderWorkflowCurve} insets={insets} onRun={() => { start(workflow); setRun(true); }} />
      </View>
      {isRun ? <WorkflowRunView {...viewProps} stepTypes={STEPS} renderIcon={renderWorkflowIcon} renderCurve={renderWorkflowCurve} insets={insets} onEdit={() => setRun(false)} /> : null}
      {isPicture ? <Picture graph={workflow} insets={safe} onClose={() => setPicture(false)} /> : null}
    </View>
  );
}
export default () => <SafeAreaProvider><Editor /></SafeAreaProvider>;
